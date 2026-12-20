// Teil 2 der Planschritte, reine Funktionen: /offen plan ..., Korrektur von Hand, Anzeige, Archiv-Index
import { describe, expect, test } from 'claude-code/testing'

import {
  indexAusVerlauf, indexErgaenzen, istMaschinenEingabe, kommando, naechsterSchritt, planAnzeigeZeile, planDetailText, planIndexZeile, planKurzFassung, planLesen,
  planListeText, plaeneAbarbeitenBitte, planStatusText, planWeiterBitte, planZustandHand, punktIndexZeile, schrittHand,
} from '../hooks/logik'
import type { Plan, PlanKontext } from '../hooks/logik'
import type { Punkt } from '../types'

const T = new Date(2026, 11, 8, 10, 12).getTime()

const DATEI = `# P7 Lernender Kern | aktiv
ziel: Der Kern lernt aus Fehlern
angelegt: ${new Date(2026, 11, 8, 9, 0).getTime()}
1 [x] Stufe 1 bauen | 5af7980 | 08.12.
2 [>] Stufe 1 prüfen | b2b2b2b2 seit 08.12.2026 10:12 | stand: 9 von 12 Tests grün
3 [ ] Ausrollen mumu1 | nach 2
4 [!] Vorspielen einbauen | wartet #899
`

const k = (extra: Partial<PlanKontext> = {}): PlanKontext => ({ sitzung: 'a7f06a2d', lebende: new Set(), jetzt: T, ...extra })
const plan = (): Plan => planLesen(DATEI)!

describe('/offen plan: Befehlsparser', () => {
  test('Liste, Schritte, weiter, Zustand, Schritt von Hand', () => {
    expect(kommando('plan')).toEqual({ art: 'plan-liste' })
    expect(kommando('plan 7')).toEqual({ art: 'plan-zeigen', plan: 7 })
    expect(kommando('Plan P7')).toEqual({ art: 'plan-zeigen', plan: 7 })
    expect(kommando('plan 7 weiter')).toEqual({ art: 'plan-weiter', plan: 7 })
    expect(kommando('plan 7 ruht')).toEqual({ art: 'plan-zustand', plan: 7, tun: 'ruht', text: '' })
    expect(kommando('plan 7 aktiv')).toEqual({ art: 'plan-zustand', plan: 7, tun: 'aktiv', text: '' })
    expect(kommando('plan 7 abbrechen Ziel entfallen')).toEqual({ art: 'plan-zustand', plan: 7, tun: 'abbrechen', text: 'Ziel entfallen' })
    expect(kommando('plan 7 schritt 3 erledigt')).toEqual({ art: 'plan-schritt', plan: 7, schritt: 3, tun: 'erledigt', text: '' })
    expect(kommando('plan 7 schritt 3 offen')).toMatchObject({ tun: 'offen' })
    expect(kommando('plan 7 schritt P7.3 entfällt gibt es nicht mehr')).toEqual({ art: 'plan-schritt', plan: 7, schritt: 3, tun: 'entfaellt', text: 'gibt es nicht mehr' })
    expect(kommando('plan 7 schritt 3 entfaellt')).toMatchObject({ tun: 'entfaellt' })
  })

  test('Unsinn gibt die Verwendung; ein Punkt namens „plan“ ohne Leerzeichen bleibt unberührt', () => {
    expect(kommando('plan 7 tanzen')).toMatchObject({ art: 'fehler' })
    expect(kommando('plan xyz')).toMatchObject({ art: 'fehler' })
    expect(kommando('plane')).not.toMatchObject({ art: 'plan-liste' })
    expect(kommando('archiv index')).toEqual({ art: 'archiv-index' })
  })
})

