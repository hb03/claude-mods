// Archiv-Index: archiv/index-JJJJ.md, je Eintrag eine Zeile (Plan, Punkt) - der Index wird nie eingespielt
import type { Punkt } from '../../types'
import { zweistellig } from './ablage'
import type { Plan } from './plan'
import { planKurz } from './plan'

const tag = (ms: number): string => {
  const d = new Date(ms)
  return `${zweistellig(d.getDate())}.${zweistellig(d.getMonth() + 1)}.`
}

/** Ein Feld einer Indexzeile: einzeilig, ohne das Trennzeichen „ · “. */
const feld = (text: string, max: number): string => planKurz(text.replace(/ · /g, ' / '), max)

export const indexKopf = (jahr: number | string): string =>
  `# Archiv-Index ${jahr}\n\nEine Zeile je Plan oder Punkt, neueste unten; wird von offene-punkte geschrieben und nie in den Kontext eingespielt. Suchen mit Grep (P7, #874, ein Wort), dann nur den einen Abschnitt der genannten Datei lesen.\n`

/** Der Schlüssel einer Indexzeile: „P7“ oder „#874“. */
export const indexSchluessel = (zeile: string): string => /^(P\d+|#\d+|G\d+) · /.exec(zeile)?.[1] ?? ''

/** „P7 · Lernender Kern · 08.12.–15.12. · erledigt · 4 Schritte · 5af7980 · plaene/P7-lernender-kern.md“ */
export function planIndexZeile(plan: Plan, ende: number, dateiName: string): string {
  const von = plan.angelegt !== undefined ? tag(plan.angelegt) : ''
  const bis = tag(ende)
  const zeitraum = von === '' || von === bis ? bis : `${von}–${bis}`
  const belege = plan.schritte.filter(s => s.zustand === 'erledigt' && /^[0-9a-f]{7,40}$/.test(s.beleg ?? '')).map(s => s.beleg ?? '')
  const n = plan.schritte.length
  return `P${plan.nr} · ${feld(plan.titel, 60)} · ${zeitraum} · ${plan.zustand === 'abgebrochen' ? 'abgebrochen' : 'erledigt'} · ${n} ${n === 1 ? 'Schritt' : 'Schritte'} · ${belege.at(-1) ?? '–'} · plaene/${dateiName}`
}

/** Wie der Verlauf einen geschlossenen Punkt nennt (verlaufsEintrag): verworfen, automatisch, erledigt (Aufgabe) oder entschieden. */
export function punktWort(p: Punkt): string {
  if (p.status === 'verworfen') return 'verworfen'
  if (p.auto !== undefined || /^gesammelt /.test(p.ergebnis ?? '')) return /überholt/.test(p.ergebnis ?? '') ? 'überholt' : 'automatisch'
  return p.art === 'aufgabe' ? 'erledigt' : 'entschieden'
}

/**
 * „#874 · Spielstand je Level · 08.12. · entschieden: a · antworten-2026-12-08.md“. Der Verlaufsname bleibt der Tagesname: Nach
 * 30 Tagen steht der Tag in antworten-JJJJ-MM.md unter „## JJJJ-MM-TT“ (der Index wird dafür nicht umgeschrieben).
 */
export const punktIndexZeile = (p: Punkt, ms: number, verlaufName: string): string =>
  `#${p.nr} · ${feld(p.titel, 70)} · ${tag(ms)} · ${punktWort(p)}: ${feld(p.ergebnis ?? '', 80)} · ${verlaufName}`

/** Fügt Zeilen an, deren Schlüssel noch nicht im Index steht; null: nichts Neues. */
export function indexErgaenzen(text: string, jahr: number | string, zeilen: readonly string[]): string | null {
  const vorhanden = new Set(text.split(/\r?\n/).map(indexSchluessel).filter(k => k !== ''))
  const neu: string[] = []
  for (const z of zeilen) {
    const k = indexSchluessel(z)
    if (k === '' || vorhanden.has(k)) continue
    vorhanden.add(k)
    neu.push(z)
  }
  if (neu.length === 0) return null
  const basis = text.trim() === '' ? indexKopf(jahr) : text.replace(/\s+$/, '\n')
  return `${basis}${neu.join('\n')}\n`
}

/**
 * Der Bestand: Indexzeilen aus einem Tagesverlauf (antworten-JJJJ-MM-TT.md) oder einer Monatsdatei (antworten-JJJJ-MM.md,
 * Tage als „## JJJJ-MM-TT“). Nur Punkte mit Nummer; ohne Haiku.
 */
export function indexAusVerlauf(dateiName: string, text: string): { jahr: string; zeile: string }[] {
  const aus: { jahr: string; zeile: string }[] = []
  let datum = /^antworten-(\d{4}-\d{2}-\d{2})\.md$/.exec(dateiName)?.[1] ?? ''
  const monat = /^antworten-\d{4}-\d{2}\.md$/.test(dateiName)
  if (datum === '' && !monat) return aus
  const bloecke = text.split(/^(?=##+ )/m)
  for (const b of bloecke) {
    const tagKopf = /^## (\d{4}-\d{2}-\d{2})\s*$/m.exec(b.split('\n')[0] ?? '')
    if (monat && tagKopf !== null) {
      datum = tagKopf[1] ?? ''
      continue
    }
    const k = /^#{2,3} \d{2}:\d{2} · #(\d+) (.+) – (entschieden|erledigt|verworfen|überholt|automatisch geschlossen)\s*$/m.exec(b.split('\n')[0] ?? '')
    if (k === null || datum === '') continue
    const ergebnis = /^\*\*Ergebnis:\*\* (.+)$/m.exec(b)?.[1] ?? ''
    const wort = k[3] === 'automatisch geschlossen' ? 'automatisch' : k[3]
    const [jahr, mm, tt] = datum.split('-')
    aus.push({ jahr: jahr ?? '', zeile: `#${k[1]} · ${feld(k[2] ?? '', 70)} · ${tt}.${mm}. · ${wort}: ${feld(ergebnis, 80)} · ${dateiName}` })
  }
  return aus
}
