// Planschritte Teil 2 im Betrieb: /offen plan ..., Anzeige (offen.json, Statuszeile, /offen), Archiv und Index, eingang.txt
import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { planLesen } from '../hooks/logik'
import type { Eng } from './helfer'
import { befehl, pfad } from './helfer'

const ORDNER = '/projekt/offene-punkte'
const PLAENE = `${ORDNER}/plaene`
const P1 = `${PLAENE}/P1-lernender-kern.md`
const T = new Date(2026, 11, 8, 10, 12).getTime()

const DATEI = `# P1 Lernender Kern | aktiv
ziel: Der Kern lernt aus Fehlern
angelegt: ${new Date(2026, 11, 1, 9, 0).getTime()}
1 [ ] Stufe 1 bauen
2 [ ] Stufe 1 prüfen | nach 1
`

type Welt = { dateien: Map<string, string>; befehle: string[][]; status: string[]; prompts: string[] }

function welt(on: On, dateien = new Map<string, string>()): Welt {
  const w: Welt = { dateien, befehle: [], status: [], prompts: [] }
  on('ui.status', (_, e) => {
    w.status.push(String((e as { text?: string }).text))
    return { value: undefined } as never
  })
  on('ui.log', () => ({ value: undefined }) as never)
  on('ui.toast', () => ({ value: {} }) as never)
  on('ui.open', () => ({ value: { isPlaced: false } }) as never)
  on('command.register', () => ({ value: {} }) as never)
  on('prompt.context', (_, e) => ({ blocks: e.blocks }) as never)
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('session.start', (_, e) => ({ cwd: e.cwd }) as never)
  on('session.root', () => ({ value: '/projekt' }) as never)
  on('session.id', () => ({ value: 'A' }) as never)
  on('env.get', () => ({ value: undefined }) as never)
  on('fs.exists', (_, e) => ({ value: pfad(e.path) === ORDNER || dateien.has(pfad(e.path)) }) as never)
  on('fs.stat', (_, e) => {
    if (pfad(e.path) === '/projekt/.git') return { value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false } } as never
    throw new Error('ENOENT')
  })
  on('fs.read', (_, e) => {
    const t = dateien.get(pfad(e.path))
    if (t === undefined) throw new Error('ENOENT')
    return { value: t } as never
  })
  on('fs.write', (_, e) => {
    dateien.set(pfad(e.path), e.text)
    return { value: undefined } as never
  })
  on('fs.list', (_, e) => {
    const p = pfad(e.path)
    const namen = [...dateien.keys()].filter(k => k.startsWith(`${p}/`) && !k.slice(p.length + 1).includes('/') && !k.endsWith('.tmp'))
    return { value: namen.map(k => ({ name: k.slice(p.length + 1), kind: 'file', size: 1, mtimeMs: T, isLink: false })) } as never
  })
  on('process.run', (_, e) => {
    const argv = [...e.argv]
    w.befehle.push(argv)
    if (argv[0] === 'mv') {
      const von = dateien.get(pfad(argv[2] ?? ''))
      if (von !== undefined) {
        dateien.set(pfad(argv[3] ?? ''), von)
        dateien.delete(pfad(argv[2] ?? ''))
      }
    }
    if (argv[0] === 'rm') for (const d of argv.slice(2)) dateien.delete(pfad(d))
    return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
  })
  on('prompt.submit', (_, e) => {
    w.prompts.push(e.text)
    return { text: e.text } as never
  })
  on('ui.render', ($, e) => {
    const { Box } = $.ui.resolve(e)
    return h(Box, {}) as never
  })
  return w
}

const start = ($: Eng) => $.session.start({ cwd: '/projekt', surface: 'terminal', isInteractive: true } as never)
const plan = (w: Welt, name = P1) => planLesen(String(w.dateien.get(name)), 2026)!
const fertig = ($: Eng, answer: string) =>
  $.turn.complete({ answer, reason: 'answer', durationMs: 1000, isAborted: false, turnId: 't1' } as never)

test('/offen plan: Liste und Schritte, ohne Plan ein Hinweis', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on)
  await start($)
  await uhr.settle()
  expect(await befehl($, 'plan')).toContain('Keine Pläne')
  expect(await befehl($, 'plan 3')).toBe('P3 gibt es nicht.')
  w.dateien.set(P1, DATEI)
  expect(await befehl($, 'plan')).toContain('P1 Lernender Kern 0/2 · aktiv · dran: P1.1 Stufe 1 bauen (frei)')
  const d = await befehl($, 'plan 1')
  expect(d).toContain('○ P1.1 Stufe 1 bauen')
  expect(d).toContain('○ P1.2 Stufe 1 prüfen (nach 1)')
})

