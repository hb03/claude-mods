// Reine Funktionen aus hooks/logik/plan.ts: Plandatei, ```plan-Block, Marken, Übergänge, Einspielung
import { describe, expect, test } from 'claude-code/testing'

import {
  PLAN_HINWEIS, PLAN_MAX_SCHRITTE, abgleichVermerken, belegLesen, blockAnwenden, commitAnwenden, frei, hatPlanEingang, kostenAuswerten,
  liesPlanAbgleich, markeAnwenden, markenCommits, planAbgleichKandidaten, planBloeckeLesen, planCommitTreffer, planDateiName, planEinspielung,
  planLesen, planMarkenLesen, planRuhePunkt, planText, punktFrei, ruheFaellig, sitzungUebertragen, verwaistErkennen, wirksam,
} from '../hooks/logik'
import type { Plan, PlanKontext } from '../hooks/logik'

const T = new Date(2026, 11, 8, 10, 12).getTime()

const DATEI = `# P7 Lernender Kern | aktiv
ziel: Der Kern lernt aus Fehlern
bezug: #884, #887
details: plan-lernender-kern.md
1 [x] Stufe 1 bauen | 5af7980 | 08.12.
2 [>] Stufe 1 prüfen | a7f06a2d seit 08.12.2026 10:12 | stand: 9 von 12 Tests grün
3 [ ] Ausrollen mumu1 | nach 2
4 [!] Vorspielen einbauen | wartet #899
`

const k = (extra: Partial<PlanKontext> = {}): PlanKontext => ({ sitzung: 'a7f06a2d', lebende: new Set(), jetzt: T, ...extra })

const plan = (): Plan => planLesen(DATEI)!

describe('Plandatei', () => {
  test('lesen: Kopf, Zustände, Angaben je Schritt', () => {
    const p = plan()
    expect([p.nr, p.titel, p.zustand, p.ziel, p.bezug, p.details]).toEqual([7, 'Lernender Kern', 'aktiv', 'Der Kern lernt aus Fehlern', '#884, #887', 'plan-lernender-kern.md'])
    expect(p.schritte.map(s => [s.nr, s.zustand])).toEqual([[1, 'erledigt'], [2, 'inArbeit'], [3, 'offen'], [4, 'blockiert']])
    expect(p.schritte[0]).toMatchObject({ beleg: '5af7980', am: '08.12.' })
    expect(p.schritte[1]).toMatchObject({ sitzung: 'a7f06a2d', seit: T, stand: '9 von 12 Tests grün' })
    expect(p.schritte[2]!.nach).toEqual([2])
    expect(p.schritte[3]!.wartet).toBe(899)
  })

  test('Zeit ohne Jahr (Beispielformat) wird mit dem Bezugsjahr gelesen; schreiben und lesen ergibt dasselbe', () => {
    const ohneJahr = planLesen(DATEI.replace('08.12.2026 10:12', '08.12. 10:12'), 2026)!
    expect(ohneJahr.schritte[1]!.seit).toBe(T)
    expect(planLesen(planText(plan()))).toEqual(plan())
  })

  test('Zustände entfällt und verwaist, Beleg „geprüft“, Abbruchgrund und Meldemarke bleiben erhalten', () => {
    const p: Plan = {
      nr: 3, titel: 'T', zustand: 'abgebrochen', ziel: '', bezug: '', details: '', grund: 'nicht mehr nötig', gemeldet: 5,
      schritte: [
        { nr: 1, zustand: 'entfaellt', text: 'a', nach: [], grund: 'überholt' },
        { nr: 2, zustand: 'verwaist', text: 'b', nach: [1], sitzung: 'x1', seit: T, stand: 'halb' },
        { nr: 3, zustand: 'erledigt', text: 'c', nach: [], beleg: 'geprüft: Test grün', am: '08.12.' },
      ],
    }
    expect(planText(p)).toContain('1 [-] a | überholt')
    expect(planText(p)).toContain('2 [?] b | nach 1 | x1 seit 08.12.2026 10:12 | stand: halb')
    expect(planLesen(planText(p))).toEqual(p)
  })

  test('Dateiname: Nummer und Kurzname ohne Umlaute; ohne Titel „plan“', () => {
    expect(planDateiName(7, 'Lernender Kern')).toBe('P7-lernender-kern.md')
    expect(planDateiName(12, 'Größe prüfen: Äpfel & Öl!')).toBe('P12-groesse-pruefen-aepfel-oel.md')
    expect(planDateiName(2, '???')).toBe('P2-plan.md')
  })

  test('eine Plandatei mit 20 Schritten bleibt unter 3 kB', () => {
    const p: Plan = { ...plan(), schritte: Array.from({ length: 20 }, (_, i) => ({ nr: i + 1, zustand: 'inArbeit' as const, text: 'x'.repeat(120), nach: [], sitzung: 'a7f06a2d-0000-0000-0000-000000000000', seit: T, stand: 'y'.repeat(200) })) }
    expect(planText({ ...p, schritte: p.schritte.map(s => ({ ...s, stand: '', zustand: 'offen' as const })) }).length).toBeLessThan(3000)
  })
})