describe('Korrektur von Hand', () => {
  test('erledigt ohne Beleg-Pflicht: Beleg „von Hand“, auch an einem fremden Schritt in Arbeit', () => {
    const r = schrittHand(plan(), 2, 'erledigt', '', k({ lebende: new Set(['b2b2b2b2']) }))
    expect(r.ok).toBe(true)
    expect(r.plan.schritte[1]).toMatchObject({ zustand: 'erledigt', beleg: 'von Hand', am: '08.12.' })
    expect(r.plan.schritte[1]!.sitzung).toBeUndefined()
    expect(r.antwort).toBe('P7.2 erledigt (von Hand).')
  })

  test('erledigt mit Text, entfällt mit Grund, offen holt den Schritt zurück und löscht Beleg und Bearbeiter', () => {
    expect(schrittHand(plan(), 3, 'erledigt', 'selbst gemacht', k()).plan.schritte[2]!.beleg).toBe('von Hand: selbst gemacht')
    expect(schrittHand(plan(), 3, 'entfaellt', 'braucht es nicht', k()).plan.schritte[2]).toMatchObject({ zustand: 'entfaellt', grund: 'braucht es nicht' })
    const offen = schrittHand(plan(), 1, 'offen', '', k()).plan.schritte[0]!
    expect(offen).toMatchObject({ zustand: 'offen' })
    expect(offen.beleg).toBeUndefined()
    expect(schrittHand(plan(), 2, 'offen', '', k()).plan.schritte[1]).toMatchObject({ zustand: 'offen' })
    // wartet #N wird mit gelöscht: von Hand geöffnet heißt frei
    expect(schrittHand(plan(), 4, 'offen', '', k()).plan.schritte[3]!.wartet).toBeUndefined()
  })

  test('verwaister Schritt lässt sich setzen; der letzte offene Schritt schließt den Plan, ein Wiederöffnen macht ihn wieder aktiv', () => {
    const verwaist = schrittHand(plan(), 2, 'erledigt', '', k({ jetzt: T + 3600_000 }))
    expect(verwaist.ok).toBe(true)
    let p = plan()
    for (const n of [2, 3, 4]) p = schrittHand(p, n, 'erledigt', '', k()).plan
    expect(p.zustand).toBe('erledigt')
    const zu = schrittHand(plan(), 2, 'erledigt', '', k())
    expect(zu.abgeschlossen).toBe(false)
    const letzter = schrittHand({ ...p, schritte: p.schritte.map(s => (s.nr === 4 ? { ...s, zustand: 'offen' as const, beleg: undefined } : s)), zustand: 'aktiv' }, 4, 'erledigt', '', k())
    expect(letzter).toMatchObject({ ok: true, abgeschlossen: true })
    expect(letzter.antwort).toContain('damit ist P7 abgeschlossen')
    const wieder = schrittHand(p, 1, 'offen', '', k())
    expect(wieder.plan.zustand).toBe('aktiv')
  })

  test('unbekannter Schritt: Ablehnung mit Bereich', () => {
    const r = schrittHand(plan(), 9, 'erledigt', '', k())
    expect(r.ok).toBe(false)
    expect(r.antwort).toBe('P7.9 gibt es nicht (P7 hat die Schritte 1–4).')
  })

  test('Zustand von Hand: ruht, aktiv, abbrechen mit Grund; unpassende Wechsel werden abgelehnt', () => {
    const ruht = planZustandHand(plan(), 'ruht', '')
    expect(ruht).toMatchObject({ ok: true, antwort: 'P7 ruht.' })
    expect(ruht.plan.zustand).toBe('ruht')
    expect(planZustandHand(ruht.plan, 'ruht', '').ok).toBe(false)
    const wieder = planZustandHand(ruht.plan, 'aktiv', '')
    expect(wieder.plan.zustand).toBe('aktiv')
    expect(planZustandHand(plan(), 'aktiv', '').ok).toBe(false)
    const weg = planZustandHand(plan(), 'abbrechen', 'Ziel entfallen')
    expect(weg.plan).toMatchObject({ zustand: 'abgebrochen', grund: 'Ziel entfallen' })
    expect(planZustandHand(weg.plan, 'abbrechen', '').ok).toBe(false)
  })
})

