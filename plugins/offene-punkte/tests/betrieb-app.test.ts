import type { On } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'

import type { Punkt } from '../types'
import { ablageText, befehlMeldung, istAppEreignis, meldeTermin, mitteilungenAus, ohneSchlussfrage } from '../hooks/logik'
import { befehl, pfad } from './helfer'
import type { Eng } from './helfer'

const JETZT = new Date(2026, 9, 11, 14, 0).getTime()
const STUNDE = 3_600_000
const OFFEN = '/projekt/offene-punkte/offen.md'

const punkt = (id: string, extra: Partial<Punkt> = {}): Punkt => ({
  id, titel: id, frage: `${id}?`, info: '', art: 'entscheidung', anleitung: '', optionen: [{ label: 'Ja', antwort: 'Ja.' }, { label: 'Nein', antwort: 'Nein.' }],
  status: 'offen', zurueckgestellt: 0, ohneBezug: 0, erstellt: 1, sitzung: 'A', ...extra,
})

type Welt = { dateien: Map<string, string>; gemeldet: { text: string; title?: string; key?: string; at?: number; delayMs?: number; untilBack?: boolean }[]; zurueck: string[]; toasts: string[]; haiku: number; offen: unknown[]; flaechen: string[]; prompts: string[] }

function welt(on: On, einstieg: string | undefined, dateien = new Map<string, string>(), os?: string): Welt {
  const w: Welt = { dateien, gemeldet: [], zurueck: [], toasts: [], haiku: 0, offen: [], flaechen: [], prompts: [] }
  on('ui.status', () => ({ value: undefined }) as never)
  on('ui.log', () => ({ value: undefined }) as never)
  on('ui.toast', (_, e) => { w.toasts.push(String(e.text)); return { value: undefined } as never })
  on('ui.open', (_, e) => { w.offen.push(e); return { value: { isPlaced: true } } as never })
  on('ui.notify', (_, e) => { w.gemeldet.push(e); return { value: { isSent: true, channel: 'client' } } as never })
  on('ui.cancelNotify', (_, e) => { w.zurueck.push(String((e as { key?: string }).key)); return { value: { isSent: true } } as never })
  on('command.register', () => ({ value: {} }) as never)
  on('model.complete', () => { w.haiku++; return { value: { isAnswered: true, text: '{"neu":[],"erledigt":[]}' } } as never })
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('session.start', (_, e) => ({ cwd: e.cwd }) as never)
  on('session.attach', (_, e) => ({ clientId: e.clientId }) as never)
  on('session.surfaces', () => ({ value: w.flaechen }) as never)
  on('session.root', () => ({ value: '/projekt' }) as never)
  on('session.id', () => ({ value: 'A' }) as never)
  on('session.messages', () => ({ value: [] }) as never)
  on('prompt.context', (_, e) => ({ blocks: e.blocks }) as never)
  on('prompt.submit', (_, e) => { w.prompts.push(e.text); return { text: e.text, context: e.context } as never })
  on('env.get', (_, e) => ({ value: e.name === 'CLAUDE_CODE_ENTRYPOINT' ? einstieg : e.name === 'OS' ? os : undefined }) as never)
  on('fs.stat', (_, e) => {
    if (pfad(e.path) === '/projekt/.git') return { value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false } } as never
    throw new Error('ENOENT')
  })
  on('fs.read', (_, e) => {
    const t = dateien.get(pfad(e.path))
    if (t === undefined) throw new Error('ENOENT')
    return { value: t } as never
  })
  on('fs.write', (_, e) => { dateien.set(pfad(e.path), e.text); return { value: undefined } as never })
  on('fs.list', (_, e) => {
    const ordner = `${pfad(e.path)}/`
    const namen = ordner.endsWith('/plaene/') ? [...dateien.keys()].filter(d => d.startsWith(ordner)).map(d => d.slice(ordner.length)) : []
    return { value: namen.map(name => ({ name, kind: 'file', size: 1, mtimeMs: JETZT, isLink: false })) } as never
  })
  on('ui.render', ($, e) => {
    const { Box } = $.ui.resolve(e)
    return h(Box, {}) as never
  })
  return w
}

