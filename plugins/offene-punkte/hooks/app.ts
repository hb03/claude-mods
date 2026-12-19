// Claude-App (Desktop): erkennen, dass ein Mensch davorsitzt, und Mitteilungen des Systems.
// Importiert nur Zustand und reine Funktionen - dateien.ts ruft von hier, ein Kreis waere sonst da.
import type { EngineInterface } from 'claude-code'
import type { Punkt } from '../types'
import { mitteilungenAus } from './logik'
import { z } from './zustand'

/**
 * Die App startet Sitzungen ueber das SDK: session.start meldet isInteractive false, obwohl jemand davorsitzt.
 * Erkannt wird sie am Einstiegspunkt oder daran, dass eine Oberflaeche ausser dem Terminal zeichnet.
 */
export async function appErkennen($: EngineInterface): Promise<boolean> {
  const einstieg = await $.env.get('CLAUDE_CODE_ENTRYPOINT').catch(() => undefined)
  if (einstieg === 'claude-desktop') return true
  const flaechen = await Promise.resolve().then(() => $.session.surfaces()).catch(() => [])
  return Array.isArray(flaechen) && flaechen.some(f => f !== 'terminal')
}

/**
 * Nach einer Aenderung der Liste: Mitteilungen fuer neue blockierte Punkte und fuer zurueckgelegte zum Termin,
 * und zuruecknehmen, was sich erledigt hat. Nur in der App - ein Terminal kennt keine Verzoegerung und meldete sofort.
 */
export async function mitteilen($: EngineInterface, vorher: readonly Punkt[], nachher: readonly Punkt[], jetzt: number) {
  if (!z.app || !z.mitteilungen) return
  const { senden, zuruecknehmen } = mitteilungenAus(vorher, nachher, { sitzung: z.sitzung, jetzt })
  for (const key of zuruecknehmen) await $.ui.cancelNotify(key).catch(() => undefined)
  for (const m of senden) {
    await $.ui.notify(m.text, m.optionen)
      .catch(fehler => $.ui.log(`offene-punkte: Mitteilung (${String(fehler)})`, { to: 'debug' }))
  }
}
