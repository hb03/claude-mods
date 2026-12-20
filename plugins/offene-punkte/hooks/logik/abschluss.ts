// /offen abschluss: die Bitte an Claude, ihre Schlussmarke und das Urteil, ob die Sitzung beendet werden kann
import type { Abschluss, Punkt } from '../../types'

/** Womit die Bitte beginnt - „Automatische Klärung“, damit der Turn als Maschinen-Turn gilt (istMaschinenEingabe). */
const ANFANG = 'Automatische Klärung zum Sitzungsende'

export const istAbschlussBitte = (text: string): boolean => text.includes(ANFANG)

export type AbschlussStand = {
  punkte: readonly Punkt[]
  /** Je aktivem oder ruhendem Plan eine Zeile (planAnzeigeZeile). */
  plaene: readonly string[]
  /** Schritte, die diese Sitzung in Arbeit hat („P7.2 Stufe 1 prüfen“). */
  schritte: readonly string[]
  agenten: readonly string[]
}

const oder = (l: readonly string[], leer: string): string => (l.length > 0 ? l.join('; ') : leer)

/**
 * Was /offen abschluss an Claude schickt. Hintergrundbefehle sieht nur Claude selbst, der Mod kennt nur die
 * Agenten - deshalb endet die Antwort mit einer Marke, ohne die nichts als gesichert gilt.
 */
export function abschlussBitte(s: AbschlussStand): string {
  return `${ANFANG}: Der Nutzer will diese Sitzung beenden. Bring alles in einen Stand, aus dem die nächste Sitzung ohne diesen Verlauf weiterarbeiten kann. Fang keine neue Arbeit an.

Bekannter Stand:
- Offene Punkte: ${oder(s.punkte.map(p => `#${p.nr ?? '?'} ${p.titel}`), 'keine')}
- Pläne: ${oder(s.plaene, 'keine')}
- Schritte dieser Sitzung in Arbeit: ${oder(s.schritte, 'keine')}
- Laufende Agenten: ${oder(s.agenten, 'keine')}

1. Hintergrund: Prüfe alle Agenten, Hintergrundbefehle, Wächter und Zeitgeber, die diese Sitzung gestartet hat. Ist einer gleich fertig, übernimm das Ergebnis. Beende, was nicht mehr gebraucht wird oder hängt. Beende nichts, was du nicht selbst gestartet hast, und nichts, dessen Abbruch Arbeit verliert oder etwas halb fertig zurücklässt - das nennst du in der Schlusszeile.
2. Pläne: Gleiche jeden Plan, an dem diese Sitzung gearbeitet hat, mit dem tatsächlichen Stand ab (Dateien, Commits, Tests). Hake Fertiges mit Beleg ab („schritt erledigt: P7.2 – Commit abc1234“ oder „– geprüft: …“), trag bei Angefangenem den Stand ein („schritt stand: P7.2 – …“), streich Hinfälliges („schritt entfällt: P7.4 – Grund“) und pass offene Schritte mit einem \`\`\`plan-Block an oder ergänze sie. Bleibt Arbeit in mehreren Schritten übrig, die in keinem Plan steht, leg dafür einen neuen Plan an. Auch die Aufgabenliste dieser Sitzung abgleichen.
3. Punkte: Schließ, was erledigt oder hinfällig ist („erledigt: #N – Grund“, „überholt: #N – Grund“). Was der Nutzer noch tun oder entscheiden muss und nirgends steht, kommt als Punkt in einen \`\`\`offen-Block.
4. Dateien: Prüfe mit git status und git log, was nicht committet oder nicht gepusht ist. Committe und pushe nur, was der Nutzer in dieser Sitzung oder in seinen Anweisungen schon freigegeben hat; sonst leg einen Punkt dafür an. Verwirf nichts.

Antworte kurz: was abgehakt, geändert, beendet wurde und was offen bleibt. Keine Frage am Ende. Die letzte Zeile ist genau eine von beiden:
sitzung bereit
sitzung offen: <was noch läuft oder verloren ginge>
„offen“ nur, wenn beim Beenden jetzt etwas verloren ginge oder abbräche; offene Punkte und Pläne gehen von selbst in die nächste Sitzung.`
}