const start = ($: Eng) => $.session.start({ cwd: '/projekt', surface: null, isInteractive: false } as never)
const fertig = ($: Eng, answer: string) => $.turn.complete({ answer, reason: 'answer', durationMs: 1000, isAborted: false, turnId: 't1' } as never)
const kontext = async ($: Eng) => JSON.stringify(await $.prompt.context({ blocks: [] } as never))
const ablage = (...punkte: Punkt[]) => new Map([[OFFEN, ablageText({ punkte, ueberblick: '' }, 1)]])
const BLOCK = 'Fertig.\n\n```offen\n# Freigabe Push | entscheidung | blockiert\nDarf ich pushen?\na) Ja\nb) Nein\n```'
const FRAGE = `${'Der Umbau ist fertig und geprüft. '.repeat(10)}\n\nSoll ich das jetzt pushen?`

describe('Erkennung der Claude-App', () => {
  test('claude-desktop gilt als Mensch davor und bekommt den App-Hinweis', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    welt(on, 'claude-desktop')
    await start($)
    await uhr.settle()
    const k = await kontext($)
    expect(k).toContain('offenePunkte')
    expect(k).toContain('keinen offen-Block')
  })

  test('claude -p bleibt still, bis sich eine Oberfläche anhängt', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    welt(on, 'sdk-cli')
    await start($)
    await uhr.settle()
    expect(await kontext($)).not.toContain('offenePunkte')
    await $.session.attach({ surface: 'desktop', clientId: 'd1' } as never)
    await uhr.settle()
    expect(await kontext($)).toContain('keinen offen-Block')
  })
})

describe('Keine Doppelfragen', () => {
  test('in der App fasst Haiku die Schlussfrage nicht nach, eine Bitte davor schon', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'claude-desktop')
    await start($)
    await uhr.settle()
    await $.prompt.submit({ text: 'bau um', origin: { kind: 'sdk' } } as never)
    const vorher = w.haiku
    await fertig($, FRAGE)
    await uhr.settle()
    expect(w.haiku).toBe(vorher)
    await fertig($, `${'Text. '.repeat(20)}\nSoll ich auch die Doku anpassen?\n\nSoll ich pushen?`)
    await uhr.settle()
    expect(w.haiku).toBe(vorher + 1)
  })

  test('im Terminal fasst Haiku dieselbe Frage weiter nach', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'cli')
    await $.session.start({ cwd: '/projekt', surface: 'terminal', isInteractive: true } as never)
    await uhr.settle()
    expect(await kontext($)).not.toContain('keinen offen-Block')
    const vorher = w.haiku
    await fertig($, FRAGE)
    await uhr.settle()
    expect(w.haiku).toBe(vorher + 1)
  })

  test('ohneSchlussfrage nimmt nur eine Frage in der letzten Zeile weg', () => {
    expect(ohneSchlussfrage('A.\n\nSoll ich?')).toBe('A.')
    expect(ohneSchlussfrage('A.\n\n**Soll ich?**\n')).toBe('A.')
    expect(ohneSchlussfrage('Soll ich?\nIch warte.')).toBe('Soll ich?\nIch warte.')
    expect(istAppEreignis('<ci-monitor-event>x')).toBe(true)
    expect(istAppEreignis('Was heißt <ci-monitor-event>?')).toBe(false)
  })
})

