// Planschritte im Betrieb: plaene/ lesen und schreiben (unter der Sperre), Eingang aus Claudes Antwort,
// Einspielung, Verwaist-Prüfung, Abhaken über Commits, Punkte und Haiku
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { Punkt } from '../types'
import {
  PLAN_LOG_FORMAT, abgleichVermerken, blockAnwenden, commitAnwenden, datum, hatAktivenPlan, hoechstePlanImIndex, markeAnwenden, markenCommits,
  nummerieren, offene, planBloeckeLesen, planCommitTreffer, planDateiName, planEinspielung, planLesen, planMarkenLesen, planNrAusName,
  planRuhePunkt, planText, planVerlaufEintrag, punktFrei, ruheFaellig, sitzungUebertragen, verlaufKopf, verwaistErkennen, wartendeAufGeschlossene,
  planAbgleichKandidaten, befehlEntfernen, indexAusVerlauf, planAnzeigeZeile, planDetailText, planIndexZeile, planListeText, plaeneAbarbeitenBitte, planWeiterBitte, planWeiterMoeglich,
  planZustandHand, schrittHand, planKurzFassung, planSchrittZeilen, planStatusText,
} from './logik'
import type { Kommando, Plan, PlanAbgleichErgebnis, PlanAbgleichKandidat, PlanKontext, PlanKurzFassung, SchrittZeile } from './logik'
import { z } from './zustand'
import { ablageOrt, aendere, indexOhneSperre, lebende, lebenszeichen, mitSperre, nachladen, nummernAb, nutzung, schreiben, speichern, zeigeStatus } from './dateien'
import { windowsHost } from './app'

// Die Zustandsreferenzen stehen in jeder Datei, die sie liest oder schreibt: der Lader der Engine
// nimmt an read/update nur Referenzen aus derselben Datei (kein Import).
const punkteA = atom({ plugin: 'offene-punkte', key: 'punkte' } as const, [])
const planStandA = atom({ plugin: 'offene-punkte', key: 'planStand' } as const, 0)

type Datei = { name: string; pfad: string; plan: Plan; geaendert: number }

/** Die eigene Sitzung - nie leer (ohne ID, z. B. im Test, gilt „ohne-id“). */
export const eigeneSitzung = (): string => (z.sitzung !== '' ? z.sitzung : 'ohne-id')

/** Alle Pläne im Ordner plaene/ (frisch gelesen - die Datei ist der Stand). */
export async function plaeneLesen($: EngineInterface): Promise<Datei[]> {
  const o = await ablageOrt($)
  if (o === null) return []
  const ordner = `${o.ordner}/plaene`
  const liste = await $.fs.list(ordner).catch(() => [])
  const aus: Datei[] = []
  for (const e of liste.filter(x => x.kind === 'file' && /^P\d+-.*\.md$/.test(x.name))) {
    const text = await $.fs.read(`${ordner}/${e.name}`).then(t => String(t)).catch(() => '')
    const plan = text === '' ? null : planLesen(text)
    if (plan !== null && plan.nr === planNrAusName(e.name)) aus.push({ name: e.name, pfad: `${ordner}/${e.name}`, plan, geaendert: e.mtimeMs })
  }
  return aus.sort((a, b) => a.plan.nr - b.plan.nr)
}

async function planKontextBauen($: EngineInterface): Promise<PlanKontext> {
  const [fremde, jetzt, punkte] = await Promise.all([lebende($), $.clock.now(), read($, punkteA).catch((): Punkt[] => [])])
  return { sitzung: eigeneSitzung(), lebende: fremde, jetzt, offenePunkte: new Set(offene(punkte).flatMap(p => (p.nr !== undefined ? [p.nr] : []))) }
}

