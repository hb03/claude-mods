// Planschritte mit Uhrzeit: „| ab 20.12. 18:00“ sperrt einen Schritt, bis die Zeit da ist
import { describe, expect, test } from 'claude-code/testing'

import {
  PLAN_KOPF_WARTET, abLesen, blockAnwenden, markeAnwenden, naechsterSchritt, planAnzeigeZeile, planBloeckeLesen, planDetailText, planEinspielung,
  planKurzFassung, planLesen, planMarkenLesen, planText, punktFrei, ruheFaellig, schrittHand,
} from '../hooks/logik'
import type { Plan, PlanKontext } from '../hooks/logik'

const T = new Date(2026, 11, 20, 13, 0).getTime()
const ABENDS = new Date(2026, 11, 20, 18, 0).getTime()
const TAG = 24 * 3600_000

const k = (extra: Partial<PlanKontext> = {}): PlanKontext => ({ sitzung: 'a7f06a2d', lebende: new Set(), jetzt: T, offenePunkte: new Set([5]), ...extra })
const block = (text: string) => planBloeckeLesen(`\`\`\`plan\n${text}\n\`\`\``)[0]!
const marke = (text: string) => planMarkenLesen(text)[0]!
const neu = (schritte: string, kx = k()) => blockAnwenden(block(`# Auswertung\n${schritte}`), [], kx, 8)
const wartend = (): Plan => neu('1. Auswerten | ab 20.12. 18:00').plan!

describe('Zeit hinter „ab“ lesen', () => {
  test('Datum mit und ohne Jahr, Uhrzeit, nur Tag, nur Uhrzeit, ISO', () => {
    for (const t of ['20.12. 18:00', '20.12.2026 18:00', '20.12., 18 Uhr', '20.12. um 18:00 Uhr', '18:00', '2026-12-20 18:00', '2026-12-20T18:00']) expect(abLesen(t, T)).toBe(ABENDS)
    expect(abLesen('21.12.', T)).toBe(new Date(2026, 11, 21).getTime())
  })

  test('ohne Jahr gilt der nächstliegende Tag: im Dezember liegt der 05.01. im nächsten Jahr', () => {
    expect(abLesen('05.01. 08:00', T)).toBe(new Date(2027, 0, 5, 8).getTime())
    expect(abLesen('19.12. 08:00', T)).toBe(new Date(2026, 11, 19, 8).getTime())
  })

  test('Unsinn und Tage, die es nicht gibt', () => {
    for (const t of ['', 'morgen', '31.02. 10:00', '20.12. 25:00', '20.12. 18:70', '18', '20.13.']) expect(abLesen(t, T)).toBeUndefined()
  })
})