describe('```plan-Block und Marken lesen', () => {
  const BLOCK = `Ich lege den Plan an.

\`\`\`plan
# Lernender Kern
ziel: Der Kern lernt aus Fehlern
bezug: #884
1. Stufe 1 bauen
2. Stufe 1 prüfen | nach 1
3. Ausrollen | nach 2 | wartet #899
\`\`\`
`

  test('neuer Plan: Kopf, Angaben, Schritte mit nach und wartet', () => {
    const [b] = planBloeckeLesen(BLOCK)
    expect(b).toMatchObject({ titel: 'Lernender Kern', ziel: 'Der Kern lernt aus Fehlern', bezug: '#884' })
    expect(b!.nr).toBeUndefined()
    expect(b!.schritte).toEqual([{ nr: 1, text: 'Stufe 1 bauen', nach: [] }, { nr: 2, text: 'Stufe 1 prüfen', nach: [1] }, { nr: 3, text: 'Ausrollen', nach: [2], wartet: 899 }])
  })

  test('Änderung mit Nummer im Kopf', () => {
    const [b] = planBloeckeLesen('```plan\n# P7 Neuer Titel\n4. Mehr\n```')
    expect(b).toMatchObject({ nr: 7, titel: 'Neuer Titel' })
  })

  test('ein ```plan im längeren Zaun, im Zitat oder eingerückt ist nur Beispiel', () => {
    expect(planBloeckeLesen('So sieht es aus:\n````\n```plan\n# X\n1. y\n```\n````\n')).toEqual([])
    expect(planBloeckeLesen('> ```plan\n> # X\n> 1. y\n> ```\n')).toEqual([])
    expect(planBloeckeLesen('~~~\n```plan\n# X\n1. y\n```\n~~~')).toEqual([])
    expect(planBloeckeLesen('    ```plan\n    # X\n    1. y\n    ```')).toEqual([])
  })

  test('nicht verstandene Zeilen und Angaben landen in fehler', () => {
    const [b] = planBloeckeLesen('```plan\n# T\n1. a | bis morgen\nirgendwas\n```')
    expect(b!.fehler.length).toBe(2)
  })

  test('Marken: nur am Zeilenanfang, nur mit P-Nummer; Text nach „–“', () => {
    const antwort = `Fertig.

schritt erledigt: P7.2 – Commit abc1234
**schritt stand: P7.3 – 9 von 12 Tests grün**
schritt begonnen: P7.4
schritt blockiert: P7.5 – #899
schritt entfällt: P7.6 – nicht mehr nötig
plan ruht: P7
plan abgebrochen: P8 – Grund`
    expect(planMarkenLesen(antwort)).toEqual([
      { art: 'erledigt', plan: 7, schritt: 2, text: 'Commit abc1234' },
      { art: 'stand', plan: 7, schritt: 3, text: '9 von 12 Tests grün' },
      { art: 'begonnen', plan: 7, schritt: 4, text: '' },
      { art: 'blockiert', plan: 7, schritt: 5, text: '#899' },
      { art: 'entfaellt', plan: 7, schritt: 6, text: 'nicht mehr nötig' },
      { art: 'ruht', plan: 7, text: '' },
      { art: 'abgebrochen', plan: 8, text: 'Grund' },
    ])
  })

  test('Marken ohne P-Nummer, mitten im Satz, in Zitat, Code-Zaun oder eingerückt zählen nicht', () => {
    expect(planMarkenLesen('schritt erledigt: Stufe 1\nschritt erledigt: 2\nerledigt: #3\nIch schreibe schritt erledigt: P7.2 – Commit abc1234 mitten im Satz')).toEqual([])
    expect(planMarkenLesen('> schritt erledigt: P7.2 – Commit abc1234')).toEqual([])
    expect(planMarkenLesen('```\nschritt erledigt: P7.2 – Commit abc1234\n```')).toEqual([])
    expect(planMarkenLesen('````md\n```\nschritt erledigt: P7.2 – Commit abc1234\n```\n````')).toEqual([])
    expect(planMarkenLesen('    schritt erledigt: P7.2 – Commit abc1234')).toEqual([])
    expect(planMarkenLesen('- schritt erledigt: P7.2 – Commit abc1234')).toEqual([])
  })

  test('Marken zählen auch nach einem geschlossenen Zaun; Punkte-Marken sind keine Plan-Marken', () => {
    expect(planMarkenLesen('```\ncode\n```\nschritt begonnen: P1.1')).toHaveLength(1)
    expect(planMarkenLesen('erledigt: #3 – Commit abc1234\nüberholt: #4')).toEqual([])
  })

  test('Vorprüfung hatPlanEingang', () => {
    expect(hatPlanEingang('Nichts Besonderes. erledigt: #3')).toBe(false)
    expect(hatPlanEingang('schritt erledigt: P7.2 – Commit abc1234')).toBe(true)
    expect(hatPlanEingang(BLOCK)).toBe(true)
  })

  test('Beleg: Commit-Kürzel oder „geprüft: Text“, sonst keiner', () => {
    expect(belegLesen('Commit 5AF7980')).toEqual({ art: 'commit', kuerzel: '5af7980' })
    expect(belegLesen('geprüft: Tests laufen')).toEqual({ art: 'geprueft', text: 'Tests laufen' })
    expect(belegLesen('geprueft: ohne Umlaut')).toEqual({ art: 'geprueft', text: 'ohne Umlaut' })
    expect(belegLesen('fertig')).toBeNull()
    expect(belegLesen('Commit abc')).toBeNull()
    expect(belegLesen('')).toBeNull()
    expect(markenCommits(planMarkenLesen('schritt erledigt: P1.1 – Commit abc1234\nschritt erledigt: P1.2 – geprüft: ok'))).toEqual(['abc1234'])
  })
})

