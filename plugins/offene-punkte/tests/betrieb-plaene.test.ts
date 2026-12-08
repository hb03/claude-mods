// Planschritte im Betrieb: Ablage, Übernahme mit mehreren Sitzungen, Verwaist, /clear, Commit-Zeilen, Eingang und Einspielung
import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { ABGLEICH_TAKT_MS, planLesen } from '../hooks/logik'
import type { Eng } from './helfer'
import { pfad } from './helfer'

const ORDNER = '/projekt/offene-punkte'
const PLAENE = `${ORDNER}/plaene`
const P1 = `${PLAENE}/P1-lernender-kern.md`
const T = new Date(2026, 11, 8, 10, 12).getTime()
const TAG = 24 * 3600_000

const DATEI = `# P1 Lernender Kern | aktiv
ziel: Der Kern lernt aus Fehlern
1 [ ] Stufe 1 bauen
2 [ ] Stufe 1 prüfen | nach 1
3 [ ] Ausrollen | nach 2
`

type Welt = {
  dateien: Map<string, string>
  /** Lebenszeichen anderer Sitzungen (Name → Änderungszeit). */
  lebend: Map<string, number>
  /** Alter einzelner Dateien (Pfad → Änderungszeit); Standard: jetzt. */
  mtime: Map<string, number>
  commits: Set<string>
  /** Feste Ordnerlisten (Pfad → Namen), etwa für das Archiv. */
  liste: Map<string, string[]>
  log: { text: string }
  befehle: string[][]
  toasts: string[]
  kontexte: string[]
  id: { wert: string }
}

function welt(on: On, dateien = new Map<string, string>()): Welt {
  const w: Welt = { dateien, lebend: new Map(), mtime: new Map(), commits: new Set(), liste: new Map(), log: { text: '' }, befehle: [], toasts: [], kontexte: [], id: { wert: 'A' } }
  on('ui.status', () => ({ value: undefined }) as never)
  on('ui.log', () => ({ value: undefined }) as never)
  on('ui.toast', (_, e) => {
    w.toasts.push(String((e as { text?: string }).text))
    return { value: {} } as never
  })
  on('ui.open', () => ({ value: { isPlaced: false } }) as never)
  on('command.register', () => ({ value: {} }) as never)
  on('prompt.context', (_, e) => ({ blocks: e.blocks }) as never)
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('session.start', (_, e) => ({ cwd: e.cwd }) as never)
  on('session.end', () => ({ sessionId: 's1' }) as never)
  on('session.compact', () => ({ messages: [{ role: 'user', text: 'Zusammenfassung', toolUses: [], toolResults: [] }], tokensBefore: 190_000, tokensAfter: 9_000 }) as never)
  on('session.root', () => ({ value: '/projekt' }) as never)
  on('session.id', () => ({ value: w.id.wert }) as never)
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
    if (w.liste.has(p)) return { value: w.liste.get(p)!.map(name => ({ name, kind: 'file', size: 1, mtimeMs: T, isLink: false })) } as never
    if (p === `${ORDNER}/.sitzungen`) {
      return { value: [...w.lebend].map(([name, mtimeMs]) => ({ name, kind: 'file', size: 1, mtimeMs, isLink: false })) } as never
    }
    if (p === PLAENE) {
      const namen = [...dateien.keys()].filter(k => k.startsWith(`${PLAENE}/`) && !k.slice(PLAENE.length + 1).includes('/') && !k.endsWith('.tmp'))
      return { value: namen.map(k => ({ name: k.slice(PLAENE.length + 1), kind: 'file', size: 1, mtimeMs: w.mtime.get(k) ?? T, isLink: false })) } as never
    }
    return { value: [] } as never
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
    if (argv.includes('cat-file')) {
      const kuerzel = String(argv.at(-1)).replace('^{commit}', '')
      return { value: { exitCode: w.commits.has(kuerzel) ? 0 : 1, stdout: '', stderr: '' } } as never
    }
    if (argv.includes('log')) return { value: { exitCode: 0, stdout: w.log.text, stderr: '' } } as never
    return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
  })
  on('prompt.submit', (_, e) => {
    w.kontexte.push((e.context ?? []).join('\n'))
    return { text: e.text } as never
  })
  on('ui.render', ($, e) => {
    const { Box } = $.ui.resolve(e)
    return h(Box, {}) as never
  })
  return w
}