describe('Anzeige', () => {
  test('Zeile je Plan: Fortschritt, Zustand, dran mit Bearbeiter', () => {
    expect(planAnzeigeZeile(plan(), k({ lebende: new Set(['b2b2b2b2']) }))).toBe('P7 Lernender Kern 1/4 · aktiv · dran: P7.2 Stufe 1 prüfen (Sitzung b2b2)')
    const eigen = planLesen(DATEI.replace('b2b2b2b2', 'a7f06a2d'))!
    expect(planAnzeigeZeile(eigen, k())).toContain('dran: P7.2 Stufe 1 prüfen (du)')
    // der Schritt in Arbeit gehört einer toten Sitzung: verwaist vor dem nächsten freien
    expect(planAnzeigeZeile(plan(), k({ jetzt: T + 3600_000 }))).toContain('dran: P7.2 Stufe 1 prüfen (verwaist)')
    expect(planAnzeigeZeile(planLesen(DATEI.replace('2 [>]', '2 [x]').replace(/ \| b2b2b2b2 seit .*$/m, ' | 5af7981 | 08.12.'))!, k())).toContain('dran: P7.3 Ausrollen mumu1 (frei)')
  })

  test('Statuszeile: höchstens zwei aktive Pläne, ruhende und fertige zählen nicht, ohne aktiven Plan leer', () => {
    const p7 = plan()
    const p8: Plan = { ...p7, nr: 8, titel: 'Zwei' }
    const p9: Plan = { ...p7, nr: 9, titel: 'Drei' }
    expect(planStatusText([p7])).toBe('P7 1/4')
    expect(planStatusText([p7, p8])).toBe('P7 1/4 · P8 1/4')
    expect(planStatusText([p7, p8, p9])).toBe('P7 1/4 · P8 1/4 +1')
    expect(planStatusText([{ ...p7, zustand: 'ruht' }, { ...p8, zustand: 'erledigt' }])).toBe('')
    expect(planStatusText([])).toBe('')
  })

  test('Liste und Details: Beleg, Bearbeiter, wartend, Stand', () => {
    expect(planListeText([], k())).toContain('Keine Pläne')
    const liste = planListeText([plan()], k())
    expect(liste).toContain('Pläne (1):')
    expect(liste).toContain('/offen plan <Nr> schritt <n> erledigt|offen|entfällt')
    const d = planDetailText(plan(), k({ lebende: new Set(['b2b2b2b2']) }))
    expect(d).toContain('✓ P7.1 Stufe 1 bauen (5af7980, 08.12.)')
    expect(d).toContain('▶ P7.2 Stufe 1 prüfen (Sitzung b2b2 seit 10:12) – Stand: 9 von 12 Tests grün')
    expect(d).toContain('○ P7.3 Ausrollen mumu1 (nach 2)')
    expect(d).toContain('⏸ P7.4 Vorspielen einbauen (wartet auf #899)')
  })

  test('Kurzfassung für offen.json: nr, titel, zustand, fertig, gesamt, dran', () => {
    expect(planKurzFassung(plan(), k({ lebende: new Set(['b2b2b2b2']) }))).toEqual({ nr: 7, titel: 'Lernender Kern', zustand: 'aktiv', fertig: 1, gesamt: 4, dran: 'P7.2 Stufe 1 prüfen' })
  })

  test('weiter: die Bitte nennt den nächsten freien Schritt und ist eine Klärungs-Bitte (nur Marken zählen)', () => {
    const t = planWeiterBitte(plan(), k())
    expect(naechsterSchritt(plan(), T)).toBeUndefined()
    expect(t).toContain('Automatische Klärung der Planschritte')
    expect(t).toContain('P7')
    const frei = planLesen(DATEI.replace('2 [>] Stufe 1 prüfen | b2b2b2b2 seit 08.12.2026 10:12 | stand: 9 von 12 Tests grün', '2 [x] Stufe 1 prüfen | 5af7981 | 08.12.'))!
    expect(planWeiterBitte(frei, k())).toContain('schritt begonnen: P7.3')
    // Der eigene begonnene Schritt geht vor und wird nicht neu begonnen.
    const eigen = planWeiterBitte(plan(), k({ sitzung: 'b2b2b2b2' }))
    expect(eigen).toContain('Setze den Schritt P7.2')
    expect(eigen).toContain('9 von 12 Tests grün')
    expect(eigen).not.toContain('schritt begonnen')
  })
})

describe('Alle Pläne abarbeiten', () => {
  test('die Bitte nennt jeden Plan mit seinen offenen Schritten, nicht die erledigten, und ist eine Maschinen-Eingabe', () => {
    const t = plaeneAbarbeitenBitte([plan(), { ...plan(), nr: 8, titel: 'Zwei', zustand: 'ruht' }], k(), '/o')
    expect(istMaschinenEingabe(t)).toBe(true)
    expect(t).toContain('P7 Lernender Kern 1/4 · aktiv')
    expect(t).toContain('P8 Zwei 1/4 · ruht')
    expect(t).toContain('P7.3 Ausrollen mumu1')
    expect(t).not.toContain('P7.1 Stufe 1 bauen')
    expect(t).toContain('/o/plaene/')
  })
})