/** Die Schlusszeile („sitzung bereit“, „sitzung offen: Grund“); die letzte gilt, null ohne Marke. */
export function abschlussMarke(antwort: string): { bereit: boolean; grund: string } | null {
  const m = [...antwort.matchAll(/^[ \t*_`>-]*sitzung (bereit|offen)\b[ \t*_`.]*(?:[:–—-][ \t]*([^\n]*))?$/gim)].at(-1)
  if (m === undefined) return null
  return { bereit: (m[1] ?? '').toLowerCase() === 'bereit', grund: (m[2] ?? '').trim().replace(/[*_`]+$/, '').slice(0, 300) }
}

export type AbschlussBefund = {
  marke: { bereit: boolean; grund: string } | null
  agenten: readonly string[]
  schritte: readonly string[]
  /** Nicht committete Dateien und Commits, die auf keinem Server liegen; null: nicht prüfbar oder kein git. */
  dateien: number | null
  commits: number | null
  /** Gewählte Antworten, die noch nicht bei Claude sind. */
  ungesendet: number
  offen: number
}

const zahl = (n: number, eins: string, viele: string): string => `${n} ${n === 1 ? eins : viele}`

/** Was dagegen spricht, jetzt zu beenden. Leer: nichts ginge verloren. */
export function abschlussHindernisse(b: AbschlussBefund): string[] {
  return [
    ...(b.marke === null ? ['Claude hat den Stand nicht bestätigt'] : b.marke.bereit ? [] : [b.marke.grund !== '' ? b.marke.grund : 'Claude meldet noch Offenes']),
    ...(b.agenten.length > 0 ? [`${zahl(b.agenten.length, 'Agent läuft', 'Agenten laufen')} noch: ${b.agenten.join(', ')}`] : []),
    ...(b.ungesendet > 0 ? [`${zahl(b.ungesendet, 'Antwort ist', 'Antworten sind')} noch nicht bei Claude (/offen senden)`] : []),
  ]
}

/** Das Ergebnis für den Nutzer. `uebergabe`: gespeichert oder warum nicht; null: wegen Hindernissen nicht versucht. */
export function abschlussUrteil(b: AbschlussBefund, uebergabe: { ok: boolean; text: string } | null): Abschluss {
  const hindernisse = [
    ...abschlussHindernisse(b),
    ...(uebergabe !== null && !uebergabe.ok ? [uebergabe.text] : []),
  ]
  const nurHier = [
    ...(b.dateien !== null && b.dateien > 0 ? [`${zahl(b.dateien, 'Datei', 'Dateien')} nicht committet`] : []),
    ...(b.commits !== null && b.commits > 0 ? [`${zahl(b.commits, 'Commit', 'Commits')} nicht gepusht`] : []),
  ]
  const weiter = [
    ...(b.offen > 0 ? [zahl(b.offen, 'offener Punkt', 'offene Punkte')] : []),
    ...(b.schritte.length > 0 ? [`angefangen: ${b.schritte.join(', ')}`] : []),
  ]
  const rest = [
    ...(nurHier.length > 0 ? [`Nur auf diesem Rechner: ${nurHier.join(', ')}.`] : []),
    ...(weiter.length > 0 ? [`Geht in die nächste Sitzung mit: ${weiter.join(' · ')}.`] : []),
  ]
  if (hindernisse.length > 0) {
    return { stand: 'offen', titel: 'Sitzung noch nicht beenden', zeilen: [...hindernisse.map(h => `${h.replace(/\.$/, '')}.`), ...rest, 'Danach noch einmal /abschluss.'] }
  }
  const uebergeben = 'Die Übergabe ist gespeichert, die nächste Sitzung bekommt sie mit der ersten Nachricht.'
  return nurHier.length > 0
    ? { stand: 'hinweis', titel: 'Sitzung kann beendet werden, aber nicht alles ist in git gesichert', zeilen: [...rest, uebergeben] }
    : { stand: 'gesichert', titel: 'Alles gesichert – die Sitzung kann beendet werden', zeilen: [...rest, uebergeben] }
}