const fertig = ($: Eng, answer: string) =>
  $.turn.complete({ answer, reason: 'answer', durationMs: 1000, isAborted: false, turnId: 't1' } as never)

const nachricht = ($: Eng, text = 'weiter') => $.prompt.submit({ text, origin: { kind: 'composer' } } as never)

const start = ($: Eng) => $.session.start({ cwd: '/projekt', surface: 'terminal', isInteractive: true } as never)

const plan = (w: Welt, name = P1) => planLesen(String(w.dateien.get(name)), 2026)!

test('Block legt P1 an: Datei im Ordner plaene/, eine Rückmeldung an Claude, Einspielung nur einmal', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on)
  await start($)
  await uhr.settle()
  await fertig($, 'Ich lege den Plan an.\n\n```plan\n# Lernender Kern\nziel: Der Kern lernt aus Fehlern\n1. Stufe 1 bauen\n2. Stufe 1 prüfen | nach 1\n```')
  await uhr.settle()
  expect(w.dateien.get(P1)).toBe(`# P1 Lernender Kern | aktiv\nziel: Der Kern lernt aus Fehlern\nangelegt: ${T}\n1 [ ] Stufe 1 bauen\n2 [ ] Stufe 1 prüfen | nach 1\n`)

  await nachricht($)
  await uhr.settle()
  const k1 = w.kontexte.at(-1)!
  expect(k1).toContain('Plan: P1 „Lernender Kern“ angelegt, 2 Schritte, als Nächstes P1.1 Stufe 1 bauen.')
  expect(k1).toContain('Planschritte sind Arbeit für dich, keine Frage an den Nutzer.')
  expect(k1).toContain('P1 Lernender Kern 0/2 · dran: P1.1 Stufe 1 bauen (frei)')

  // Nichts geändert: die Planzeilen gehen nicht noch einmal mit, der Dauerhinweis steht im Kontext-Block
  await nachricht($)
  await uhr.settle()
  expect(w.kontexte.at(-1)).not.toContain('P1 Lernender Kern')
  expect(JSON.stringify(await $.prompt.context({ blocks: [] } as never))).toContain('planschritte')
})

test('Marken: begonnen, stand, erledigt mit echtem Commit; jede bekommt genau eine Rückmeldung', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI]]))
  w.commits.add('5af7980')
  await start($)
  await uhr.settle()
  await fertig($, 'Los.\nschritt begonnen: P1.1\nschritt stand: P1.1 – 3 von 5 Dateien')
  await uhr.settle()
  expect(plan(w).schritte[0]).toMatchObject({ zustand: 'inArbeit', sitzung: 'A', stand: '3 von 5 Dateien' })
  await fertig($, 'Fertig.\nschritt erledigt: P1.1 – Commit 5af7980')
  await uhr.settle()
  expect(plan(w).schritte[0]).toMatchObject({ zustand: 'erledigt', beleg: '5af7980' })
  expect(w.befehle.some(b => b.includes('cat-file') && b.includes('5af7980^{commit}'))).toBe(true)
  await nachricht($)
  await uhr.settle()
  const k = w.kontexte.at(-1)!
  expect(k.match(/^Plan: .*$/gm)).toEqual([
    'Plan: P1.1 begonnen.',
    'Plan: P1.1 Stand vermerkt.',
    'Plan: P1.1 erledigt, als Nächstes P1.2 Stufe 1 prüfen.',
  ])
})