describe('Archiv-Index', () => {
  test('Planzeile: Nummer, Titel, Zeitraum, Zustand, Schritte, letzter Commit, Datei', () => {
    const fertig = planLesen(DATEI.replace('2 [>] Stufe 1 prüfen | b2b2b2b2 seit 08.12.2026 10:12 | stand: 9 von 12 Tests grün', '2 [x] Stufe 1 prüfen | a7f06a2 | 15.12.'))!
    expect(planIndexZeile({ ...fertig, zustand: 'erledigt' }, new Date(2026, 11, 15).getTime(), 'P7-lernender-kern.md'))
      .toBe('P7 · Lernender Kern · 08.12.–15.12. · erledigt · 4 Schritte · a7f06a2 · plaene/P7-lernender-kern.md')
    // am selben Tag nur ein Datum; abgebrochen ohne Commit-Beleg
    const z = planIndexZeile({ ...plan(), zustand: 'abgebrochen', schritte: [{ nr: 1, zustand: 'entfaellt', text: 'x', nach: [], grund: 'weg' }] }, T, 'P7-x.md')
    expect(z).toBe('P7 · Lernender Kern · 08.12. · abgebrochen · 1 Schritt · – · plaene/P7-x.md')
  })

  test('Punktzeile: Ergebnis auf 80 Zeichen, Verlaufsdatei, Wort wie im Verlauf; „ · “ im Text kollidiert nicht mit dem Trenner', () => {
    const p = { id: 'x', nr: 874, titel: 'Spielstand · je Level', art: 'entscheidung', status: 'erledigt', ergebnis: 'a) ' + 'x'.repeat(100), frage: '', info: '', optionen: [], anleitung: '' } as unknown as Punkt
    const z = punktIndexZeile(p, T, 'antworten-2026-12-08.md')
    expect(z.startsWith('#874 · Spielstand / je Level · 08.12. · entschieden: a) x')).toBe(true)
    expect(z.endsWith(' · antworten-2026-12-08.md')).toBe(true)
    expect(z.split(' · ')).toHaveLength(5)
    expect(punktIndexZeile({ ...p, status: 'verworfen', ergebnis: 'doppelt' }, T, 'a.md')).toContain(' · verworfen: doppelt · ')
  })

  test('Ergänzen: Kopf beim ersten Mal, vorhandene Schlüssel übersprungen, nichts Neues ist null', () => {
    const a = indexErgaenzen('', 2026, ['P7 · A · 08.12. · erledigt · 1 Schritt · – · plaene/P7-a.md', '#5 · B · 08.12. · entschieden: x · antworten-2026-12-08.md'])!
    expect(a).toContain('# Archiv-Index 2026')
    expect(a.trimEnd().split('\n').at(-1)).toContain('#5 · B')
    expect(indexErgaenzen(a, 2026, ['#5 · B anders · 09.12. · erledigt: y · antworten-2026-12-09.md'])).toBeNull()
    const b = indexErgaenzen(a, 2026, ['#6 · C · 09.12. · erledigt: y · antworten-2026-12-09.md'])!
    expect(b.startsWith(a.trimEnd())).toBe(true)
    expect(b.trimEnd().split('\n').at(-1)).toContain('#6 · C')
  })

  test('Bestand: Tagesdatei und Monatsdatei ergeben Zeilen; fremde Dateien und Einträge ohne Nummer bleiben draußen', () => {
    const tag = `# Antworten auf offene Punkte – 2026-12-08\n\nText\n\n## 09:12 · #12 Spielstand je Level – entschieden\n\n**Frage:** ?\n\n**Ergebnis:** a) ja\n\n## 10:00 · Ohne Nummer – erledigt\n\n**Ergebnis:** x\n\n## 11:00 · #13 Auto – automatisch geschlossen\n\n**Frage:** ?\n\n**Ergebnis:** gesammelt erledigt\n`
    const z = indexAusVerlauf('antworten-2026-12-08.md', tag)
    expect(z.map(x => x.zeile)).toEqual([
      '#12 · Spielstand je Level · 08.12. · entschieden: a) ja · antworten-2026-12-08.md',
      '#13 · Auto · 08.12. · automatisch: gesammelt erledigt · antworten-2026-12-08.md',
    ])
    expect(z[0]!.jahr).toBe('2026')
    const monat = `# Antworten – 2026-11\n\n## 2026-11-03\n\n### 09:12 · #3 Alt – verworfen\n\n**Ergebnis:** doppelt\n\n## 2026-11-04\n\n### 08:00 · #4 Neu – erledigt\n\n**Ergebnis:** gemacht\n`
    expect(indexAusVerlauf('antworten-2026-11.md', monat).map(x => x.zeile)).toEqual([
      '#3 · Alt · 03.11. · verworfen: doppelt · antworten-2026-11.md',
      '#4 · Neu · 04.11. · erledigt: gemacht · antworten-2026-11.md',
    ])
    expect(indexAusVerlauf('offen.md', tag)).toEqual([])
  })
})