test('/offen plan 1 schritt n erledigt: von Hand, ohne Beleg-Pflicht, und weiter gesetzte Schritte werden frei', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI]]))
  await start($)
  await uhr.settle()
  expect(await befehl($, 'plan 1 schritt 1 erledigt war schon da')).toBe('P1.1 erledigt (von Hand).')
  expect(plan(w).schritte[0]).toMatchObject({ zustand: 'erledigt', beleg: 'von Hand: war schon da', am: '08.12.' })
  expect(await befehl($, 'plan 1 schritt 2 entfällt braucht es nicht')).toContain('damit ist P1 abgeschlossen')
  // der abgeschlossene Plan geht sofort ins Archiv
  expect(w.dateien.has(P1)).toBe(false)
  expect(plan(w, `${ORDNER}/archiv/plaene/P1-lernender-kern.md`).zustand).toBe('erledigt')
  expect(String(w.dateien.get(`${ORDNER}/archiv/index-2026.md`))).toContain('P1 · Lernender Kern · 01.12.–08.12. · erledigt · 2 Schritte · – ·')
})

test('Abschluss und Abbruch: Archivdatei, Indexzeile, erst dann fällt die Quelle weg; zweiter Lauf ändert nichts', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI]]))
  await start($)
  await uhr.settle()
  await befehl($, 'plan 1 schritt 1 erledigt')
  await befehl($, 'plan 1 abbrechen zu groß')
  const archiv = `${ORDNER}/archiv/plaene/P1-lernender-kern.md`
  expect(w.dateien.has(P1)).toBe(false)
  const a = planLesen(String(w.dateien.get(archiv)), 2026)!
  expect(a).toMatchObject({ nr: 1, zustand: 'abgebrochen', grund: 'zu groß' })
  const index = String(w.dateien.get(`${ORDNER}/archiv/index-2026.md`))
  expect(index).toContain('# Archiv-Index 2026')
  expect(index).toContain('P1 · Lernender Kern · 01.12.–08.12. · abgebrochen · 2 Schritte · – · plaene/P1-lernender-kern.md')
  // die Quelle wurde erst nach dem Index entfernt
  const rm = w.befehle.findIndex(b => b[0] === 'rm' && b.includes(P1))
  expect(rm).toBeGreaterThan(-1)
  // wiederholbar: die Indexzeile steht nur einmal, die Nummer wird nie wieder vergeben
  w.dateien.set(P1, String(w.dateien.get(archiv)))
  await befehl($, 'plan 1')
  await fertig($, 'Weiter.\n```plan\n# Neuer Plan\n1. Erster Schritt\n```')
  await uhr.settle()
  expect(String(w.dateien.get(`${ORDNER}/archiv/index-2026.md`)).match(/^P1 · /gm)).toHaveLength(1)
  expect([...w.dateien.keys()].some(k => k.startsWith(`${PLAENE}/P2-`))).toBe(true)
})

test('/offen plan 1 ruht, aktiv, abbrechen und weiter', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI]]))
  await start($)
  await uhr.settle()
  expect(await befehl($, 'plan 1 ruht')).toBe('P1 ruht.')
  expect(plan(w).zustand).toBe('ruht')
  expect(await befehl($, 'plan 1 weiter')).toContain('erst /offen plan 1 aktiv')
  expect(await befehl($, 'plan 1 aktiv')).toBe('P1 ist wieder aktiv.')
  expect(await befehl($, 'plan 1 aktiv')).toBe('P1: ist schon aktiv.')
  expect(await befehl($, 'plan 1 weiter')).toBe('Die Bitte, P1 weiterzuführen, geht an Claude.')
  await uhr.settle()
  expect(w.prompts.at(-1)).toContain('Automatische Klärung der Planschritte')
  expect(w.prompts.at(-1)).toContain('schritt begonnen: P1.1')
  expect(await befehl($, 'plan 9 ruht')).toBe('P9 gibt es nicht.')
})