/** Die nächste freie Plan-Nummer: nie wiederverwendet, auch nicht die aus dem Archiv (archiv/plaene/, archiv/index-*.md). */
async function naechstePlanNr($: EngineInterface, dateien: readonly Datei[]): Promise<number> {
  const o = await ablageOrt($)
  let hoechste = Math.max(0, ...dateien.map(d => d.plan.nr))
  if (o === null) return hoechste + 1
  const archiv = await $.fs.list(`${o.ordner}/archiv/plaene`).catch(() => [])
  for (const e of archiv) hoechste = Math.max(hoechste, planNrAusName(e.name))
  const indizes = (await $.fs.list(`${o.ordner}/archiv`).catch(() => [])).filter(e => e.kind === 'file' && /^index-.*\.md$/.test(e.name))
  for (const e of indizes) {
    hoechste = Math.max(hoechste, hoechstePlanImIndex(await $.fs.read(`${o.ordner}/archiv/${e.name}`).then(t => String(t)).catch(() => '')))
  }
  return hoechste + 1
}

async function planSchreiben($: EngineInterface, d: Datei, plan: Plan) {
  await schreiben($, d.pfad, planText(plan))
  d.plan = plan
  // Das Pane und die Statuszeile zeichnen neu (der Stand steht in den Dateien, nicht im Atom).
  await update($, planStandA, n => n + 1).catch(() => undefined)
}

async function gitWurzel($: EngineInterface): Promise<string> {
  return (await $.session.root()).replace(/[\\/]+$/, '')
}

/** git cat-file: gibt es den Commit? undefined, wenn sich das nicht prüfen lässt (kein git, kein Repo). */
async function commitPruefen($: EngineInterface, kuerzel: string): Promise<boolean | undefined> {
  const r = await $.process.run(['git', '-C', await gitWurzel($), 'cat-file', '-e', `${kuerzel}^{commit}`]).catch(() => null)
  if (r === null) return undefined
  if (r.exitCode === 0) return true
  return /not a git repository/i.test(r.stderr ?? '') ? undefined : false
}

/** Ist ein Plan abgeschlossen worden: Toast und Eintrag im Tagesverlauf. */
async function abschlussMelden($: EngineInterface, plaene: readonly Plan[]) {
  if (plaene.length === 0) return
  const o = await ablageOrt($)
  const jetzt = await $.clock.now()
  $.ui.toast(plaene.map(p => `✓ P${p.nr} „${p.titel}“ abgeschlossen`).join(' · '), { timeoutMs: 8000 })
  if (o === null) return
  await mitSperre($, async () => {
    const vd = `${o.ordner}/antworten-${datum(jetzt)}.md`
    const alt = await $.fs.read(vd).then(t => String(t)).catch(() => verlaufKopf(jetzt))
    await $.fs.write(vd, `${alt}\n${plaene.map(p => planVerlaufEintrag(p, jetzt)).join('\n')}`)
      .catch(fehler => $.ui.log(`offene-punkte: Verlauf nicht geschrieben (${String(fehler)})`))
  })
}

/**
 * Ein ```plan-Block und Plan-Marken aus Claudes Antwort: jede Marke und jeder Block bekommt genau eine
 * Rückmeldungszeile (z.hinweiseFuerClaude) - angenommen mit dem nächsten Schritt oder abgelehnt mit Grund.
 */