describe('Zustandsübergänge', () => {
  const mk = (art: 'begonnen' | 'stand' | 'erledigt' | 'blockiert' | 'entfaellt', schritt: number, text = '') => ({ art, plan: 7, schritt, text }) as const

  test('begonnen: offener Schritt geht in Arbeit; Vorgänger muss erledigt sein', () => {
    const r = markeAnwenden(plan(), mk('begonnen', 3), k())
    expect(r.ok).toBe(false)
    expect(r.antwort).toContain('Vorgänger P7.2 noch offen')
    const p = markeAnwenden(plan(), mk('erledigt', 2, 'Commit 5af7980'), k()).plan
    const b = markeAnwenden(p, mk('begonnen', 3), k({ sitzung: 'neu-1' }))
    expect(b.ok).toBe(true)
    expect(b.plan.schritte[2]).toMatchObject({ zustand: 'inArbeit', sitzung: 'neu-1', seit: T })
  })

  test('begonnen auf einen Schritt einer lebenden anderen Sitzung wird abgelehnt', () => {
    const r = markeAnwenden(plan(), mk('begonnen', 2), k({ sitzung: 'fremd-1', lebende: new Set(['a7f06a2d']) }))
    expect(r.ok).toBe(false)
    expect(r.antwort).toContain('P7.2 bearbeitet Sitzung a7f0 seit 10:12')
  })

  test('begonnen übernimmt, wenn die haltende Sitzung nicht mehr lebt (verwaist)', () => {
    const r = markeAnwenden(plan(), mk('begonnen', 2), k({ sitzung: 'neu-1' }))
    expect(r.ok).toBe(true)
    expect(r.antwort).toContain('von verwaister Sitzung übernommen')
    expect(r.antwort).toContain('Letzter Stand: 9 von 12 Tests grün')
    expect(r.plan.schritte[1]!.sitzung).toBe('neu-1')
  })

  test('begonnen beim eigenen Schritt ist harmlos; auf wartende, erledigte, unbekannte Schritte abgelehnt', () => {
    expect(markeAnwenden(plan(), mk('begonnen', 2), k()).antwort).toContain('läuft schon bei dir')
    expect(markeAnwenden(plan(), mk('begonnen', 4), k()).antwort).toContain('wartet auf #899')
    expect(markeAnwenden(plan(), mk('begonnen', 1), k()).antwort).toContain('schon erledigt')
    expect(markeAnwenden(plan(), mk('begonnen', 9), k()).antwort).toContain('P7.9 gibt es nicht')
  })

  test('stand: überschreibt, höchstens 200 Zeichen; nur am begonnenen Schritt', () => {
    const r = markeAnwenden(plan(), mk('stand', 2, 'x'.repeat(300)), k())
    expect(r.ok).toBe(true)
    expect(r.plan.schritte[1]!.stand!.length).toBe(200)
    const r2 = markeAnwenden(plan(), mk('stand', 2, 'zweiter Stand'), k())
    expect(r2.plan.schritte[1]!.stand).toBe('zweiter Stand')
    expect(markeAnwenden(plan(), mk('stand', 3, 'x'), k()).antwort).toContain('ist nicht begonnen')
    expect(markeAnwenden(plan(), mk('stand', 2, ''), k()).ok).toBe(false)
  })

  test('erledigt: Beleg Pflicht, Commit wird nur mit gefundenem Kürzel angenommen', () => {
    expect(markeAnwenden(plan(), mk('erledigt', 2), k()).antwort).toContain('Beleg fehlt')
    expect(markeAnwenden(plan(), mk('erledigt', 2, 'fertig'), k()).ok).toBe(false)
    const falsch = markeAnwenden(plan(), mk('erledigt', 2, 'Commit deadbee'), k({ commits: new Map([['deadbee', false]]) }))
    expect(falsch.ok).toBe(false)
    expect(falsch.antwort).toContain('Commit deadbee gibt es nicht')
    const gut = markeAnwenden(plan(), mk('erledigt', 2, 'Commit 5af7980'), k({ commits: new Map([['5af7980', true]]) }))
    expect(gut.ok).toBe(true)
    expect(gut.plan.schritte[1]).toMatchObject({ zustand: 'erledigt', beleg: '5af7980', am: '08.12.' })
    expect(gut.plan.schritte[1]!.sitzung).toBeUndefined()
    expect(gut.antwort).toBe('Plan: P7.2 erledigt, als Nächstes P7.3 Ausrollen mumu1.')
    const geprueft = markeAnwenden(plan(), mk('erledigt', 2, 'geprüft: 12 von 12 grün'), k())
    expect(geprueft.plan.schritte[1]!.beleg).toBe('geprüft: 12 von 12 grün')
  })

  test('erledigt: Vorgänger noch offen, fremder lebender Bearbeiter, schon erledigt', () => {
    expect(markeAnwenden(plan(), mk('erledigt', 3, 'geprüft: x'), k()).antwort).toContain('Vorgänger P7.2 noch offen')
    expect(markeAnwenden(plan(), mk('erledigt', 2, 'geprüft: x'), k({ sitzung: 'fremd', lebende: new Set(['a7f06a2d']) })).antwort).toContain('bearbeitet Sitzung a7f0')
    expect(markeAnwenden(plan(), mk('erledigt', 1, 'geprüft: x'), k()).antwort).toContain('schon erledigt')
  })

  test('blockiert: braucht einen offenen Punkt; der Schritt gibt den Bearbeiter frei', () => {
    expect(markeAnwenden(plan(), mk('blockiert', 2, 'bald'), k()).antwort).toContain('Punkt-Nummer oder Zeit fehlt')
    expect(markeAnwenden(plan(), mk('blockiert', 2, '#5'), k({ offenePunkte: new Set([1]) })).antwort).toContain('#5 ist kein offener Punkt')
    const r = markeAnwenden(plan(), mk('blockiert', 2, '#5'), k({ offenePunkte: new Set([5]) }))
    expect(r.plan.schritte[1]).toMatchObject({ zustand: 'blockiert', wartet: 5 })
    expect(r.plan.schritte[1]!.sitzung).toBeUndefined()
  })

  test('entfällt: Grund Pflicht; zählt für den Abschluss und gibt Nachfolger frei', () => {
    expect(markeAnwenden(plan(), mk('entfaellt', 3), k()).ok).toBe(false)
    const r = markeAnwenden(plan(), mk('entfaellt', 2, 'unnötig'), k())
    expect(r.plan.schritte[1]).toMatchObject({ zustand: 'entfaellt', grund: 'unnötig' })
    expect(frei(r.plan, r.plan.schritte[2]!, T)).toBe(true)
  })

  test('Plan schließt sich, wenn alle Schritte erledigt oder entfallen sind; danach alles abgelehnt', () => {
    let p = plan()
    p = markeAnwenden(p, mk('erledigt', 2, 'geprüft: ok'), k()).plan
    p = markeAnwenden(p, mk('begonnen', 3), k()).plan
    p = markeAnwenden(p, mk('erledigt', 3, 'geprüft: ok'), k()).plan
    p = markeAnwenden(p, mk('entfaellt', 4, 'nicht nötig'), k()).plan
    expect(p.zustand).toBe('erledigt')
    const spaet = markeAnwenden(p, mk('stand', 3, 'x'), k())
    expect(spaet.ok).toBe(false)
    expect(spaet.antwort).toContain('P7 ist schon abgeschlossen')
  })

  test('der letzte Schritt meldet den Abschluss', () => {
    const p = planLesen('# P1 Klein | aktiv\n1 [ ] a\n')!
    const r2 = markeAnwenden(p, { art: 'erledigt', plan: 1, schritt: 1, text: 'geprüft: ok' }, k())
    expect(r2.abgeschlossen).toBe(true)
    expect(r2.antwort).toBe('Plan: P1.1 erledigt – damit ist P1 abgeschlossen.')
  })

  test('plan ruht / abgebrochen; begonnen weckt einen ruhenden Plan', () => {
    const ruht = markeAnwenden(plan(), { art: 'ruht', plan: 7, text: '' }, k())
    expect(ruht.plan.zustand).toBe('ruht')
    expect(markeAnwenden(plan(), { art: 'abgebrochen', plan: 7, text: '' }, k()).ok).toBe(false)
    const ab = markeAnwenden(plan(), { art: 'abgebrochen', plan: 7, text: 'Weg gewechselt' }, k())
    expect(ab.plan).toMatchObject({ zustand: 'abgebrochen', grund: 'Weg gewechselt' })
    const weck = markeAnwenden(ruht.plan, mk('begonnen', 2), k())
    expect(weck.plan.zustand).toBe('aktiv')
    expect(weck.antwort).toContain('war ruhend')
  })
})