describe('Schritt mit Uhrzeit', () => {
  test('vorher nicht frei, ab der Minute frei', () => {
    const p = wartend()
    expect(p.schritte[0]).toMatchObject({ zustand: 'offen', ab: ABENDS })
    expect(naechsterSchritt(p, T)).toBeUndefined()
    expect(naechsterSchritt(p, ABENDS - 1)).toBeUndefined()
    expect(naechsterSchritt(p, ABENDS)?.nr).toBe(1)
  })

  test('die Datei behält die Zeit über Schreiben und Lesen, auch zusammen mit nach, wartet und Stand', () => {
    const p = neu('1. a\n2. b | nach 1 | wartet #5 | ab 20.12. 18:00').plan!
    expect(planText(p)).toContain('2 [!] b | nach 1 | wartet #5 | ab 20.12.2026 18:00')
    expect(planLesen(planText(p))!.schritte).toEqual(p.schritte)
    const frei = punktFrei(p, 5, 'ja')!
    expect(planLesen(planText(frei))!.schritte[1]).toMatchObject({ zustand: 'offen', ab: ABENDS, nach: [1] })
  })

  test('Rückmeldung nennt die Zeit; unlesbare Zeit lehnt den Block ab, vergangene sperrt nicht', () => {
    expect(neu('1. Auswerten | ab 20.12. 18:00').antwort).toContain('kein Schritt frei (P8.1 erst ab 20.12.2026 18:00)')
    const falsch = neu('1. Auswerten | ab morgen')
    expect(falsch.ok).toBe(false)
    expect(falsch.antwort).toContain('Zeit „ab morgen“ nicht verstanden')
    expect(neu('1. Auswerten | ab').ok).toBe(false)
    const vorbei = neu('1. Auswerten | ab 20.12. 12:00')
    expect(vorbei.plan!.schritte[0]!.ab).toBeUndefined()
    expect(vorbei.antwort).toContain('schon vorbei')
  })

  test('begonnen wird vorher abgelehnt und danach angenommen; erledigt geht immer und löscht die Zeit', () => {
    const p = wartend()
    expect(markeAnwenden(p, marke('schritt begonnen: P8.1'), k()).antwort).toContain('P8.1 ist erst ab 20.12.2026 18:00 dran')
    expect(markeAnwenden(p, marke('schritt begonnen: P8.1'), k({ jetzt: ABENDS })).ok).toBe(true)
    const r = markeAnwenden(p, marke('schritt erledigt: P8.1 – geprüft: schon da'), k())
    expect(r.abgeschlossen).toBe(true)
    expect(r.plan.schritte[0]!.ab).toBeUndefined()
  })

  test('ein Vorgänger hält auch nach der Uhrzeit', () => {
    const p = neu('1. a\n2. b | nach 1 | ab 20.12. 18:00').plan!
    expect(naechsterSchritt(p, ABENDS)?.nr).toBe(1)
    const r = markeAnwenden(p, marke('schritt erledigt: P8.1 – geprüft: ok'), k())
    expect(r.antwort).toContain('P8.2 erst ab 20.12.2026 18:00')
  })

  test('Marke „blockiert … – ab“ verlegt einen begonnenen Schritt und gibt ihn ab', () => {
    const p = markeAnwenden(neu('1. a').plan!, marke('schritt begonnen: P8.1'), k()).plan
    const r = markeAnwenden(p, marke('schritt blockiert: P8.1 – ab 20.12. 18:00'), k())
    expect(r.ok).toBe(true)
    expect(r.plan.schritte[0]).toMatchObject({ zustand: 'offen', ab: ABENDS })
    expect(r.plan.schritte[0]!.sitzung).toBeUndefined()
    expect(markeAnwenden(p, marke('schritt blockiert: P8.1 – ab 20.12. 12:00'), k()).antwort).toContain('schon vorbei')
    expect(markeAnwenden(p, marke('schritt blockiert: P8.1 – ab irgendwann'), k()).antwort).toContain('Zeit nicht verstanden')
  })

  test('Änderungsblock setzt und entfernt die Zeit, auch an einem begonnenen Schritt; von Hand geöffnet heißt frei', () => {
    const p = markeAnwenden(neu('1. a').plan!, marke('schritt begonnen: P8.1'), k()).plan
    const spaeter = blockAnwenden(block('# P8\n1. a | ab 20.12. 18:00'), [p], k(), 0).plan!
    expect(spaeter.schritte[0]).toMatchObject({ zustand: 'offen', ab: ABENDS })
    expect(spaeter.schritte[0]!.sitzung).toBeUndefined()
    expect(blockAnwenden(block('# P8\n1. a'), [spaeter], k(), 0).plan!.schritte[0]!.ab).toBeUndefined()
    expect(naechsterSchritt(schrittHand(spaeter, 1, 'offen', '', k()).plan, T)?.nr).toBe(1)
  })
})

describe('Anzeige und Einspielung', () => {
  test('Liste, Schritte und Pane nennen die Uhrzeit, danach nicht mehr', () => {
    const p = wartend()
    expect(planAnzeigeZeile(p, k())).toContain('dran: P8.1 Auswerten (ab 20.12.2026 18:00)')
    expect(planDetailText(p, k())).toContain('○ P8.1 Auswerten (ab 20.12.2026 18:00)')
    expect(planKurzFassung(p, k()).dran).toBe('P8.1 Auswerten (ab 20.12.2026 18:00)')
    expect(planDetailText(p, k({ jetzt: ABENDS }))).not.toContain('18:00')
    expect(planKurzFassung(p, k({ jetzt: ABENDS })).dran).toBe('P8.1 Auswerten')
  })

  test('vorher keine Aufforderung, danach die übliche - der Text ändert sich, also kommt er neu', () => {
    const vorher = planEinspielung([wartend()], k())
    expect(vorher).toContain(PLAN_KOPF_WARTET)
    expect(vorher).toContain('nichts frei (P8.1 erst ab 20.12.2026 18:00)')
    expect(vorher).not.toContain('schritt begonnen')
    const nachher = planEinspielung([wartend()], k({ jetzt: ABENDS }))
    expect(nachher).toContain('`schritt begonnen: P8.1`')
    expect(nachher).toContain('dran: P8.1 Auswerten (frei)')
  })

  test('neben einem freien Schritt eines anderen Plans bleibt die Aufforderung', () => {
    const anderer = planLesen('# P9 Anderer | aktiv\n1 [ ] Los\n')!
    expect(planEinspielung([wartend(), anderer], k())).toContain('`schritt begonnen: P9.1`')
  })

  test('wer nur auf die Uhr wartet, ruht nicht; danach zählen 14 Tage ab der Uhrzeit', () => {
    const p = blockAnwenden(block('# Fern\n1. a | ab 20.01.2027'), [], k(), 8).plan!
    const ab = p.schritte[0]!.ab!
    expect(ruheFaellig(p, T, T + 20 * TAG)).toBe(false)
    expect(ruheFaellig(p, T, ab + 13 * TAG)).toBe(false)
    expect(ruheFaellig(p, T, ab + 15 * TAG)).toBe(true)
  })
})
