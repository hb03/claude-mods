// /offen abschluss im Betrieb: Bitte an Claude, danach die eigene Prüfung und das Ergebnis über der Eingabe
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { Abschluss, Punkt } from '../types'
import { abschlussBitte, abschlussHindernisse, abschlussMarke, abschlussUrteil, ausstehende, fragbar, planKurz } from './logik'
import type { AbschlussBefund } from './logik'
import { z } from './zustand'
import { sicht } from './dateien'
import { eigeneSitzung, plaeneKurz, plaeneLesen } from './plaene'

// Eigene Referenzen je Datei, siehe dateien.ts.
const punkteA = atom({ plugin: 'offene-punkte', key: 'punkte' } as const, [])
const abschlussA = atom({ plugin: 'offene-punkte', key: 'abschluss' } as const, null)

async function laufendeAgenten($: EngineInterface): Promise<string[]> {
  const liste = await $.agent.list().catch(() => [])
  return liste.filter(a => a.status === 'running' || a.status === 'pending' || a.status === 'waiting').map(a => planKurz(a.description || a.type, 60))
}

async function eigeneSchritte($: EngineInterface): Promise<string[]> {
  const ich = eigeneSitzung()
  return (await plaeneLesen($)).flatMap(d => d.plan.schritte
    .filter(s => s.zustand === 'inArbeit' && s.sitzung === ich)
    .map(s => `P${d.plan.nr}.${s.nr} ${planKurz(s.text, 50)}`))
}

/** Zeilen eines git-Befehls im Projekt; null ohne git oder Repo. */
async function git($: EngineInterface, ...args: string[]): Promise<string[] | null> {
  const wurzel = (await $.session.root()).replace(/[\\/]+$/, '')
  const r = await $.process.run(['git', '-C', wurzel, ...args]).catch(() => null)
  return r === null || r.exitCode !== 0 ? null : r.stdout.split('\n').filter(x => x.trim() !== '')
}

/** /offen abschluss: Claude gleicht Pläne, Punkte und Hintergrund ab; das Urteil folgt nach der Antwort (abschlussPruefen). */
export async function abschlussStarten($: EngineInterface): Promise<string> {
  if (z.turnLaeuft) return 'Claude arbeitet noch – /abschluss, wenn die Antwort fertig ist.'
  // Kam die Bitte nie als Turn an, sperrt sie den nächsten Versuch nicht auf Dauer.
  const jetzt = await $.clock.now()
  if (z.abschluss && jetzt - z.abschlussSeit < 2 * 60_000) return 'Der Abschluss läuft schon.'
  const [punkte, s, plaene, schritte, agenten] = await Promise.all([
    read($, punkteA), sicht($), plaeneKurz($).then(p => p.zeilen).catch((): string[] => []), eigeneSchritte($).catch((): string[] => []), laufendeAgenten($),
  ])
  const text = abschlussBitte({ punkte: fragbar(punkte, s), plaene, schritte, agenten })
  z.abschluss = true
  z.abschlussSeit = jetzt
  // Wie /offen klären: ein Maschinen-Turn, in dem nur Marken und Blöcke zählen.
  z.eingabeArt = 'maschine'
  await update($, abschlussA, () => null)
  $.clock.after(0, () => {
    void $.prompt.submit({ text, asUser: true }).catch(fehler => {
      z.abschluss = false
      $.ui.toast('Abschluss nicht gestartet – bitte noch einmal /abschluss.', { timeoutMs: 8000 })
      $.ui.log(`offene-punkte: Abschluss nicht gesendet (${String(fehler)})`)
    })
  })
  return 'Claude gleicht Pläne und Punkte ab und räumt den Hintergrund auf. Danach steht über der Eingabe, ob du die Sitzung beenden kannst.'
}

/**
 * Nach Claudes Antwort, wenn Marken und Blöcke verarbeitet sind: Agenten, Schritte und git selbst nachsehen statt
 * Claude zu glauben, dann die Übergabe schreiben. `antwort` null: der Turn brach ab.
 */
export async function abschlussPruefen($: EngineInterface, antwort: string | null, uebergeben: () => Promise<{ ok: boolean; text: string }>) {
  try {
    const [agenten, schritte, status, remotes, commits] = await Promise.all([
      laufendeAgenten($), eigeneSchritte($).catch((): string[] => []),
      // Die eigene Ablage ändert sich mit jeder Antwort und zählt nicht als liegengebliebene Arbeit.
      git($, 'status', '--porcelain', '--', '.', ':(exclude)offene-punkte'), git($, 'remote'), git($, 'rev-list', '--count', 'HEAD', '--not', '--remotes'),
    ])
    const befund = async (): Promise<AbschlussBefund> => {
      const punkte = await read($, punkteA).catch((): Punkt[] => [])
      return {
        marke: antwort === null ? { bereit: false, grund: 'Der Abschluss wurde abgebrochen' } : abschlussMarke(antwort),
        agenten, schritte,
        dateien: status === null ? null : status.length,
        // Ohne Server gibt es nichts zu pushen.
        commits: remotes === null || remotes.length === 0 || commits === null ? null : Number(commits[0] ?? 0),
        ungesendet: ausstehende(punkte).length,
        offen: fragbar(punkte, await sicht($)).length,
      }
    }
    const frei = abschlussHindernisse(await befund()).length === 0
    const uebergabe = frei ? await uebergeben().catch(fehler => ({ ok: false, text: `Übergabe nicht geschrieben (${String(fehler)})` })) : null
    const urteil: Abschluss = abschlussUrteil(await befund(), uebergabe)
    // Hat der Nutzer inzwischen weitergeschrieben, gilt das Urteil nicht mehr.
    if (z.turnLaeuft) return
    await update($, abschlussA, () => urteil)
    $.ui.toast(`${urteil.stand === 'offen' ? '✗' : '✓'} ${urteil.titel}`, { timeoutMs: 10_000 })
  } finally {
    z.abschluss = false
  }
}