export async function planEingang($: EngineInterface, antwort: string) {
  const bloecke = planBloeckeLesen(antwort)
  const marken = planMarkenLesen(antwort)
  if (bloecke.length + marken.length === 0) return
  for (const b of bloecke) void nutzung($, 'block', b.nr === undefined ? 'plan-neu' : 'plan-aenderung').catch(() => undefined)
  for (const m of marken) void nutzung($, 'marke', `plan-${m.art}`).catch(() => undefined)
  const commits = new Map<string, boolean>()
  for (const kuerzel of markenCommits(marken)) {
    const ok = await commitPruefen($, kuerzel)
    if (ok !== undefined) commits.set(kuerzel, ok)
  }
  await nachladen($).catch(() => undefined)
  const meldungen: string[] = []
  const abgeschlossen: Plan[] = []
  await mitSperre($, async () => {
    const k: PlanKontext = { ...(await planKontextBauen($)), commits }
    const dateien = await plaeneLesen($)
    const o = await ablageOrt($)
    for (const b of bloecke) {
      const nr = b.nr === undefined ? await naechstePlanNr($, dateien) : 0
      const r = blockAnwenden(b, dateien.map(d => d.plan), k, nr)
      meldungen.push(r.antwort)
      if (!r.ok || r.plan === null || o === null) continue
      const vorhanden = dateien.find(d => d.plan.nr === r.plan!.nr)
      if (vorhanden !== undefined) await planSchreiben($, vorhanden, r.plan)
      else {
        const name = planDateiName(r.plan.nr, r.plan.titel)
        const neu: Datei = { name, pfad: `${o.ordner}/plaene/${name}`, plan: r.plan, geaendert: k.jetzt }
        await planSchreiben($, neu, r.plan)
        dateien.push(neu)
      }
    }
    for (const m of marken) {
      const d = dateien.find(x => x.plan.nr === m.plan)
      if (d === undefined) {
        const bekannt = dateien.filter(x => x.plan.zustand === 'aktiv' || x.plan.zustand === 'ruht').map(x => `P${x.plan.nr}`)
        meldungen.push(`Plan: abgelehnt – P${m.plan} gibt es nicht${bekannt.length > 0 ? ` (vorhanden: ${bekannt.join(', ')})` : ''}.`)
        continue
      }
      const r = markeAnwenden(d.plan, m, k)
      meldungen.push(r.antwort)
      if (!r.ok) continue
      await planSchreiben($, d, r.plan)
      if (r.abgeschlossen === true) abgeschlossen.push(r.plan)
    }
    z.planAktiv = hatAktivenPlan(dateien.map(d => d.plan))
  })
  z.hinweiseFuerClaude.push(...meldungen)
  await abschlussMelden($, abgeschlossen)
  await planArchivieren($)
  await planAnzeigeNeu($)
}

/**
 * Die Plan-Zeilen für die nächste Nachricht - nur wenn sie sich gegenüber dem unterscheiden, was Claude zuletzt
 * bekam (nach Compaction und in einer neuen Unterhaltung erneut: z.planKennt ist dann leer).
 */
export async function planEinspielen($: EngineInterface): Promise<string> {
  const dateien = await plaeneLesen($)
  const k = await planKontextBauen($)
  const text = planEinspielung(dateien.map(d => d.plan), k, !z.interaktiv)
  z.planAktiv = text !== ''
  if (text === z.planKennt) return ''
  z.planKennt = text
  return text
}

/** Nach /clear: die Schritte der alten Sitzung gehören der neuen. */
export async function planSitzungWechsel($: EngineInterface, alt: string, neu: string) {
  if (alt === '' || alt === neu || (await plaeneLesen($)).length === 0) return
  await mitSperre($, async () => {
    for (const d of await plaeneLesen($)) {
      const p = sitzungUebertragen(d.plan, alt, neu)
      if (p !== null) await planSchreiben($, d, p)
    }
  })
}

/** Punkte wurden geschlossen: Schritte, die darauf warteten, sind frei, das Ergebnis steht im Stand. */
export async function planPunkteFrei($: EngineInterface, zu: readonly Punkt[]) {
  const mitNr = zu.filter(p => p.nr !== undefined)
  if (mitNr.length === 0 || (await plaeneLesen($)).length === 0) return
  await mitSperre($, async () => {
    for (const d of await plaeneLesen($)) {
      let p: Plan = d.plan
      for (const g of mitNr) p = punktFrei(p, g.nr!, g.ergebnis ?? '') ?? p
      if (p !== d.plan) await planSchreiben($, d, p)
    }
  })
}

/**
 * Prüfung beim Start, im Stundentakt und (nur Commits) am Turn-Ende: Schritte von Sitzungen ohne Lebenszeichen werden
 * verwaist, Schritte, die auf einen geschlossenen Punkt warten, frei, Commit-Zeilen („Plan: P7.2 erledigt“) abgehakt,
 * ein Plan ohne Änderung seit 14 Tagen wird dem Nutzer einmal als Punkt vorgelegt.
 */