describe('Block anwenden', () => {
  const block = (text: string) => planBloeckeLesen(`\`\`\`plan\n${text}\n\`\`\``)[0]!

  test('neuer Plan: Schritte mit wartet sind blockiert, Rückmeldung nennt den ersten freien', () => {
    const r = blockAnwenden(block('# Neuer Plan\nziel: z\n1. Erst\n2. Dann | nach 1\n3. Warten | wartet #5'), [], k({ offenePunkte: new Set([5]) }), 8)
    expect(r.ok).toBe(true)
    expect(r.plan!.nr).toBe(8)
    expect(r.plan!.schritte.map(s => s.zustand)).toEqual(['offen', 'offen', 'blockiert'])
    expect(r.antwort).toBe('Plan: P8 „Neuer Plan“ angelegt, 3 Schritte, als Nächstes P8.1 Erst.')
  })

  test('Ablehnungen: kein Titel, keine Schritte, zu viele, Lücke, nach nach vorn, wartet auf unbekannten Punkt, doppelter Titel', () => {
    expect(blockAnwenden(block('1. a'), [], k(), 1).antwort).toContain('Titel fehlt')
    expect(blockAnwenden(block('# T'), [], k(), 1).antwort).toContain('mindestens ein Schritt')
    const viele = Array.from({ length: PLAN_MAX_SCHRITTE + 1 }, (_, i) => `${i + 1}. s`).join('\n')
    expect(blockAnwenden(block(`# T\n${viele}`), [], k(), 1).antwort).toContain('höchstens 20 Schritte')
    expect(blockAnwenden(block('# T\n1. a\n3. b'), [], k(), 1).antwort).toContain('fortlaufend')
    expect(blockAnwenden(block('# T\n1. a | nach 2\n2. b'), [], k(), 1).antwort).toContain('frühere Schritte')
    expect(blockAnwenden(block('# T\n1. a | wartet #9'), [], k({ offenePunkte: new Set([1]) }), 1).antwort).toContain('#9 ist kein offener Punkt')
    expect(blockAnwenden(block('# Lernender   KERN\n1. a'), [plan()], k(), 8).antwort).toContain('P7 „Lernender Kern“ gibt es schon')
  })

  test('zu langer Schrittext wird gekürzt und gemeldet', () => {
    const r = blockAnwenden(block(`# T\n1. ${'x'.repeat(200)}`), [], k(), 1)
    expect(r.plan!.schritte[0]!.text.length).toBe(120)
    expect(r.antwort).toContain('Schritt 1 auf 120 Zeichen gekürzt')
  })

  test('Änderung: offene Schritte ersetzen, neue anhängen, erledigte bleiben unverändert', () => {
    const r = blockAnwenden(block('# P7\n1. Stufe 1 neu schreiben\n3. Ausrollen auf mumu2 | nach 2\n5. Aufräumen | nach 3'), [plan()], k({ sitzung: 'a7f06a2d' }), 0)
    expect(r.ok).toBe(true)
    expect(r.plan!.schritte[0]!.text).toBe('Stufe 1 bauen')
    expect(r.plan!.schritte[2]!.text).toBe('Ausrollen auf mumu2')
    expect(r.plan!.schritte[4]).toMatchObject({ nr: 5, text: 'Aufräumen', zustand: 'offen' })
    expect(r.antwort).toContain('P7.3 ersetzt')
    expect(r.antwort).toContain('1 neu angehängt')
    expect(r.antwort).toContain('P7.1 ist schon erledigt, nicht geändert')
  })

  test('Änderung: nur Erledigtes oder fremd Gehaltenes ändert nichts und wird abgelehnt', () => {
    const r = blockAnwenden(block('# P7\n1. anders'), [plan()], k(), 0)
    expect(r.ok).toBe(false)
    const fremd = blockAnwenden(block('# P7\n2. anders'), [plan()], k({ sitzung: 'andere', lebende: new Set(['a7f06a2d']) }), 0)
    expect(fremd.ok).toBe(false)
    expect(fremd.antwort).toContain('bearbeitet Sitzung a7f0')
    expect(blockAnwenden(block('# P9\n1. a'), [plan()], k(), 0).antwort).toContain('P9 gibt es nicht')
    const zu = { ...plan(), zustand: 'erledigt' as const }
    expect(blockAnwenden(block('# P7\n5. neu'), [zu], k(), 0).antwort).toContain('schon abgeschlossen')
  })

  test('Änderung: wartet macht blockiert, Wegfall von wartet öffnet wieder; Titel und Ziel ändern sich', () => {
    const r = blockAnwenden(block('# P7 Anderer Name\nziel: neu\n3. Ausrollen | nach 2 | wartet #899\n4. Vorspielen'), [plan()], k({ offenePunkte: new Set([899]) }), 0)
    expect(r.plan!.titel).toBe('Anderer Name')
    expect(r.plan!.ziel).toBe('neu')
    expect(r.plan!.schritte[2]).toMatchObject({ zustand: 'blockiert', wartet: 899 })
    expect(r.plan!.schritte[3]).toMatchObject({ zustand: 'offen' })
    expect(r.plan!.schritte[3]!.wartet).toBeUndefined()
  })
})