test('Ablehnungen: Commit ohne Fund, kein Beleg, unbekannte Nummer, Vorgänger offen - jede mit Grund, nichts ändert sich', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI]]))
  await start($)
  await uhr.settle()
  await fertig($, 'schritt erledigt: P1.1 – Commit deadbee\nschritt erledigt: P1.1\nschritt begonnen: P9.1\nschritt begonnen: P1.3')
  await uhr.settle()
  expect(w.dateien.get(P1)).toBe(DATEI)
  await nachricht($)
  await uhr.settle()
  const meldungen = w.kontexte.at(-1)!.match(/^Plan: .*$/gm)!
  expect(meldungen).toEqual([
    'Plan: abgelehnt „schritt erledigt: P1.1“ – Commit deadbee gibt es nicht (git cat-file).',
    'Plan: abgelehnt „schritt erledigt: P1.1“ – Beleg fehlt („– Commit <Kürzel>“ oder „– geprüft: <was>“).',
    'Plan: abgelehnt – P9 gibt es nicht (vorhanden: P1).',
    'Plan: abgelehnt „schritt begonnen: P1.3“ – Vorgänger P1.2 noch offen.',
  ])
})

test('Beleg „geprüft: Text“ braucht kein git und wird angenommen', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI]]))
  await start($)
  await uhr.settle()
  await fertig($, 'schritt erledigt: P1.1 – geprüft: von Hand angesehen')
  await uhr.settle()
  expect(plan(w).schritte[0]).toMatchObject({ zustand: 'erledigt', beleg: 'geprüft: von Hand angesehen' })
})

test('Code-Zaun, Zitat und Beispiel-Block ändern nichts und bekommen keine Rückmeldung', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI]]))
  await start($)
  await uhr.settle()
  const erklaerung = 'So sieht eine Marke aus:\n\n```\nschritt erledigt: P1.1 – Commit 5af7980\n```\n\n> schritt begonnen: P1.1\n\n````md\n```plan\n# Fremder Plan\n1. Nie anlegen\n```\n````\n\nund mitten im Satz: schritt begonnen: P1.1 ist nur Text.'
  await fertig($, erklaerung)
  await uhr.settle()
  await nachricht($)
  await uhr.settle()
  expect(w.dateien.get(P1)).toBe(DATEI)
  expect([...w.dateien.keys()].filter(k => k.startsWith(PLAENE))).toEqual([P1])
  expect(w.kontexte.at(-1)).not.toContain('Plan: ')
})

test('zwei Sitzungen übernehmen denselben Schritt: genau eine bekommt ihn, die andere eine Ablehnung', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI]]))
  w.lebend.set('B', T)
  await start($)
  await uhr.settle()
  await fertig($, 'schritt begonnen: P1.1')
  await uhr.settle()
  expect(plan(w).schritte[0]).toMatchObject({ zustand: 'inArbeit', sitzung: 'A' })

  // Sitzung B (frisch gestartet, A lebt): derselbe Schritt wird abgelehnt
  w.id.wert = 'B'
  w.lebend.set('A', T)
  w.lebend.delete('B')
  await start($)
  await uhr.settle()
  await fertig($, 'schritt begonnen: P1.1')
  await uhr.settle()
  expect(plan(w).schritte[0]).toMatchObject({ zustand: 'inArbeit', sitzung: 'A' })
  await nachricht($)
  await uhr.settle()
  expect(w.kontexte.at(-1)).toMatch(/Plan: abgelehnt „schritt begonnen: P1\.1“ – P1\.1 bearbeitet Sitzung A seit \d\d:\d\d\./)
  // Der Schritt von A steht bei B nur als Zahl da, nicht als Text
  expect(w.kontexte.at(-1)).toContain('1 Schritt bei anderen Sitzungen')
  // B arbeitet am nächsten freien Schritt weiter, wenn der Vorgänger fertig ist
  await fertig($, 'schritt begonnen: P1.2')
  await uhr.settle()
  expect(plan(w).schritte[1]!.zustand).toBe('offen')
})