export async function planPruefen($: EngineInterface, anlass: 'start' | 'takt' | 'turn') {
  if (z.planLaeuft) return
  z.planLaeuft = true
  try {
    if ((await plaeneLesen($)).length === 0) {
      z.planAktiv = false
      return
    }
    if (anlass !== 'turn') await nachladen($).catch(() => undefined)
    const jetzt = await $.clock.now()
    // Commits seit der letzten Prüfung (mit Überlapp - Anwenden ist wiederholbar).
    const seit = Math.floor(((z.planGitSeit > 0 ? z.planGitSeit : jetzt - 24 * 3600_000) - 60_000) / 1000)
    const log = await $.process.run(['git', '-C', await gitWurzel($), 'log', `--since=@${seit}`, '-E', '--grep=P[0-9]+\\.[0-9]+', '-n', '100', PLAN_LOG_FORMAT])
      .catch(() => null)
    const treffer = log !== null && log.exitCode === 0 ? planCommitTreffer(log.stdout) : []
    if (log !== null && log.exitCode === 0) z.planGitSeit = jetzt
    const meldungen: string[] = []
    const abgeschlossen: Plan[] = []
    const ruhe: Plan[] = []
    const verwaist: string[] = []
    await mitSperre($, async () => {
      const k = await planKontextBauen($)
      const punkte = await read($, punkteA).catch((): Punkt[] => [])
      const dateien = await plaeneLesen($)
      for (const d of dateien) {
        let p = d.plan
        if (anlass !== 'turn') {
          const v = verwaistErkennen(p, k)
          if (v !== null) {
            verwaist.push(...v.schritte.filter((s, i) => s.zustand === 'verwaist' && p.schritte[i]?.zustand === 'inArbeit').map(s => `P${p.nr}.${s.nr}`))
            p = v
          }
          for (const w of wartendeAufGeschlossene(p, punkte)) p = punktFrei(p, w.nr, w.ergebnis) ?? p
        }
        const c = commitAnwenden(p, treffer, k)
        p = c.plan
        meldungen.push(...c.meldungen.map(m => `Plan: ${m}.`))
        if (anlass !== 'turn' && ruheFaellig(p, d.geaendert, k.jetzt)) {
          p = { ...p, gemeldet: k.jetzt }
          ruhe.push(p)
        }
        if (p === d.plan) continue
        if (p.zustand === 'erledigt' && d.plan.zustand !== 'erledigt') abgeschlossen.push(p)
        await planSchreiben($, d, p)
      }
      z.planAktiv = hatAktivenPlan(dateien.map(d => d.plan))
    })
    if (meldungen.length > 0) z.hinweiseFuerClaude.push(...meldungen)
    if (verwaist.length > 0) $.ui.log(`offene-punkte: ${verwaist.join(', ')} verwaist (Sitzung ohne Lebenszeichen)`)
    await abschlussMelden($, abgeschlossen)
    if (ruhe.length > 0) await ruhePunkteAnlegen($, ruhe)
    await planArchivieren($)
    if (anlass === 'start' || meldungen.length + abgeschlossen.length + ruhe.length + verwaist.length > 0) await planAnzeigeNeu($)
  } finally {
    z.planLaeuft = false
  }
}

/**
 * Abgeschlossene und abgebrochene Pläne ins Archiv: Datei nach archiv/plaene/, eine Zeile in archiv/index-JJJJ.md.
 * Reihenfolge: Archiv schreiben, zurücklesen, Indexzeile, erst dann die Quelle löschen; alles unter der Sperre.
 * Wiederholbar: eine vorhandene Indexzeile (Schlüssel P<nr>) bleibt, die Archivdatei wird gleich neu geschrieben.
 */