describe('Verwaist, Freigabe, Ruhe, Sitzungswechsel', () => {
  test('verwaistErkennen: Schritt in Arbeit bei toter Sitzung wird verwaist, Stand bleibt; lebende und eigene nicht', () => {
    const v = verwaistErkennen(plan(), k({ sitzung: 'neu-1' }))
    expect(v!.schritte[1]).toMatchObject({ zustand: 'verwaist', sitzung: 'a7f06a2d', stand: '9 von 12 Tests grün' })
    expect(verwaistErkennen(plan(), k({ sitzung: 'neu-1', lebende: new Set(['a7f06a2d']) }))).toBeNull()
    expect(verwaistErkennen(plan(), k())).toBeNull()
    expect(wirksam(plan().schritte[1]!, k({ sitzung: 'neu-1' }))).toBe('verwaist')
    expect(verwaistErkennen({ ...plan(), zustand: 'erledigt' }, k({ sitzung: 'neu-1' }))).toBeNull()
  })

  test('punktFrei: wartende Schritte werden offen, das Ergebnis kommt in den Stand', () => {
    const p = punktFrei(plan(), 899, 'Variante a gewählt')!
    expect(p.schritte[3]).toMatchObject({ zustand: 'offen', stand: '#899 geschlossen: Variante a gewählt' })
    expect(p.schritte[3]!.wartet).toBeUndefined()
    expect(punktFrei(plan(), 12, '')).toBeNull()
  })

  test('ruheFaellig: 14 Tage, nur einmal, nur aktive Pläne', () => {
    const p = plan()
    const alt = T - 15 * 24 * 3600_000
    expect(ruheFaellig(p, alt, T)).toBe(true)
    expect(ruheFaellig(p, T - 13 * 24 * 3600_000, T)).toBe(false)
    expect(ruheFaellig({ ...p, gemeldet: 1 }, alt, T)).toBe(false)
    expect(ruheFaellig({ ...p, zustand: 'ruht' }, alt, T)).toBe(false)
    const punkt = planRuhePunkt(p, 'x1', T, 'a7f06a2d')
    expect(punkt.titel).toBe('P7 ruht seit 14 Tagen')
    expect(punkt.optionen.map(o => o.label)).toEqual(['Weiterarbeiten', 'Ruhen lassen', 'Abbrechen, Grund:'])
  })

  test('sitzungUebertragen (/clear): die Schritte wandern auf die neue ID', () => {
    const p = sitzungUebertragen(plan(), 'a7f06a2d', 'neu-1')!
    expect(p.schritte[1]!.sitzung).toBe('neu-1')
    expect(sitzungUebertragen(plan(), 'andere', 'neu-1')).toBeNull()
  })
})