describe('Mitteilungen', () => {
  test('ein neuer blockierter Punkt meldet sich verzögert; beantwortet wird sie zurückgenommen', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'claude-desktop')
    await start($)
    await uhr.settle()
    await fertig($, BLOCK)
    await uhr.settle()
    expect(w.gemeldet.length).toBe(1)
    expect(w.gemeldet[0]).toMatchObject({ text: 'Darf ich pushen?', title: 'Claude wartet: #1 Freigabe Push', delayMs: 60_000, untilBack: true })
    await befehl($, '1 erledigt')
    await uhr.settle()
    expect(w.zurueck).toEqual([String(w.gemeldet[0]?.key)])
  })

  test('im Terminal gibt es keine', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'cli')
    await $.session.start({ cwd: '/projekt', surface: 'terminal', isInteractive: true } as never)
    await uhr.settle()
    await fertig($, BLOCK)
    await uhr.settle()
    expect(w.gemeldet).toEqual([])
  })

  test('„später morgen“ meldet sich morgen um 8 Uhr', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'claude-desktop', ablage(punkt('Logo', { nr: 1 })))
    await start($)
    await uhr.settle()
    await befehl($, '1 später morgen')
    await uhr.settle()
    expect(w.gemeldet.length).toBe(1)
    expect(w.gemeldet[0]).toMatchObject({ title: 'Wieder dran: #1 Logo', at: new Date(2026, 9, 12, 8, 0).getTime() })
    expect(w.gemeldet[0]?.untilBack).toBeUndefined()
  })

  test('Grenzen: mehr als sieben Tage, vorbei, andere Sitzung, schon gemeldet', () => {
    expect(meldeTermin(punkt('x', { ruht: { bis: JETZT + 7 * 24 * STUNDE } }), JETZT)).toBeUndefined()
    expect(meldeTermin(punkt('x', { ruht: { bis: JETZT - 9 * STUNDE } }), JETZT)).toBeUndefined()
    const s = { sitzung: 'A', jetzt: JETZT }
    const b = punkt('x', { stufe: 'blockiert' })
    expect(mitteilungenAus([], [{ ...b, sitzung: 'B' }], s)).toEqual({ senden: [], zuruecknehmen: [] })
    expect(mitteilungenAus([b], [b], s)).toEqual({ senden: [], zuruecknehmen: [] })
    expect(mitteilungenAus([], [b], s).senden.length).toBe(1)
  })
})

describe('Mitteilungen unter Windows', () => {
  type Auftrag = { weg: string[]; zeigen: { key: string; titel: string; text: string; at?: number }[] }
  /** Wie welt(), aber mit Windows und mitgeschriebenen Aufrufen von PowerShell. */
  function windows(on: On, dateien?: Map<string, string>) {
    const w = welt(on, 'claude-desktop', dateien, 'Windows_NT')
    const auftraege: Auftrag[] = []
    on('process.run', (_, e) => {
      const { argv, env } = e as unknown as { argv: string[]; env?: Record<string, string>; init?: { env?: Record<string, string> } }
      const umgebung = env ?? (e as unknown as { init?: { env?: Record<string, string> } }).init?.env
      if (argv[0] === 'powershell.exe') auftraege.push(JSON.parse(String(umgebung?.OFFENE_PUNKTE_MELDUNG)) as Auftrag)
      return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
    })
    return { w, auftraege }
  }

  test('nach einer Minute zeigt der Mod sie selbst, nicht die App; beantwortet nimmt er sie zurück', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const { w, auftraege } = windows(on)
    await start($)
    await uhr.settle()
    await fertig($, BLOCK)
    await uhr.advance(50_000)
    expect(auftraege).toEqual([])
    await uhr.advance(15_000)
    await uhr.settle()
    expect(auftraege.length).toBe(1)
    expect(auftraege[0]?.zeigen).toMatchObject([{ titel: 'Claude wartet: #1 Freigabe Push', text: 'Darf ich pushen?' }])
    expect(w.gemeldet).toEqual([])
    await befehl($, '1 erledigt')
    await uhr.settle()
    expect(auftraege[1]).toEqual({ weg: [String(auftraege[0]?.zeigen[0]?.key)], zeigen: [] })
  })

  test('vorher beantwortet: keine Meldung, kein Aufruf', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const { auftraege } = windows(on)
    await start($)
    await uhr.settle()
    await fertig($, BLOCK)
    await uhr.advance(10_000)
    await befehl($, '1 erledigt')
    await uhr.advance(120_000)
    await uhr.settle()
    expect(auftraege).toEqual([])
  })

  test('wer in der Sitzung schreibt, ist da: keine Meldung', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const { auftraege } = windows(on)
    await start($)
    await uhr.settle()
    await fertig($, BLOCK)
    await uhr.advance(10_000)
    await $.prompt.submit({ text: 'kurze Zwischenfrage', origin: { kind: 'sdk' } } as never)
    await uhr.advance(120_000)
    await uhr.settle()
    expect(auftraege).toEqual([])
  })

  test('„später morgen“ geht sofort als Termin an Windows', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const { auftraege } = windows(on, ablage(punkt('Logo', { nr: 1 })))
    await start($)
    await uhr.settle()
    await befehl($, '1 später morgen')
    await uhr.settle()
    expect(auftraege.length).toBe(1)
    expect(auftraege[0]?.zeigen).toMatchObject([{ titel: 'Wieder dran: #1 Logo', at: new Date(2026, 9, 12, 8, 0).getTime() }])
  })

  test('Texte stehen nur in der Umgebung, das Skript hat keine doppelten Anführungszeichen', () => {
    const { argv, env } = befehlMeldung({ weg: [], zeigen: [{ key: 'k', titel: 't', text: `'; Remove-Item "x" #` }] })
    expect(argv.join(' ')).not.toContain('Remove-Item')
    expect(argv.join(' ')).not.toContain('"')
    expect(env.OFFENE_PUNKTE_MELDUNG).toContain('Remove-Item')
  })
})