test('Sitzung mit Schritt in Arbeit endet: beim nächsten Start ist er verwaist, samt Stand in der neuen Sitzung sichtbar', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI.replace('1 [ ] Stufe 1 bauen', '1 [>] Stufe 1 bauen | A seit 08.12.2026 10:00 | stand: 3 von 5 Dateien')]]))
  w.id.wert = 'B'
  await start($)
  await uhr.settle()
  expect(plan(w).schritte[0]).toMatchObject({ zustand: 'verwaist', sitzung: 'A', stand: '3 von 5 Dateien' })
  await nachricht($)
  await uhr.settle()
  const k = w.kontexte.at(-1)!
  expect(k).toContain('dran: P1.1 Stufe 1 bauen (verwaist; Stand: 3 von 5 Dateien)')
  expect(k).toContain('P1.1 verwaist, letzter Stand: 3 von 5 Dateien; erst git status und log prüfen, dann `schritt begonnen: P1.1`.')
  // Übernahme geht, der Stand bleibt zunächst erhalten
  await fertig($, 'schritt begonnen: P1.1')
  await uhr.settle()
  expect(plan(w).schritte[0]).toMatchObject({ zustand: 'inArbeit', sitzung: 'B', stand: '3 von 5 Dateien' })
})

test('Stundentakt: eine lebende Sitzung wird mit dem Lebenszeichen nicht verwaist, ohne es nach der Stunde schon', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI.replace('1 [ ] Stufe 1 bauen', '1 [>] Stufe 1 bauen | A seit 08.12.2026 10:00')]]))
  w.id.wert = 'B'
  w.lebend.set('A', T)
  await start($)
  await uhr.settle()
  expect(plan(w).schritte[0]!.zustand).toBe('inArbeit')
  // Eine Stunde später ist das Zeichen von A (T) älter als fünf Minuten
  await uhr.advance(ABGLEICH_TAKT_MS)
  await uhr.settle()
  expect(plan(w).schritte[0]!.zustand).toBe('verwaist')
})

test('/clear: die eigenen Schritte wandern auf die neue Sitzungs-ID; nach /clear und Compaction steht der Schritt mit Stand wieder im Kontext', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI.replace('1 [ ] Stufe 1 bauen', '1 [>] Stufe 1 bauen | A seit 08.12.2026 10:00 | stand: 3 von 5 Dateien')]]))
  w.lebend.set('A', T)
  await start($)
  await uhr.settle()
  await nachricht($)
  await uhr.settle()
  expect(w.kontexte.at(-1)).toContain('dran: P1.1 Stufe 1 bauen (du; Stand: 3 von 5 Dateien)')
  await nachricht($)
  await uhr.settle()
  expect(w.kontexte.at(-1)).not.toContain('dran: P1.1')

  w.id.wert = 'C'
  await $.session.end({ reason: 'clear' } as never)
  await uhr.settle()
  expect(plan(w).schritte[0]).toMatchObject({ zustand: 'inArbeit', sitzung: 'C', stand: '3 von 5 Dateien' })
  await nachricht($)
  await uhr.settle()
  expect(w.kontexte.at(-1)).toContain('dran: P1.1 Stufe 1 bauen (du; Stand: 3 von 5 Dateien)')

  await nachricht($)
  await uhr.settle()
  expect(w.kontexte.at(-1)).not.toContain('dran: P1.1')
  await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'Zusammenfassung', toolUses: [], toolResults: [] }] } as never)
  await uhr.settle()
  await nachricht($)
  await uhr.settle()
  expect(w.kontexte.at(-1)).toContain('dran: P1.1 Stufe 1 bauen (du; Stand: 3 von 5 Dateien)')
})