export async function planArchivieren($: EngineInterface) {
  const o = await ablageOrt($)
  if (o === null) return
  const fertige = (await plaeneLesen($)).filter(d => d.plan.zustand === 'erledigt' || d.plan.zustand === 'abgebrochen')
  if (fertige.length === 0) return
  const windows = await windowsHost($)
  await mitSperre($, async () => {
    for (const d0 of await plaeneLesen($)) {
      if (d0.plan.zustand !== 'erledigt' && d0.plan.zustand !== 'abgebrochen') continue
      const text = await $.fs.read(d0.pfad).then(t => String(t)).catch(() => '')
      if (text === '') continue
      const ziel = `${o.ordner}/archiv/plaene/${d0.name}`
      await schreiben($, ziel, text).catch(() => undefined)
      if ((await $.fs.read(ziel).then(t => String(t)).catch(() => null)) !== text) {
        $.ui.log(`offene-punkte: ${d0.name} nicht archiviert (Zurücklesen weicht ab)`)
        continue
      }
      const ende = d0.geaendert > 0 ? d0.geaendert : await $.clock.now()
      const ok = await indexOhneSperre($, o.ordner, [{ jahr: new Date(ende).getFullYear(), zeile: planIndexZeile(d0.plan, ende, d0.name) }])
      if (!ok) continue
      await $.process.run(befehlEntfernen([d0.pfad], windows)).catch(fehler => $.ui.log(`offene-punkte: ${d0.pfad} nicht entfernt (${String(fehler)})`))
    }
  })
}

/** 14 Tage ohne Änderung: ein normaler Punkt an den Nutzer, einmal (der Plan trägt „gemeldet“). */
async function ruhePunkteAnlegen($: EngineInterface, plaene: readonly Plan[]) {
  const [jetzt, ab] = await Promise.all([$.clock.now(), nummernAb($)])
  const ids = new Set((await read($, punkteA)).map(p => p.id))
  let i = 0
  const neueId = (): string => {
    let id: string
    do id = `r${jetzt.toString(36)}${(i++).toString(36)}`
    while (ids.has(id))
    ids.add(id)
    return id
  }
  await aendere($, liste => nummerieren([...liste, ...plaene.map(p => planRuhePunkt(p, neueId(), jetzt, z.sitzung))], ab))
  $.ui.toast(plaene.length === 1 ? `P${plaene[0]!.nr} liegt seit 14 Tagen · neuer Punkt` : `${plaene.length} Pläne liegen seit 14 Tagen · neue Punkte`, { timeoutMs: 6000 })
}

/** Kandidaten für den Haiku-Abgleich: Schritte, die seit 6 Stunden offen, in Arbeit oder verwaist sind. */
export async function planAbgleichKandidatenLesen($: EngineInterface): Promise<PlanAbgleichKandidat[]> {
  const dateien = await plaeneLesen($)
  if (dateien.length === 0) return []
  return planAbgleichKandidaten(dateien.map(d => ({ plan: d.plan, geaendert: d.geaendert })), await planKontextBauen($), z.planGeprueft)
}

/**
 * Was Haiku als erledigt vermutet, steht danach als „laut Abgleich erledigt (abc1234)“ im Stand - nie als erledigt.
 * Nur mit einem Commit, den git kennt. Alle geprüften Schritte gelten für sechs Stunden als geprüft.
 */
export async function planAbgleichAnwenden($: EngineInterface, geprueft: readonly PlanAbgleichKandidat[], ergebnisse: readonly PlanAbgleichErgebnis[]) {
  const jetzt = await $.clock.now()
  for (const c of geprueft) z.planGeprueft.set(`P${c.plan}.${c.schritt}`, jetzt)
  const gueltig: PlanAbgleichErgebnis[] = []
  for (const e of ergebnisse) {
    if (geprueft.some(c => c.plan === e.plan && c.schritt === e.schritt) && (await commitPruefen($, e.kuerzel)) !== false) gueltig.push(e)
  }
  if (gueltig.length === 0) return 0
  let n = 0
  await mitSperre($, async () => {
    for (const d of await plaeneLesen($)) {
      let p: Plan = d.plan
      for (const e of gueltig.filter(x => x.plan === d.plan.nr)) p = abgleichVermerken(p, e.schritt, e.kuerzel) ?? p
      if (p !== d.plan) {
        await planSchreiben($, d, p)
        n++
      }
    }
  })
  return n
}

