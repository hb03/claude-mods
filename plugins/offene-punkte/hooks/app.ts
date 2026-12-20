// Claude-App (Desktop): erkennen, dass ein Mensch davorsitzt, und Mitteilungen des Systems.
// Importiert nur Zustand und reine Funktionen - dateien.ts ruft von hier, ein Kreis waere sonst da.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { Punkt } from '../types'
import { befehlMeldung, fragbar, meldungAuftrag, mitteilungenAus } from './logik'
import type { MeldungAuftrag, Mitteilung } from './logik'
import { PANE, meldeUhren, z } from './zustand'

// Eigene Referenz je Datei, siehe dateien.ts.
const punkteA = atom({ plugin: 'offene-punkte', key: 'punkte' } as const, [])
const widgetGezeigtA = atom({ plugin: 'offene-punkte', key: 'widgetGezeigt' } as const, false)

export function windowsHost($: EngineInterface): Promise<boolean> {
  return (z.istWindows ??= $.env.get('OS').then(os => os === 'Windows_NT').catch(() => false))
}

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
 * Oeffnet die kleine Karte von selbst, sobald etwas offen ist: einmal je Sitzung, damit sie nach dem Schliessen zu
 * bleibt. Nur in der Desktop-App - Terminal, Handy und VS Code kennen die kleine Form nicht und zeigten das grosse Pane.
 */
export async function widgetZeigen($: EngineInterface) {
  if (!z.app || !z.widgetVonSelbst || z.vorab || await read($, widgetGezeigtA)) return
  const flaechen = await $.session.surfaces().catch(() => [])
  // Beim Start haengt die App oft noch nicht an; dann wartet die Karte auf sie.
  const desktop = flaechen.length > 0 ? flaechen.includes('desktop') : await $.env.get('CLAUDE_CODE_ENTRYPOINT').catch(() => undefined) === 'claude-desktop'
  if (!desktop || flaechen.includes('terminal')) return
  if (fragbar(await read($, punkteA), { sitzung: z.sitzung, jetzt: await $.clock.now() }).length === 0) return
  let erstes = false
  await update($, widgetGezeigtA, schon => {
    erstes = !schon
    return true
  })
  if (!erstes) return
  // Ein schon offenes Pane behaelt seine Groesse.
  const panes = await $.ui.panes().catch(() => [])
  if (!panes.some(p => p.id === PANE)) await $.ui.open({ id: PANE, title: 'Offene Punkte', placement: 'widget' })
}

/**
 * Nach einer Aenderung der Liste: Mitteilungen fuer neue blockierte Punkte und fuer zurueckgelegte zum Termin,
 * und zuruecknehmen, was sich erledigt hat. Nur in der App - ein Terminal kennt keine Verzoegerung und meldete sofort.
 */
export async function mitteilen($: EngineInterface, vorher: readonly Punkt[], nachher: readonly Punkt[], jetzt: number) {
  if (!z.app || !z.mitteilungen) return
  const { senden, zuruecknehmen } = mitteilungenAus(vorher, nachher, { sitzung: z.sitzung, jetzt })
  if (senden.length + zuruecknehmen.length === 0) return
  if (await windowsHost($)) return windowsMitteilen($, senden, zuruecknehmen)
  for (const key of zuruecknehmen) await $.ui.cancelNotify(key).catch(() => undefined)
  for (const m of senden) {
    await $.ui.notify(m.text, m.optionen)
      .catch(fehler => $.ui.log(`offene-punkte: Mitteilung (${String(fehler)})`, { to: 'debug' }))
  }
}

/**
 * Unter Windows meldet der Mod selbst: die App nimmt $.ui.notify zwar an, zeigt Mitteilungen von Plugins aber nur,
 * wenn Anthropic sie freigeschaltet hat (Stand 19.12.2026: nicht), und sagt das nicht zurueck. Beides zugleich
 * gaebe Doppelte, sobald sie es tut.
 * Verzoegertes haelt der Mod und prueft es dann noch einmal; einen festen Termin bekommt Windows, er kommt auch ohne
 * laufende Sitzung.
 */
function windowsMitteilen($: EngineInterface, senden: readonly Mitteilung[], zuruecknehmen: readonly string[]) {
  const weg: string[] = []
  for (const key of zuruecknehmen) {
    // Noch nicht gezeigt: die Uhr anhalten genuegt.
    if (meldeUhren.has(key)) uhrAnhalten(key)
    else weg.push(key)
  }
  const termine = senden.filter(m => m.optionen.delayMs === undefined)
  for (const { optionen: { key, delayMs } } of senden) {
    uhrAnhalten(key)
    if (delayMs === undefined) continue
    meldeUhren.set(key, $.clock.after(delayMs, () => {
      meldeUhren.delete(key)
      void faellig($, key).catch(fehler => $.ui.log(`offene-punkte: Mitteilung (${String(fehler)})`, { to: 'debug' }))
    }))
  }
  if (weg.length + termine.length > 0) windowsMelden($, meldungAuftrag(termine, weg))
}

/** Die Minute ist um: nur melden, was jetzt noch blockiert - auch wenn claude-web den Punkt inzwischen geschlossen hat. */
async function faellig($: EngineInterface, key: string) {
  const [punkte, jetzt] = await Promise.all([read($, punkteA), $.clock.now()])
  const noch = mitteilungenAus([], punkte, { sitzung: z.sitzung, jetzt }).senden
    .filter(m => m.optionen.key === key && m.optionen.delayMs !== undefined)
  if (noch.length > 0) windowsMelden($, meldungAuftrag(noch, []))
}

/** Nacheinander, damit ein Zuruecknehmen nie seine Meldung ueberholt; niemand wartet darauf (PowerShell braucht rund 1 s). */
function windowsMelden($: EngineInterface, auftrag: MeldungAuftrag) {
  const { argv, env } = befehlMeldung(auftrag)
  z.meldeKette = z.meldeKette.then(async () => {
    const r = await $.process.run(argv, { env, timeoutMs: 20_000 })
    if (r.exitCode !== 0) $.ui.log(`offene-punkte: Mitteilung (${String(r.stderr).slice(0, 300)})`, { to: 'debug' })
  }).catch(fehler => $.ui.log(`offene-punkte: Mitteilung (${String(fehler)})`, { to: 'debug' }))
}

function uhrAnhalten(key: string) {
  meldeUhren.get(key)?.cancel()
  meldeUhren.delete(key)
}

/** Der Nutzer tippt oder schreibt in dieser Sitzung: er ist da, eine wartende Meldung braucht es nicht mehr. */
export function nutzerIstDa() {
  for (const key of [...meldeUhren.keys()]) uhrAnhalten(key)
}