test('Commit mit „Plan: P1.1 erledigt“ hakt ab, eine bloße Nennung nur das Kürzel in den Stand', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI]]))
  await start($)
  await uhr.settle()
  w.log.text = '\x1eabc1234\x1fStufe 1 gebaut\n\nPlan: P1.1 erledigt\n\x1edef5678\x1fVorarbeit zu P1.2\n'
  await fertig($, 'Gebaut und committet.')
  await uhr.settle()
  expect(plan(w).schritte[0]).toMatchObject({ zustand: 'erledigt', beleg: 'abc1234' })
  expect(plan(w).schritte[1]).toMatchObject({ zustand: 'offen', stand: 'Commit def5678 nennt den Schritt' })
  await nachricht($)
  await uhr.settle()
  expect(w.kontexte.at(-1)).toContain('Plan: P1.1 erledigt (Commit abc1234).')

  // Nur die Nennung: nichts wird erledigt
  w.log.text = '\x1e1111111\x1fArbeit an P1.2, noch nicht fertig\n'
  await fertig($, 'Weiter.')
  await uhr.settle()
  expect(plan(w).schritte[1]!.zustand).toBe('offen')
  expect(plan(w).schritte[1]!.stand).toContain('1111111')
})

test('Punkt geschlossen: der Schritt „wartet #N“ wird frei, das Ergebnis steht im Stand; der Plan schließt sich mit dem letzten Schritt', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, '# P1 Klein | aktiv\n1 [!] Warten | wartet #1\n']]))
  await start($)
  await uhr.settle()
  await fertig($, '```offen\n# Entscheidung\nWelche Variante?\na) Variante A\nb) Variante B\n```')
  await uhr.settle()
  await fertig($, 'schritt blockiert: P1.1 – #1')
  await uhr.settle()
  expect(plan(w).schritte[0]).toMatchObject({ zustand: 'blockiert', wartet: 1 })
  await $.command.run({ command: 'offen', args: '1 erledigt' } as never)
  await uhr.settle()
  expect(plan(w).schritte[0]).toMatchObject({ zustand: 'offen' })
  expect(plan(w).schritte[0]!.stand).toMatch(/^#1 geschlossen/)

  await fertig($, 'schritt erledigt: P1.1 – geprüft: Variante umgesetzt')
  await uhr.settle()
  expect(plan(w).zustand).toBe('erledigt')
  expect(w.toasts.some(t => t.includes('P1 „Klein“ abgeschlossen'))).toBe(true)
  const verlauf = [...w.dateien.entries()].find(([k]) => /antworten-2026-12-08\.md$/.test(k))?.[1] ?? ''
  expect(verlauf).toContain('Plan P1 Klein – abgeschlossen')
  // Ein abgeschlossener Plan steht in keiner Einspielung mehr
  await nachricht($)
  await uhr.settle()
  expect(w.kontexte.at(-1)).not.toContain('P1 Klein')
  expect(JSON.stringify(await $.prompt.context({ blocks: [] } as never))).not.toContain('planschritte')
})

test('Plan-Nummern werden nie wiederverwendet: auch die aus archiv/plaene/ und archiv/index-*.md zählen', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([['/projekt/offene-punkte/archiv/index-2026.md', 'P5 · Alt · 01.12.–02.12. · erledigt · 2 Schritte · abc1234 · plaene/P5-alt.md\n']]))
  w.liste.set(`${ORDNER}/archiv`, ['index-2026.md'])
  w.liste.set(`${ORDNER}/archiv/plaene`, ['P7-erledigt.md'])
  await start($)
  await uhr.settle()
  await fertig($, '```plan\n# Neuer Plan\n1. Erster Schritt\n```')
  await uhr.settle()
  expect(w.dateien.has(`${PLAENE}/P8-neuer-plan.md`)).toBe(true)
})

test('14 Tage ohne Änderung: ein normaler Punkt an den Nutzer, einmal', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI]]))
  w.mtime.set(P1, T - 15 * TAG)
  await start($)
  await uhr.settle()
  const offen = String(((await $.command.run({ command: 'offen', args: '' } as never)) as { text?: string }).text)
  expect(offen).toContain('P1 ruht seit 14 Tagen')
  expect(offen).toContain('Weiterarbeiten')
  expect(plan(w).gemeldet).toBe(T)
  // Der zweite Takt meldet nicht noch einmal (die Datei trägt „gemeldet“, der Zeitstempel bleibt alt)
  w.mtime.set(P1, T - 16 * TAG)
  await uhr.advance(ABGLEICH_TAKT_MS)
  await uhr.settle()
  const nochmal = String(((await $.command.run({ command: 'offen', args: '' } as never)) as { text?: string }).text)
  expect(nochmal.match(/P1 ruht seit 14 Tagen/g)).toHaveLength(1)
})