describe('Rechtsklick', () => {
  const menue = (props: object) => ({ plugin: 'offene-punkte', surface: 'desktop', component: 'ContextMenu', props }) as never

  test('markierter Text wird Punkt oder Gedanke, auch mehrzeilig', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'claude-desktop')
    await start($)
    await uhr.settle()
    const ui = await $.ui.mount(menue({ selection: { text: 'Logo tauschen\nund Favicon' } }))
    await ui.press({ key: 'als-punkt' })
    await uhr.settle()
    await ui.press({ key: 'als-gedanke' })
    await uhr.settle()
    await ui.unmount()
    expect(w.toasts.some(t => t.startsWith('Punkt 1 angelegt'))).toBe(true)
    expect(String(w.dateien.get(OFFEN))).toContain('Logo tauschen und Favicon')
    expect(String(w.dateien.get('/projekt/offene-punkte/gedanken.md'))).toContain('Logo tauschen')
  })

  test('ohne Markierung kommt keine Zeile dazu', async ($, on) => {
    mock.clock(on, { now: JETZT })
    welt(on, 'claude-desktop')
    const ui = await $.ui.mount(menue({}))
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    await ui.unmount()
  })
})

describe('Pane und Widget in der App', () => {
  const pane = (surface: string, placement: string) => ({
    plugin: 'offene-punkte', surface, component: 'Pane', requestId: 'offene-punkte',
    props: { title: 'Offene Punkte', isFocused: false, bodyColumns: 80, placement, scroll: { offset: 0, bodyRows: 40, contentRows: 0 }, view: {} },
  }) as never
  const PLAN = '# P7 Umbau | aktiv\nziel: fertig werden\n\n1 [x] Erster – Commit abc1234\n2 [ ] Zweiter\n'

  test('Widget: Zahl und dringendster Punkt, ohne Knöpfe', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    welt(on, 'claude-desktop', ablage(punkt('Logo', { nr: 1 }), punkt('Freigabe', { nr: 2, stufe: 'blockiert' })))
    await start($)
    await uhr.settle()
    const ui = await $.ui.mount(pane('desktop', 'widget'))
    expect(await ui.find({ type: 'Text', text: /2 offen/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Freigabe/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Logo/ })).toBeUndefined()
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    await ui.unmount()
  })

  test('Menü: Knöpfe führen Befehle aus, das Ergebnis steht darunter', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'claude-desktop', ablage(punkt('Logo', { nr: 1 })))
    await start($)
    await uhr.settle()
    const ui = await $.ui.mount(pane('desktop', 'dock'))
    await ui.press({ key: 'menue-hilfe' })
    await uhr.settle()
    expect(await ui.find({ type: 'Markdown', key: 'menue-ergebnis-text' })).toBeDefined()
    await ui.press({ key: 'menue-zu' })
    await uhr.settle()
    expect(await ui.find({ type: 'Markdown', key: 'menue-ergebnis-text' })).toBeUndefined()
    // Ein Doppelklick schickt Claude die Bitte nur einmal.
    await ui.press({ key: 'menue-klaeren' })
    await uhr.settle()
    await ui.press({ key: 'menue-klaeren' })
    await uhr.settle()
    expect(w.prompts.length).toBe(1)
    expect(w.prompts[0]).toContain('Automatische Klärung')
    await ui.unmount()
  })

  test('Menü: „Alle Fragen abklären“ schickt auch Zurückgelegtes, nichts aus anderen Sitzungen', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'claude-desktop', ablage(punkt('Logo', { nr: 1 }), punkt('Farbe', { nr: 2, ruht: { bis: JETZT + 86_400_000 } })))
    await start($)
    await uhr.settle()
    const ui = await $.ui.mount(pane('desktop', 'dock'))
    expect(await ui.find({ key: 'menue-plaene' })).toBeUndefined()
    await ui.press({ key: 'menue-fragen' })
    await ui.press({ key: 'menue-fragen' })
    await uhr.settle()
    expect(w.prompts.length).toBe(1)
    expect(w.prompts[0]).toContain('#1 Logo')
    expect(w.prompts[0]).toContain('#2 Farbe')
    await ui.unmount()
  })

  test('Menü: „Alle prüfen und abarbeiten“ schickt alle offenen Pläne in einer Bitte, auch ruhende', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const dateien = ablage()
    dateien.set('/projekt/offene-punkte/plaene/P7-umbau.md', PLAN)
    dateien.set('/projekt/offene-punkte/plaene/P8-ruht.md', '# P8 Ruhend | ruht\nziel: x\n\n1 [ ] Später dran\n')
    const w = welt(on, 'claude-desktop', dateien)
    await start($)
    await uhr.settle()
    const ui = await $.ui.mount(pane('desktop', 'dock'))
    expect(await ui.find({ key: 'menue-fragen' })).toBeUndefined()
    await ui.press({ key: 'menue-plaene' })
    await uhr.settle()
    expect(w.prompts.length).toBe(1)
    expect(w.prompts[0]).toContain('P7.2 Zweiter')
    expect(w.prompts[0]).toContain('P8.1 Später dran')
    await ui.unmount()
  })

  test('Menü: während Claude arbeitet, geht keine Bitte los', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'claude-desktop', ablage(punkt('Logo', { nr: 1 })))
    on('turn.start', (_, e) => e as never)
    await start($)
    await uhr.settle()
    await $.turn.start({ text: 'bau um', turnId: 't1' } as never)
    const ui = await $.ui.mount(pane('desktop', 'dock'))
    await ui.press({ key: 'menue-klaeren' })
    await uhr.settle()
    expect(w.prompts).toEqual([])
    expect(JSON.stringify(await ui.find({ key: 'menue-ergebnis-text' }))).toContain('Claude arbeitet noch')
    await ui.unmount()
  })

  test('Menü: „Liste leeren“ fragt nach; Notieren legt einen Gedanken an', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'claude-desktop', ablage(punkt('Logo', { nr: 1 })))
    await start($)
    await uhr.settle()
    const ui = await $.ui.mount(pane('desktop', 'dock'))
    await ui.press({ key: 'menue-gedanke' })
    await uhr.settle()
    await ui.input({ key: 'menue-text-gedanke', text: 'Dunkles Design' })
    await uhr.settle()
    expect(w.dateien.get('/projekt/offene-punkte/gedanken.md')).toContain('Dunkles Design')
    await ui.press({ key: 'menue-leeren' })
    await uhr.settle()
    expect(w.dateien.get(OFFEN)).toContain('Logo')
    expect(await ui.find({ key: 'liste-Logo-ka' })).toBeUndefined()
    await ui.press({ key: 'menue-leeren-ja' })
    await uhr.settle()
    expect(await ui.find({ type: 'Text', text: /Nichts offen/ })).toBeDefined()
    await ui.unmount()
  })

  test('/offen leeren fragt nach, /offen leeren ja leert', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    welt(on, 'claude-desktop', ablage(punkt('Logo', { nr: 1 }), punkt('Farbe', { nr: 2 })))
    await start($)
    await uhr.settle()
    expect(await befehl($, 'leeren')).toContain('alle 2 offenen Punkte')
    expect(await befehl($, '1 2 erledigt')).toBe('„Logo“: erledigt.\n„Farbe“: erledigt.')
    expect(await befehl($, 'leeren ja')).toBe('Liste der offenen Punkte geleert.')
    expect(await befehl($, 'hilfe')).toContain('/abschluss')
  })

  test('Plan: „Weiterarbeiten“ im Widget und im Pane bittet Claude in dieser Sitzung, ein Doppelklick zählt einmal', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const dateien = ablage(punkt('Logo', { nr: 1 }))
    dateien.set('/projekt/offene-punkte/plaene/P7-umbau.md', PLAN)
    const w = welt(on, 'claude-desktop', dateien)
    await start($)
    await uhr.settle()
    for (const [i, platz] of ['widget', 'dock'].entries()) {
      const ui = await $.ui.mount(pane('desktop', platz))
      await ui.press({ key: 'weiter-7' })
      await ui.press({ key: 'weiter-7' })
      await uhr.settle()
      expect(w.prompts.length).toBe(i + 1)
      expect(w.prompts[i]).toContain('schritt begonnen: P7.2')
      await ui.unmount()
      await uhr.advance(6000)
    }
    expect(w.toasts.at(-1)).toContain('P7 weiterzuführen')
  })

  test('Plan: Schritte klappen im Pane auf und zu, jeder Plan für sich; im Widget gibt es den Knopf nicht', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const dateien = ablage(punkt('Logo', { nr: 1 }))
    dateien.set('/projekt/offene-punkte/plaene/P7-umbau.md', PLAN)
    dateien.set('/projekt/offene-punkte/plaene/P8-ruht.md', '# P8 Ruhend | ruht\nziel: x\n\n1 [ ] Später dran\n')
    welt(on, 'claude-desktop', dateien)
    await start($)
    await uhr.settle()
    for (const surface of ['desktop', 'terminal']) {
      const ui = await $.ui.mount(pane(surface, 'dock'))
      expect(await ui.find({ key: 'schritte-7-liste' })).toBeUndefined()
      expect(await ui.find({ type: 'Button', text: 'Schritte zeigen (2)' })).toBeDefined()
      await ui.press({ key: 'schritte-7' })
      await uhr.settle()
      expect(await ui.find({ type: 'Text', text: /✓ P7\.1 Erster/ })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /○ P7\.2 Zweiter/ })).toBeDefined()
      expect(await ui.find({ key: 'schritte-8-liste' })).toBeUndefined()
      await ui.press({ key: 'schritte-8' })
      await uhr.settle()
      expect(await ui.find({ type: 'Text', text: /○ P8\.1 Später dran/ })).toBeDefined()
      expect(await ui.find({ key: 'schritte-7-liste' })).toBeDefined()
      await ui.press({ key: 'schritte-7' })
      await ui.press({ key: 'schritte-8' })
      await uhr.settle()
      expect(await ui.find({ key: 'schritte-7-liste' })).toBeUndefined()
      await ui.unmount()
    }
    const klein = await $.ui.mount(pane('desktop', 'widget'))
    expect(await klein.find({ key: 'schritte-7' })).toBeUndefined()
    await klein.unmount()
  })

  test('Plan: kein „Weiterarbeiten“, wenn er ruht oder nichts frei ist', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const dateien = ablage(punkt('Logo', { nr: 1 }))
    dateien.set('/projekt/offene-punkte/plaene/P7-umbau.md', PLAN.replace('| aktiv', '| ruht'))
    dateien.set('/projekt/offene-punkte/plaene/P8-wartet.md', '# P8 Wartet | aktiv\nziel: x\n\n1 [!] Erster | wartet #1\n')
    welt(on, 'claude-desktop', dateien)
    await start($)
    await uhr.settle()
    for (const platz of ['widget', 'dock']) {
      const ui = await $.ui.mount(pane('desktop', platz))
      expect(await ui.find({ type: 'Text', text: /P8 Wartet/ })).toBeDefined()
      expect(await ui.find({ type: 'Button', text: 'Weiterarbeiten' })).toBeUndefined()
      await ui.unmount()
    }
  })

  test('öffnet sich beim Start von selbst, wenn etwas offen ist', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'claude-desktop', ablage(punkt('Logo', { nr: 1 })))
    await start($)
    await uhr.settle()
    expect(w.offen).toMatchObject([{ id: 'offene-punkte', placement: 'widget' }])
  })

  test('ohne offene Punkte erst mit dem ersten, danach nicht noch einmal', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'claude-desktop')
    await start($)
    await uhr.settle()
    expect(w.offen).toEqual([])
    await fertig($, BLOCK)
    await uhr.settle()
    expect(w.offen.length).toBe(1)
    await fertig($, BLOCK.replace('Freigabe Push', 'Neues Logo'))
    await uhr.settle()
    expect(w.offen.length).toBe(1)
  })

  test('ein schon offenes Pane bleibt, wie es ist', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'claude-desktop', ablage(punkt('Logo', { nr: 1 })))
    on('ui.panes', () => ({ value: [{ id: 'offene-punkte', title: 'Offene Punkte', isShown: true, isFocused: false, isPlaced: true }] }) as never)
    await start($)
    await uhr.settle()
    expect(w.offen).toEqual([])
  })

  test('nicht am Handy und nicht neben einem Terminal', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'cli', ablage(punkt('Logo', { nr: 1 })))
    w.flaechen = ['mobile']
    await start($)
    await uhr.settle()
    w.flaechen = ['terminal', 'desktop']
    await $.session.attach({ surface: 'desktop', clientId: 'd1' } as never)
    await fertig($, BLOCK)
    await uhr.settle()
    expect(w.offen).toEqual([])
  })

  test('hängt sich die App später an, öffnet es sich dann', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'sdk-cli', ablage(punkt('Logo', { nr: 1 })))
    await start($)
    await uhr.settle()
    expect(w.offen).toEqual([])
    w.flaechen = ['desktop']
    await $.session.attach({ surface: 'desktop', clientId: 'd1' } as never)
    await uhr.settle()
    expect(w.offen).toMatchObject([{ placement: 'widget' }])
  })

  test('Option widgetVonSelbst aus: nur auf Befehl', { options: { widgetVonSelbst: false } }, async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const w = welt(on, 'claude-desktop', ablage(punkt('Logo', { nr: 1 })))
    await start($)
    await uhr.settle()
    expect(w.offen).toEqual([])
    await befehl($, 'widget')
    expect(w.offen.length).toBe(1)
  })

  test('/offen widget fragt nach der kleinen Form', async ($, on) => {
    mock.clock(on, { now: JETZT })
    const w = welt(on, 'claude-desktop')
    expect(await befehl($, 'widget')).toBe('Offene Punkte geöffnet.')
    expect(w.offen[0]).toMatchObject({ id: 'offene-punkte', placement: 'widget' })
  })

  test('die Empfehlung ist nur in der App hervorgehoben, Pläne sind dort Balken', async ($, on) => {
    const uhr = mock.clock(on, { now: JETZT })
    const dateien = ablage(punkt('Logo', { nr: 1 }))
    dateien.set('/projekt/offene-punkte/plaene/P7-umbau.md', PLAN)
    welt(on, 'claude-desktop', dateien)
    await start($)
    await uhr.settle()
    const varianten = async (surface: string) => {
      const ui = await $.ui.mount(pane(surface, 'dock'))
      const ja = await ui.find({ type: 'Button', text: 'a) Ja' }) as { props?: { variant?: string } } | undefined
      // Die Testumgebung zeichnet Progress als Text: Beschriftung und Stand.
      const balken = await ui.find({ type: 'Text', text: /^P7 Umbau 1 von 2$/ })
      await ui.unmount()
      return [ja?.props?.variant, balken !== undefined]
    }
    expect(await varianten('desktop')).toEqual(['primary', true])
    expect(await varianten('terminal')).toEqual([undefined, false])
  })
})