describe('Einspielung', () => {
  const zweiPlaene = (): Plan[] => [plan(), planLesen('# P8 Zweiter Plan | aktiv\n1 [ ] Erst das Eine\n2 [ ] Dann das Andere | nach 1\n')!]

  test('eine Zeile je Plan mit Fortschritt, dran, Bearbeiter und Stand; Kopfsatz laut Entscheidung #906', () => {
    const text = planEinspielung([plan()], k())
    expect(text).toContain('Planschritte sind Arbeit für dich, keine Frage an den Nutzer. Erledige zuerst, was die Nachricht des Nutzers verlangt; danach nimm den nächsten freien Schritt mit `schritt begonnen: P7.2` auf und arbeite ihn ab.')
    expect(text).toContain('P7 Lernender Kern 1/4 · dran: P7.2 Stufe 1 prüfen (du; Stand: 9 von 12 Tests grün)')
  })

  test('freier Schritt als „frei“, verwaister mit letztem Stand und Anleitung', () => {
    const frisch = planEinspielung([planLesen('# P8 Zweiter Plan | aktiv\n1 [ ] Erst das Eine\n')!], k())
    expect(frisch).toContain('P8 Zweiter Plan 0/1 · dran: P8.1 Erst das Eine (frei)')
    const text = planEinspielung([plan()], k({ sitzung: 'neu-1' }))
    expect(text).toContain('dran: P7.2 Stufe 1 prüfen (verwaist; Stand: 9 von 12 Tests grün)')
    expect(text).toContain('P7.2 verwaist, letzter Stand: 9 von 12 Tests grün; erst git status und log prüfen, dann `schritt begonnen: P7.2`.')
  })

  test('höchstens drei Pläne, Zeilen höchstens 160 Zeichen, Rest und fremde Schritte nur als Zahl', () => {
    const viele = Array.from({ length: 5 }, (_, i) => planLesen(`# P${i + 1} ${'Langer Titel '.repeat(6)} | aktiv\n1 [ ] ${'sehr lange Beschreibung '.repeat(8)}\n`)!)
    const text = planEinspielung(viele, k())
    const zeilen = text.split('\n')
    expect(zeilen.filter(z => /^P\d /.test(z))).toHaveLength(3)
    expect(zeilen.every((z, i) => i === 0 || z.length <= 160)).toBe(true)
    expect(text).toContain('2 weitere Pläne')
    const fremd = planEinspielung([plan()], k({ sitzung: 'neu-1', lebende: new Set(['a7f06a2d']) }))
    expect(fremd).toContain('1 Schritt bei anderen Sitzungen')
    expect(fremd).not.toContain('Stufe 1 prüfen')
  })

  test('ruhende und abgeschlossene Pläne fehlen; ohne aktiven Plan ist die Einspielung leer', () => {
    expect(planEinspielung([{ ...plan(), zustand: 'ruht' }, { ...plan(), nr: 9, zustand: 'erledigt' }], k())).toBe('')
    expect(planEinspielung([], k())).toBe('')
  })

  test('Sitzung ohne Menschen: nur Pläne mit eigenem oder verwaistem Schritt', () => {
    expect(planEinspielung(zweiPlaene(), k({ sitzung: 'bg-1' }), true)).toBe('')
    expect(planEinspielung(zweiPlaene(), k(), true)).toContain('P7 Lernender Kern')
    expect(planEinspielung(zweiPlaene(), k(), true)).not.toContain('P8')
  })

  test('Größe: zwei Pläne bleiben bei rund 150 Tokens (3,5 Zeichen je Token), der Dauerhinweis ist kurz', () => {
    const text = planEinspielung(zweiPlaene(), k())
    expect(Math.ceil(text.length / 3.5)).toBeLessThan(170)
    expect(PLAN_HINWEIS.split('\n')).toHaveLength(1)
    expect(PLAN_HINWEIS.length).toBeLessThan(260)
    expect(PLAN_HINWEIS).toContain('Skill offene-punkte:plan')
  })
})