test('Haiku-Abgleich: Schritte seit 6 Stunden im selben Aufruf wie die Punkte; Haiku schließt nie, vermerkt nur laut Abgleich', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI.replace('1 [ ] Stufe 1 bauen', '1 [>] Stufe 1 bauen | A seit 08.12.2026 02:00 | stand: fast fertig')]]))
  w.id.wert = 'B'
  w.mtime.set(P1, T - 8 * 3600_000)
  w.commits.add('abc1234')
  const anfragen: string[] = []
  const systeme: string[] = []
  on('model.complete', (_, e) => {
    anfragen.push(String(e.prompt))
    systeme.push(JSON.stringify(e.system))
    return { value: { isAnswered: true, text: '{"ergebnisse":[],"schritte":[{"schritt":"P1.1","kuerzel":"abc1234","grund":"Commit baut Stufe 1"},{"schritt":"P1.2","kuerzel":"fffffff"}]}' } } as never
  })
  await start($)
  await uhr.settle()
  expect(anfragen).toHaveLength(1)
  expect(anfragen[0]).toContain('PLANSCHRITTE')
  expect(anfragen[0]).toContain('P1.1 (verwaist')
  expect(systeme[0]).toContain('PLANSCHRITTE')
  const s = plan(w).schritte
  expect(s[0]).toMatchObject({ zustand: 'verwaist', stand: 'laut Abgleich erledigt (abc1234) · fast fertig' })
  // P1.2 wartet auf P1.1 und ist kein Kandidat; ein Kürzel, das git nicht kennt, würde ohnehin nicht vermerkt
  expect(s[1]!.stand).toBeUndefined()
  expect(anfragen[0]).not.toContain('P1.2')
})

test('Sitzung ohne Menschen schreibt ihr Lebenszeichen selbst und bekommt nur eigene Pläne eingespielt', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI.replace('1 [ ] Stufe 1 bauen', '1 [>] Stufe 1 bauen | A seit 08.12.2026 10:00')]]))
  await $.session.start({ cwd: '/projekt', surface: null, isInteractive: false } as never)
  await uhr.settle()
  expect(w.dateien.has(`${ORDNER}/.sitzungen/A`)).toBe(true)
  await nachricht($)
  await uhr.settle()
  expect(w.kontexte.at(-1)).toContain('dran: P1.1 Stufe 1 bauen (du)')
  expect(JSON.stringify(await $.prompt.context({ blocks: [] } as never))).toContain('planschritte')
  expect(JSON.stringify(await $.prompt.context({ blocks: [] } as never))).not.toContain('offenePunkte')
})

test('Kontext wird gebucht: eigene Teile für Pläne in kosten.jsonl, getrennt ausgewiesen', async ($, on) => {
  const uhr = mock.clock(on, { now: T })
  const w = welt(on, new Map([[P1, DATEI]]))
  await start($)
  await uhr.settle()
  await nachricht($)
  await uhr.settle()
  const zeilen = String(w.dateien.get(`${ORDNER}/kosten.jsonl`) ?? '').split('\n').filter(z => z !== '').map(z => JSON.parse(z) as { art: string; teile?: Record<string, number>; eingabe: number })
  const kontext = zeilen.filter(z => z.art === 'kontext')
  expect(kontext.length).toBe(1)
  expect(kontext[0]!.teile?.plaene ?? 0).toBeGreaterThan(30)
  // Einspielung (rund 110 Tokens) plus Dauerhinweis (rund 95): der Dauerhinweis geht mit jeder Nachricht, die Zeilen nur bei Änderung
  expect(kontext[0]!.teile?.plaene).toBeLessThan(260)
})