/** Sitzungen ohne Menschen (claude -p, --bg) schreiben ihr Lebenszeichen selbst: sonst gälten ihre Schritte nach 5 Minuten als verwaist. */
export function lebenPlanen($: EngineInterface) {
  z.lebenTakt?.cancel()
  z.lebenTakt = $.clock.after(60_000, () => {
    void lebenszeichen($).catch(() => undefined).finally(() => lebenPlanen($))
  })
}

/** Nach einer Planänderung: Statuszeile und offen.json (Feld plaene) frisch - außerhalb der Sperre, speichern sperrt selbst. */
async function planAnzeigeNeu($: EngineInterface) {
  await speichern($, false).catch(() => undefined)
  await zeigeStatus($).catch(() => undefined)
}

/** `/offen plan ...`: Liste, Schritte, Zustand, Korrektur von Hand - alles unter der Sperre, die Datei ist der Stand. */
export async function planBefehl($: EngineInterface, k: Kommando): Promise<string> {
  const o = await ablageOrt($)
  if (o === null) return 'Kein Ablageort für Pläne.'
  if (k.art === 'plan-liste') {
    const [dateien, kx] = [await plaeneLesen($), await planKontextBauen($)]
    return planListeText(dateien.map(d => d.plan), kx)
  }
  if (k.art === 'plan-alle') {
    const offen = (await plaeneLesen($)).map(d => d.plan).filter(p => p.zustand === 'aktiv' || p.zustand === 'ruht')
    if (offen.length === 0) return 'Es gibt keine offenen Pläne.'
    const text = plaeneAbarbeitenBitte(offen, await planKontextBauen($), o.ordner)
    z.eingabeArt = 'maschine'
    $.clock.after(0, () => {
      void $.prompt.submit({ text, asUser: true }).catch(fehler => $.ui.log(`offene-punkte: Plan-Bitte nicht gesendet (${String(fehler)})`))
    })
    return `${offen.length === 1 ? 'Ein Plan geht' : `${offen.length} Pläne gehen`} zum Prüfen und Abarbeiten an Claude.`
  }
  if (k.art !== 'plan-zeigen' && k.art !== 'plan-weiter' && k.art !== 'plan-zustand' && k.art !== 'plan-schritt') return 'Kein Plan-Befehl.'
  const nr = k.plan
  if (k.art === 'plan-zeigen' || k.art === 'plan-weiter') {
    const d = (await plaeneLesen($)).find(x => x.plan.nr === nr)
    if (d === undefined) return `P${nr} gibt es nicht.`
    const kx = await planKontextBauen($)
    if (k.art === 'plan-zeigen') return planDetailText(d.plan, kx)
    if (d.plan.zustand !== 'aktiv') return `P${nr} ist ${d.plan.zustand} – erst /offen plan ${nr} aktiv.`
    if (!planWeiterMoeglich(d.plan, kx)) return `P${nr} hat keinen freien Schritt (alle zu, in Arbeit bei anderen, wartend oder erst später dran).`
    // Wie /offen klären: ein Maschinen-Turn, in dem nur Marken zählen.
    z.eingabeArt = 'maschine'
    const text = planWeiterBitte(d.plan, kx)
    $.clock.after(0, () => {
      void $.prompt.submit({ text, asUser: true }).catch(fehler => $.ui.log(`offene-punkte: Plan-Bitte nicht gesendet (${String(fehler)})`))
    })
    return `Die Bitte, P${nr} weiterzuführen, geht an Claude.`
  }
  let antwort = ''
  const abgeschlossen: Plan[] = []
  await mitSperre($, async () => {
    const d = (await plaeneLesen($)).find(x => x.plan.nr === nr)
    if (d === undefined) {
      antwort = `P${nr} gibt es nicht.`
      return
    }
    const kx = await planKontextBauen($)
    if (k.art === 'plan-zustand') {
      const r = planZustandHand(d.plan, k.tun, k.text)
      antwort = r.antwort
      if (r.ok) await planSchreiben($, d, r.plan)
    } else {
      const r = schrittHand(d.plan, k.schritt, k.tun, k.text, kx)
      antwort = r.antwort
      if (r.ok) {
        await planSchreiben($, d, r.plan)
        if (r.abgeschlossen === true) abgeschlossen.push(r.plan)
      }
    }
    z.planAktiv = hatAktivenPlan((await plaeneLesen($)).map(x => x.plan))
  })
  await abschlussMelden($, abgeschlossen)
  await planArchivieren($)
  await planAnzeigeNeu($)
  return antwort
}