describe('Abhaken über Commits und Abgleich', () => {
  const LOG = '\x1eabc1234\x1fStufe 1 gebaut\n\nPlan: P7.2 erledigt\n\x1edef5678\x1fNoch ein Teil von P7.3\n\x1e0123456\x1fPlan: P7.2, P7.3 erledigt\n'

  test('Commit-Zeile „Plan: P7.2 erledigt“ schließt, bloße Nennung nicht', () => {
    const t = planCommitTreffer(LOG)
    expect(t.find(x => x.kuerzel === 'abc1234')).toMatchObject({ plan: 7, schritt: 2, erledigt: true })
    expect(t.find(x => x.kuerzel === 'def5678')).toMatchObject({ plan: 7, schritt: 3, erledigt: false })
    expect(t.filter(x => x.kuerzel === '0123456').map(x => [x.schritt, x.erledigt])).toEqual([[2, true], [3, true]])
  })

  test('commitAnwenden: erledigt mit Kürzel als Beleg; Nennung trägt nur das Kürzel in den Stand ein', () => {
    const a = commitAnwenden(plan(), planCommitTreffer('\x1eabc1234\x1fPlan: P7.2 erledigt\n'), k())
    expect(a.plan.schritte[1]).toMatchObject({ zustand: 'erledigt', beleg: 'abc1234' })
    expect(a.meldungen).toEqual(['P7.2 erledigt (Commit abc1234)'])
    const b = commitAnwenden(plan(), planCommitTreffer('\x1edef5678\x1fArbeit an P7.2 und P7.3\n'), k())
    expect(b.plan.schritte[1]!.zustand).toBe('inArbeit')
    expect(b.plan.schritte[1]!.stand).toBe('Commit def5678 nennt den Schritt; 9 von 12 Tests grün')
    expect(b.plan.schritte[2]!.stand).toBe('Commit def5678 nennt den Schritt')
    // zweimal dasselbe Kürzel: nichts mehr zu tun
    expect(commitAnwenden(b.plan, planCommitTreffer('\x1edef5678\x1fArbeit an P7.2 und P7.3\n'), k()).plan).toEqual(b.plan)
    // Treffer eines anderen Plans bleiben draußen
    expect(commitAnwenden(plan(), planCommitTreffer('\x1eabc1234\x1fPlan: P9.1 erledigt\n'), k()).plan).toEqual(plan())
  })

  test('Abgleich: Kandidaten nach 6 Stunden, Haiku-Antwort lesen, Vermerk statt Schließen', () => {
    const lang = T + 7 * 3600_000
    const kand = planAbgleichKandidaten([{ plan: plan(), geaendert: T }], k({ jetzt: lang, sitzung: 'neu-1' }))
    // P7.3 wartet auf P7.2 und ist noch nicht frei: kein Kandidat
    expect(kand.map(c => `P${c.plan}.${c.schritt}`)).toEqual(['P7.2'])
    expect(planAbgleichKandidaten([{ plan: plan(), geaendert: T }], k({ jetzt: T + 3600_000 }))).toEqual([])
    expect(planAbgleichKandidaten([{ plan: plan(), geaendert: T }], k({ jetzt: lang, sitzung: 'neu-1' }), new Map([['P7.2', lang - 1000]])).map(c => c.schritt)).toEqual([])
    const erg = liesPlanAbgleich('Hier: {"ergebnisse":[],"schritte":[{"schritt":"P7.2","kuerzel":"ABC1234","grund":"x"},{"schritt":"P7.3","kuerzel":"kein-hash"},{"schritt":"zwei"}]}')
    expect(erg).toEqual([{ plan: 7, schritt: 2, kuerzel: 'abc1234' }])
    expect(liesPlanAbgleich('kein JSON')).toEqual([])
    const v = abgleichVermerken(plan(), 2, 'abc1234')!
    expect(v.schritte[1]).toMatchObject({ zustand: 'inArbeit', stand: 'laut Abgleich erledigt (abc1234) · 9 von 12 Tests grün' })
    expect(abgleichVermerken(v, 2, 'abc1234')).toBeNull()
    // Schritte mit Abgleichvermerk kommen nicht noch einmal
    expect(planAbgleichKandidaten([{ plan: v, geaendert: T }], k({ jetzt: lang, sitzung: 'neu-1' })).map(c => c.schritt)).toEqual([])
  })
})

describe('Kosten: Pläne getrennt ausgewiesen', () => {
  test('kostenAuswerten zeigt den Plananteil am Kontext', () => {
    const zeile = (teile: Record<string, number>, eingabe: number) => JSON.stringify({ zeit: '2026-12-08T10:00:00.000Z', sitzung: 's', art: 'kontext', modell: 'haupt', geschaetzt: true, eingabe, cache: 0, ausgabe: 0, teile })
    const text = [zeile({ liste: 100, plaene: 90 }, 190), zeile({ liste: 100 }, 100), zeile({ plaene: 110 }, 110)].join('\n')
    const aus = kostenAuswerten(text, Date.parse('2026-12-09T10:00:00Z'))
    expect(aus).toContain('davon Pläne: 2 Nachrichten, 200 Tokens, Ø 100 je Nachricht')
  })
})
