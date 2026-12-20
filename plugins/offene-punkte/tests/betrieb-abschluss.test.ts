// /offen abschluss im Betrieb: Bitte, Marken, eigene Prüfung, Übergabe, Ergebnis
import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { planLesen } from '../hooks/logik'
import type { Eng } from './helfer'
import { befehl, pfad } from './helfer'

const ORDNER = '/projekt/offene-punkte'
const P1 = `${ORDNER}/plaene/P1-kern.md`
const T = new Date(2026, 11, 20, 18, 0).getTime()
const PLAN = `# P1 Kern | aktiv
ziel: läuft
angelegt: ${T - 86_400_000}
1 [ ] Bauen
2 [ ] Prüfen | nach 1
`

type Opt = { agenten?: unknown[]; status?: string; fork?: unknown; sendenKaputt?: boolean }

function welt(on: On, opt: Opt = {}) {
  const w = { dateien: new Map([[P1, PLAN]]), prompts: [] as string[], toasts: [] as string[], forks: 0, befehle: [] as string[], opt }
  for (const n of ['ui.status', 'ui.log'] as const) on(n, () => ({ value: undefined }) as never)
  on('ui.toast', (_, e) => {
    w.toasts.push(String((e as { text?: string }).text))
    return { value: {} } as never
  })
  on('ui.open', () => ({ value: { isPlaced: false } }) as never)
  on('command.register', () => ({ value: {} }) as never)
  on('turn.start', (_, e) => e as never)
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('session.start', (_, e) => ({ cwd: e.cwd }) as never)
  on('session.root', () => ({ value: '/projekt' }) as never)
  on('session.id', () => ({ value: 'A' }) as never)
  on('env.get', () => ({ value: undefined }) as never)
  on('agent.list', () => ({ value: w.opt.agenten ?? [] }) as never)
  on('model.fork', () => {
    w.forks++
    return { value: w.opt.fork ?? { isAnswered: true, text: '## Ziel\nKern bauen.' } } as never
  })
  on('command.run', { command: 'clear' }, () => {
    w.befehle.push('clear')
    return { text: '' }
  })
  on('fs.stat', (_, e) => {
    if (pfad(e.path) === '/projekt/.git') return { value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false } } as never
    throw new Error('ENOENT')
  })
  on('fs.read', (_, e) => {
    const t = w.dateien.get(pfad(e.path))
    if (t === undefined) throw new Error('ENOENT')
    return { value: t } as never
  })
  on('fs.write', (_, e) => {
    w.dateien.set(pfad(e.path), e.text)
    return { value: undefined } as never
  })
  on('fs.list', (_, e) => {
    const p = `${pfad(e.path)}/`
    const namen = [...w.dateien.keys()].filter(k => k.startsWith(p) && !k.slice(p.length).includes('/') && !k.endsWith('.tmp'))
    return { value: namen.map(k => ({ name: k.slice(p.length), kind: 'file', size: 1, mtimeMs: T, isLink: false })) } as never
  })
  on('process.run', (_, e) => {
    const argv = [...e.argv]
    if (argv[0] === 'mv') {
      const von = w.dateien.get(pfad(argv[2] ?? ''))
      if (von !== undefined) {
        w.dateien.set(pfad(argv[3] ?? ''), von)
        w.dateien.delete(pfad(argv[2] ?? ''))
      }
    }
    const stdout = argv.includes('status') ? (w.opt.status ?? '') : argv.includes('remote') ? 'origin\n' : argv.includes('rev-list') ? '0\n' : ''
    return { value: { exitCode: 0, stdout, stderr: '' } } as never
  })
  on('prompt.submit', (_, e) => {
    if (w.opt.sendenKaputt === true) throw new Error('belegt')
    w.prompts.push(e.text)
    return { text: e.text } as never
  })
  return w
}

const start = ($: Eng) => $.session.start({ cwd: '/projekt', surface: 'terminal', isInteractive: true } as never)
const beginn = ($: Eng, text: string) => $.turn.start({ text, turnId: 't1' } as never)
const ende = ($: Eng, answer: string, reason = 'answer') =>
  $.turn.complete({ answer, reason, durationMs: 1000, isAborted: reason !== 'answer', turnId: 't1' } as never)
const uebergaben = (w: { dateien: Map<string, string> }) => [...w.dateien.keys()].filter(k => /uebergaben\/\d{4}-.*\.md$/.test(k))

test('Abschluss: Bitte, Schritt abgehakt, Übergabe ohne /clear, „Alles gesichert“', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on)
  await start($)
  await uhr.settle()
  expect(await befehl($, 'abschluss')).toContain('ob du die Sitzung beenden kannst')
  await uhr.settle()
  expect(w.prompts.at(-1)).toContain('Automatische Klärung zum Sitzungsende')
  expect(w.prompts.at(-1)).toContain('P1 Kern 0/2')
  expect(await befehl($, 'abschluss')).toBe('Der Abschluss läuft schon.')
  await beginn($, w.prompts.at(-1)!)
  await ende($, 'Abgeglichen.\nschritt erledigt: P1.1 – geprüft: Tests grün\nsitzung bereit')
  await uhr.settle()
  expect(planLesen(String(w.dateien.get(P1)), 2026)!.schritte[0]!.zustand).toBe('erledigt')
  expect(uebergaben(w)).toHaveLength(1)
  expect(w.befehle).toEqual([])
  expect(w.toasts.at(-1)).toBe('✓ Alles gesichert – die Sitzung kann beendet werden')
})