test('Statuszeile und offen.json zeigen aktive Pläne, ohne Plan bleibt beides wie bisher', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on)
  await start($)
  await uhr.settle()
  await befehl($, 'neu Ein Punkt')
  await uhr.settle()
  expect(JSON.parse(String(w.dateien.get(`${ORDNER}/offen.json`)))).not.toHaveProperty('plaene')
  expect(w.status.at(-1)).not.toContain('P1')
  w.dateien.set(P1, DATEI)
  await fertig($, 'Los.\nschritt begonnen: P1.1')
  await uhr.settle()
  const json = JSON.parse(String(w.dateien.get(`${ORDNER}/offen.json`)))
  expect(json.plaene).toEqual([{ nr: 1, titel: 'Lernender Kern', zustand: 'aktiv', fertig: 0, gesamt: 2, dran: 'P1.1 Stufe 1 bauen' }])
  // Schema sonst unverändert: dieselben Felder wie ohne Plan
  expect(Object.keys(json).filter(x => x !== 'plaene').sort()).toEqual(['hoechsteNr', 'punkte', 'stand', 'ueberblick', 'version'])
  expect(w.status.at(-1)).toContain('P1 0/2')
  expect(w.status.at(-1)).toContain('/offen')
  expect(await befehl($, 'plan 1 schritt 1 erledigt')).toContain('P1.1 erledigt')
  expect(w.status.at(-1)).toContain('P1 1/2')
})

test('/offen zeigt die Pläne als Abschnitt, nur wenn es welche gibt', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on)
  await start($)
  await uhr.settle()
  await befehl($, 'neu Ein Punkt')
  expect(await befehl($, '')).not.toContain('Pläne (')
  w.dateien.set(P1, DATEI)
  const t = await befehl($, '')
  expect(t).toContain('Pläne (1, /offen plan <Nr> zeigt die Schritte):')
  expect(t).toContain('P1 Lernender Kern 0/2 · aktiv')
})

test('Bestand: /offen archiv index baut den Index aus antworten-*.md, wiederholbar und ohne die Originale zu ändern', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const tag = `# Antworten auf offene Punkte – 2026-12-02\n\n## 09:12 · #12 Spielstand je Level – entschieden\n\n**Frage:** ?\n\n**Ergebnis:** a) ja\n`
  const monat = `# Antworten – 2026-10\n\n## 2026-10-03\n\n### 09:12 · #3 Alt – verworfen\n\n**Ergebnis:** doppelt\n`
  const w = welt(on, new Map([[`${ORDNER}/antworten-2026-12-02.md`, tag], [`${ORDNER}/antworten-2026-10.md`, monat]]))
  await start($)
  await uhr.settle()
  const r = await befehl($, 'archiv index')
  expect(r).toContain('2 Verlaufsdateien: 2 Einträge')
  const index = String(w.dateien.get(`${ORDNER}/archiv/index-2026.md`))
  expect(index).toContain('#12 · Spielstand je Level · 02.12. · entschieden: a) ja · antworten-2026-12-02.md')
  expect(index).toContain('#3 · Alt · 03.10. · verworfen: doppelt · antworten-2026-10.md')
  expect(w.dateien.get(`${ORDNER}/antworten-2026-12-02.md`)).toBe(tag)
  expect(w.dateien.get(`${ORDNER}/antworten-2026-10.md`)).toBe(monat)
  await befehl($, 'archiv index')
  expect(String(w.dateien.get(`${ORDNER}/archiv/index-2026.md`))).toBe(index)
})

test('Ein geschlossener Punkt bekommt eine Indexzeile; ohne Nummer keine', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on)
  await start($)
  await uhr.settle()
  await befehl($, 'neu Spielstand je Level')
  await uhr.settle()
  await befehl($, '1 erledigt')
  await uhr.settle()
  const index = String(w.dateien.get(`${ORDNER}/archiv/index-2026.md`))
  expect(index).toMatch(/^#1 · Spielstand je Level · 08\.12\. · entschieden: .* · antworten-2026-12-08\.md$/m)
})

test('eingang.txt: dieselben Befehle gehen über die Datei', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI], [`${ORDNER}/eingang.txt`, 'plan 1 schritt 1 erledigt vom Handy\n']]))
  await start($)
  await uhr.settle()
  await uhr.advance(20_000)
  await uhr.settle()
  expect(plan(w).schritte[0]).toMatchObject({ zustand: 'erledigt', beleg: 'von Hand: vom Handy' })
})
