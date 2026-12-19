// Reine Funktionen fuer die Claude-App: Mitteilungen, Schlussfrage, App-Ereignisse
import type { Punkt } from '../../types'
import { fragbar, fremd } from './punkte'
import type { Sicht } from './punkte'

/** So lange bleibt ein blockierter Punkt still: wer noch da ist, sieht ihn ueber der Eingabe. */
export const MELDEN_NACH_MS = 60_000
/** Ein zurueckgelegter Punkt ruht bis Mitternacht; gemeldet wird er erst am Morgen. */
export const MORGEN_MS = 8 * 3_600_000
/** Weiter voraus nimmt die Engine keine Mitteilung an. */
export const HOECHSTENS_MS = 7 * 24 * 3_600_000

export type Mitteilung = {
  text: string
  optionen: { title: string; key: string; delayMs?: number; at?: number; untilBack?: boolean }
}

const schluessel = (p: Punkt): string => `punkt-${p.id}`
const name = (p: Punkt): string => `${p.nr !== undefined ? `#${p.nr} ` : ''}${p.titel}`
const wartet = (p: Punkt): boolean => p.status === 'offen' && p.ausstehend === undefined

/** Wann ein zurueckgelegter Punkt gemeldet wird; undefined: gar nicht (naechste Sitzung, vorbei, zu weit weg). */
export function meldeTermin(p: Punkt, jetzt: number): number | undefined {
  const bis = p.ruht?.bis
  if (bis === undefined || !wartet(p)) return undefined
  const at = bis + MORGEN_MS
  return at > jetzt && at - jetzt <= HOECHSTENS_MS ? at : undefined
}

const termin = (p: Punkt, at: number): Mitteilung => ({
  text: p.frage, optionen: { title: `Wieder dran: ${name(p)}`, key: schluessel(p), at },
})

/** Was nach einer Aenderung zu melden und was zurueckzunehmen ist; Punkte anderer Sitzungen melden sich dort. */
export function mitteilungenAus(vorher: readonly Punkt[], nachher: readonly Punkt[], s: Sicht): { senden: Mitteilung[]; zuruecknehmen: string[] } {
  const alt = new Map(vorher.map(p => [p.id, p]))
  const neu = new Map(nachher.map(p => [p.id, p]))
  const blockiert = (p: Punkt | undefined): boolean => p !== undefined && p.stufe === 'blockiert' && fragbar([p], s).length > 0 && wartet(p)
  const senden: Mitteilung[] = []
  const zuruecknehmen: string[] = []
  for (const p of nachher) {
    if (fremd(p, s.sitzung)) continue
    const a = alt.get(p.id)
    const at = meldeTermin(p, s.jetzt)
    if (at !== undefined) {
      if (a?.ruht?.bis !== p.ruht?.bis) senden.push(termin(p, at))
    } else if (blockiert(p) && !blockiert(a)) {
      senden.push({ text: p.frage, optionen: { title: `Claude wartet: ${name(p)}`, key: schluessel(p), delayMs: MELDEN_NACH_MS, untilBack: true } })
    }
  }
  for (const a of vorher) {
    if (fremd(a, s.sitzung) || !(blockiert(a) || (wartet(a) && a.ruht?.bis !== undefined))) continue
    const p = neu.get(a.id)
    if (p === undefined || !(blockiert(p) || (wartet(p) && p.ruht?.bis !== undefined))) zuruecknehmen.push(schluessel(a))
  }
  return { senden, zuruecknehmen }
}

/**
 * Endet die Antwort mit einer Frage in der letzten Zeile, zeichnet die App dafuer selbst Knoepfe: ohne diese Zeile
 * pruefen, ob noch etwas nachzufassen ist. Sonst unveraendert.
 */
export function ohneSchlussfrage(antwort: string): string {
  const t = antwort.trimEnd()
  const ab = t.lastIndexOf('\n') + 1
  return /\?[*_)\s]*$/.test(t.slice(ab)) ? t.slice(0, ab).trimEnd() : antwort
}

/** Ereignisse, die die App selbst als Nachricht schickt (CI, Nebensitzungen): keine Eingabe des Nutzers. */
export const istAppEreignis = (text: string): boolean => /^\s*<(ci-monitor-event|side-sessions-event|task-notification|system-reminder)\b/.test(text)

/** Zusatz zum Block-Hinweis in der App: die Schlussfrage hat dort schon Knoepfe. */
export const HINWEIS_APP = `In dieser App bekommt eine Frage, die allein in der letzten Zeile deiner Antwort steht, schon Antwort-Knöpfe. Frag dasselbe nie doppelt: Für diese eine Schlussfrage schreibst du keinen offen-Block. Den Block nimmst du für alles Weitere, vor allem für Aufgaben des Nutzers und für Entscheidungen, die auch später oder in der nächsten Sitzung noch offen sein müssen; steht ein Block da, entfällt die Schlussfrage.`