test('läuft noch ein Agent, zählt das mehr als Claudes „bereit“, und es gibt keine Übergabe', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, { agenten: [{ id: 'a', description: 'Tests lesen', type: 'Explore', status: 'running' }, { id: 'b', description: 'fertig', type: 'Explore', status: 'completed' }] })
  await start($)
  await uhr.settle()
  await befehl($, 'abschluss')
  await uhr.settle()
  expect(w.prompts.at(-1)).toContain('Laufende Agenten: Tests lesen\n')
  await beginn($, w.prompts.at(-1)!)
  await ende($, 'Fertig.\nsitzung bereit')
  await uhr.settle()
  expect(w.toasts.at(-1)).toBe('✗ Sitzung noch nicht beenden')
  expect(w.forks).toBe(0)
  // danach lässt sich der Abschluss wiederholen
  w.opt.agenten = []
  expect(await befehl($, 'abschluss')).toContain('Claude gleicht')
})

test('nicht committete Dateien: beenden geht, aber mit Hinweis', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, { status: ' M a.ts\n?? b.ts\n' })
  await start($)
  await uhr.settle()
  await befehl($, 'abschluss')
  await uhr.settle()
  await beginn($, w.prompts.at(-1)!)
  await ende($, 'sitzung bereit')
  await uhr.settle()
  expect(w.toasts.at(-1)).toContain('nicht alles ist in git gesichert')
  expect(uebergaben(w)).toHaveLength(1)
})

test('ohne Schlusszeile, nach Abbruch oder ohne Übergabe nie „gesichert“', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on)
  await start($)
  await uhr.settle()
  const lauf = async (antwort: string, grund = 'answer') => {
    await befehl($, 'abschluss')
    await uhr.settle()
    await beginn($, w.prompts.at(-1)!)
    await ende($, antwort, grund)
    await uhr.settle()
    return w.toasts.at(-1)
  }
  expect(await lauf('Alles erledigt.')).toContain('noch nicht beenden')
  expect(await lauf('', 'aborted')).toContain('noch nicht beenden')
  w.opt.fork = { isAnswered: false, reason: 'api-error' }
  expect(await lauf('sitzung bereit')).toContain('noch nicht beenden')
})

test('ein fremder Turn dazwischen löst die Prüfung nicht aus', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on)
  await start($)
  await uhr.settle()
  await befehl($, 'abschluss')
  await uhr.settle()
  const bitte = w.prompts.at(-1)!
  await beginn($, 'Agent ist fertig')
  await ende($, 'Gut.')
  await uhr.settle()
  expect(w.toasts.some(t => t.includes('beende'))).toBe(false)
  await beginn($, bitte)
  await ende($, 'sitzung bereit')
  await uhr.settle()
  expect(w.toasts.at(-1)).toContain('Alles gesichert')
})

test('nimmt die Engine die Bitte nicht an, lässt sich der Abschluss neu starten', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, { sendenKaputt: true })
  await start($)
  await uhr.settle()
  await befehl($, 'abschluss')
  await uhr.settle()
  expect(w.toasts.at(-1)).toContain('Abschluss nicht gestartet')
  w.opt.sendenKaputt = false
  expect(await befehl($, 'abschluss')).toContain('Claude gleicht')
})

test('das Ergebnis steht über der Eingabe und verschwindet, sobald es weitergeht', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on)
  on('ui.render', ($, e) => {
    const { Box } = $.ui.resolve(e)
    return h(Box, {}) as never
  })
  await start($)
  await uhr.settle()
  const band = async () => JSON.stringify(await $.ui.render({ component: 'AbovePrompt', surface: 'desktop', props: { hasSurvey: false } } as never))
  expect(await band()).not.toContain('beendet werden')
  await befehl($, 'abschluss')
  await uhr.settle()
  await beginn($, w.prompts.at(-1)!)
  await ende($, 'sitzung bereit')
  await uhr.settle()
  expect(await band()).toContain('Alles gesichert')
  expect(await band()).toContain('Verlauf leeren (/clear)')
  await beginn($, 'Noch eine Frage')
  await uhr.settle()
  expect(await band()).not.toContain('Alles gesichert')
  await ende($, 'Ja.')
  await uhr.settle()
  // Rot: ohne Übergabe kein /clear
  await befehl($, 'abschluss')
  await uhr.settle()
  await beginn($, w.prompts.at(-1)!)
  await ende($, 'sitzung offen: Build läuft')
  await uhr.settle()
  expect(await band()).toContain('Build läuft')
  expect(await band()).not.toContain('/clear')
})

test('der Knopf leert den Verlauf erst auf Klick', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on)
  on('ui.render', ($, e) => {
    const { Box } = $.ui.resolve(e)
    return h(Box, {}) as never
  })
  await start($)
  await uhr.settle()
  await befehl($, 'abschluss')
  await uhr.settle()
  await beginn($, w.prompts.at(-1)!)
  await ende($, 'sitzung bereit')
  await uhr.settle()
  expect(w.befehle).toEqual([])
  const ui = await $.ui.mount({ plugin: 'offene-punkte', component: 'AbovePrompt', surface: 'desktop', props: { hasSurvey: false } } as never)
  await ui.press({ key: 'abschluss-clear' })
  await uhr.settle()
  expect(w.befehle).toEqual(['clear'])
  await ui.unmount()
})