/** Der Knopf „Weiterarbeiten“ im Widget und im Pane: wie `/offen plan <Nr> weiter` in dieser Sitzung. */
export async function planWeiterKnopf($: EngineInterface, nr: number) {
  const jetzt = await $.clock.now()
  // Die Bitte macht den Turn zum Maschinen-Turn: in einen laufenden darf sie nicht hinein, und ein Doppelklick zählt einmal.
  if (z.turnLaeuft) return void $.ui.toast('Claude arbeitet noch – danach noch einmal drücken.')
  if (jetzt - z.planGedrueckt < 5000) return
  z.planGedrueckt = jetzt
  $.ui.toast(await planBefehl($, { art: 'plan-weiter', plan: nr }))
}

/** Die Kurzfassung der Pläne für offen.json (Feld `plaene`), die Statuszeile und die Schritte je Plan fürs Pane; nur aktive und ruhende. */
export async function plaeneKurz($: EngineInterface): Promise<{ kurz: PlanKurzFassung[]; status: string; zeilen: string[]; weiter: number[]; schritte: Record<number, SchrittZeile[]> }> {
  const [dateien, kx] = [await plaeneLesen($), await planKontextBauen($)]
  const laufend = dateien.map(d => d.plan).filter(p => p.zustand === 'aktiv' || p.zustand === 'ruht')
  return { kurz: laufend.map(p => planKurzFassung(p, kx)), status: planStatusText(laufend), zeilen: laufend.map(p => planAnzeigeZeile(p, kx)), weiter: laufend.filter(p => planWeiterMoeglich(p, kx)).map(p => p.nr), schritte: Object.fromEntries(laufend.map(p => [p.nr, planSchrittZeilen(p, kx)])) }
}

/** Der Bestand: Index aus den vorhandenen antworten-*.md (Tage und Monate) aufbauen - ohne Haiku, beliebig oft. */
export async function archivIndexAufbauen($: EngineInterface): Promise<string> {
  const o = await ablageOrt($)
  if (o === null) return 'Kein Ablageort.'
  const namen = (await $.fs.list(o.ordner).catch(() => [])).filter(e => e.kind === 'file' && /^antworten-\d{4}-\d{2}(-\d{2})?\.md$/.test(e.name)).map(e => e.name).sort()
  const zeilen: { jahr: string; zeile: string }[] = []
  for (const n of namen) zeilen.push(...indexAusVerlauf(n, await $.fs.read(`${o.ordner}/${n}`).then(t => String(t)).catch(() => '')))
  if (zeilen.length === 0) return 'Keine Verlaufsdateien mit nummerierten Punkten gefunden.'
  const ok = await mitSperre($, () => indexOhneSperre($, o.ordner, zeilen))
  return ok ? `Index aus ${namen.length} Verlaufsdateien: ${zeilen.length} Einträge geprüft, fehlende ergänzt (archiv/index-JJJJ.md).` : 'Index nicht vollständig geschrieben (siehe Log).'
}
