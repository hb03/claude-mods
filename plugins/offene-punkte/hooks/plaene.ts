// Planschritte im Betrieb: plaene/ lesen und schreiben (unter der Sperre), Eingang aus Claudes Antwort,
// Einspielung, Verwaist-Prüfung, Abhaken über Commits, Punkte und Haiku
import { atom, read } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { Punkt } from '../types'
import {
  PLAN_LOG_FORMAT, abgleichVermerken, blockAnwenden, commitAnwenden, datum, hatAktivenPlan, hoechstePlanImIndex, markeAnwenden, markenCommits,
  nummerieren, offene, planBloeckeLesen, planCommitTreffer, planDateiName, planEinspielung, planLesen, planMarkenLesen, planNrAusName,
  planRuhePunkt, planText, planVerlaufEintrag, punktFrei, ruheFaellig, sitzungUebertragen, verlaufKopf, verwaistErkennen, wartendeAufGeschlossene,
  planAbgleichKandidaten,
} from './logik'
import type { Plan, PlanAbgleichErgebnis, PlanAbgleichKandidat, PlanKontext } from './logik'
import { z } from './zustand'
import { ablageOrt, aendere, lebende, lebenszeichen, mitSperre, nachladen, nummernAb, nutzung, schreiben } from './dateien'

// Die Zustandsreferenzen stehen in jeder Datei, die sie liest oder schreibt: der Lader der Engine
// nimmt an read/update nur Referenzen aus derselben Datei (kein Import).
const punkteA = atom({ plugin: 'offene-punkte', key: 'punkte' } as const, [])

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
  } finally {
    z.planLaeuft = false
  }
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
