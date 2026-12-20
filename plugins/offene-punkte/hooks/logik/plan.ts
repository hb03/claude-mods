// Planschritte: Plandatei (plaene/P<nr>-<kurzname>.md), ```plan-Block, Marken, Übergänge, Einspielung
import { uhrzeit, zweistellig } from './ablage'
import { zeitText } from './gedanken'
import type { Punkt } from '../../types'

/** Grenzen laut Plan: 20 Schritte, Schritt 120 Zeichen, Stand 200 Zeichen. */
export const PLAN_MAX_SCHRITTE = 20
export const PLAN_SCHRITT_MAX = 120
export const PLAN_STAND_MAX = 200
export const PLAN_TITEL_MAX = 60

/** So lange ohne Änderung, dann fragt der Mod den Nutzer, ob der Plan weiterläuft. */
export const PLAN_RUHE_MS = 14 * 24 * 3600_000

/** So lange offen, in Arbeit oder verwaist, dann kommt ein Schritt in den Haiku-Abgleich. */
export const PLAN_ABGLEICH_NACH_MS = 6 * 3600_000

/** Was die Einspielung höchstens zeigt. */
export const PLAN_ZEILEN_MAX = 3
export const PLAN_ZEILE_MAX = 160

export type SchrittZustand = 'offen' | 'inArbeit' | 'erledigt' | 'blockiert' | 'entfaellt' | 'verwaist'
export type PlanZustand = 'aktiv' | 'ruht' | 'erledigt' | 'abgebrochen'

export type Schritt = {
  nr: number
  zustand: SchrittZustand
  text: string
  /** Vorgänger: erst wenn sie erledigt oder entfallen sind, ist der Schritt frei. */
  nach: number[]
  /** Nummer des Punkts (#N), auf den der Schritt wartet (Zustand blockiert). */
  wartet?: number
  /** Frühester Beginn („ab 20.12. 18:00“); der Schritt bleibt offen, ist aber vorher nicht frei. */
  ab?: number
  /** Wer ihn bearbeitet (inArbeit) oder zuletzt bearbeitet hat (verwaist), und seit wann. */
  sitzung?: string
  seit?: number
  stand?: string
  /** Erledigt: Commit-Kürzel oder „geprüft: Text“, dazu der Tag (TT.MM.). */
  beleg?: string
  am?: string
  /** Entfallen: warum. */
  grund?: string
}

export type Plan = {
  nr: number
  titel: string
  zustand: PlanZustand
  ziel: string
  bezug: string
  details: string
  /** Abgebrochen: warum. */
  grund?: string
  /** Wann der Nutzer wegen 14 Tagen ohne Änderung gefragt wurde (einmal). */
  gemeldet?: number
  /** Wann der Plan angelegt wurde (für den Archiv-Index). */
  angelegt?: number
  schritte: Schritt[]
}

const ZEICHEN: Record<SchrittZustand, string> = { offen: ' ', inArbeit: '>', erledigt: 'x', blockiert: '!', entfaellt: '-', verwaist: '?' }
const VOM_ZEICHEN = new Map(Object.entries(ZEICHEN).map(([z, c]) => [c, z as SchrittZustand]))

const zu = (s: Schritt): boolean => s.zustand === 'erledigt' || s.zustand === 'entfaellt'

/** Einzeilig, ohne „|“ (das trennt die Angaben), höchstens max Zeichen. */
export function planKurz(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').replace(/\|/g, '/').trim()
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

export const sitzungKurz = (id: string): string => id.slice(0, 4)

/** Dateiname zu einem Plan: P7-lernender-kern.md */
export function planDateiName(nr: number, titel: string): string {
  const slug = titel.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '')
  return `P${nr}-${slug !== '' ? slug : 'plan'}.md`
}

/** Die Nummer aus einem Dateinamen (P7-….md) oder einer Archivzeile; 0, wenn keine. */
export const planNrAusName = (name: string): number => Number(/^P(\d+)-.*\.md$/.exec(name)?.[1] ?? 0)

/** Höchste Plan-Nummer in einer Indexdatei des Archivs („P7 · Lernender Kern · …“). */
export function hoechstePlanImIndex(text: string): number {
  let n = 0
  for (const m of text.matchAll(/^P(\d+) · /gm)) n = Math.max(n, Number(m[1]))
  return n
}

// ───────────────────────── Datei lesen und schreiben ─────────────────────────

const tagKurz = (ms: number): string => {
  const d = new Date(ms)
  return `${zweistellig(d.getDate())}.${zweistellig(d.getMonth() + 1)}.`
}

function zeitLesen(s: string, jahr: number): number | undefined {
  const m = /^(\d{2})\.(\d{2})\.(?:(\d{4}))?[ \t]+(\d{2}):(\d{2})$/.exec(s.trim())
  if (m === null) return undefined
  return new Date(m[3] !== undefined ? Number(m[3]) : jahr, Number(m[2]) - 1, Number(m[1]), Number(m[4]), Number(m[5])).getTime()
}

/** Die Angabe „ab <Zeit>“ in Block und Marke; die Zeit liest abLesen. */
const AB_ANGABE = /^ab(?:[ \t]+(.*))?$/i

/**
 * Die Zeit hinter „ab“: „20.12. 18:00“, „20.12.2026 18 Uhr“, „20.12.“ (0 Uhr), „18:00“ (heute) oder „2026-12-20 18:00“.
 * Ohne Jahr gilt das Jahr, in dem der Tag jetzt am nächsten liegt (im Dezember ist „05.01.“ das nächste Jahr). undefined: keine gültige Zeit.
 */
export function abLesen(text: string, jetzt: number): number | undefined {
  const heute = new Date(jetzt)
  const m = /^(?:(\d{1,2})\.(\d{1,2})\.(\d{4})?|(\d{4})-(\d{2})-(\d{2}))?(?:(?:^|[ \t,T]+)(?:um[ \t]+)?(\d{1,2})(?::(\d{2}))?(?:[ \t]*(Uhr))?)?$/i.exec(text.trim())
  if (m === null || text.trim() === '') return undefined
  const mitTag = m[1] !== undefined || m[4] !== undefined
  if (m[7] !== undefined && m[8] === undefined && m[9] === undefined) return undefined
  const tag = mitTag ? Number(m[1] ?? m[6]) : heute.getDate()
  const monat = mitTag ? Number(m[2] ?? m[5]) : heute.getMonth() + 1
  const stunde = Number(m[7] ?? 0)
  const minute = Number(m[8] ?? 0)
  if (stunde > 23 || minute > 59) return undefined
  const bauen = (j: number): number | undefined => {
    const d = new Date(j, monat - 1, tag, stunde, minute)
    return d.getMonth() === monat - 1 && d.getDate() === tag ? d.getTime() : undefined
  }
  const jahr = m[3] ?? m[4]
  if (jahr !== undefined) return bauen(Number(jahr))
  if (!mitTag) return bauen(heute.getFullYear())
  const moeglich = [-1, 0, 1].flatMap(n => bauen(heute.getFullYear() + n) ?? [])
  return moeglich.sort((a, b) => Math.abs(a - jetzt) - Math.abs(b - jetzt))[0]
}

/** Liest eine Plandatei; null, wenn keine Kopfzeile „# P7 Titel | aktiv“ da ist. jahr ergänzt Zeiten ohne Jahr. */
export function planLesen(text: string, jahr = new Date().getFullYear()): Plan | null {
  let plan: Plan | null = null
  for (const roh of text.split(/\r?\n/)) {
    const zeile = roh.replace(/\s+$/, '')
    if (plan === null) {
      const k = /^#[ \t]+P(\d+)[ \t]+([^|]*?)[ \t]*(?:\|[ \t]*(\S+))?[ \t]*$/.exec(zeile)
      if (k === null) continue
      const z = (k[3] ?? 'aktiv').toLowerCase()
      plan = {
        nr: Number(k[1]), titel: k[2] ?? '', ziel: '', bezug: '', details: '', schritte: [],
        zustand: z === 'ruht' || z === 'erledigt' || z === 'abgebrochen' ? z : 'aktiv',
      }
      continue
    }
    const feld = /^(ziel|bezug|details|grund|gemeldet|angelegt):[ \t]*(.*)$/i.exec(zeile)
    if (feld !== null) {
      const name = (feld[1] ?? '').toLowerCase()
      const wert = (feld[2] ?? '').trim()
      if (name === 'gemeldet' || name === 'angelegt') {
        if (/^\d+$/.test(wert)) plan[name] = Number(wert)
      } else if (name === 'ziel' || name === 'bezug' || name === 'details') plan[name as 'ziel' | 'bezug' | 'details'] = wert
      else plan.grund = wert
      continue
    }
    const sz = /^(\d+)[ \t]+\[(.)\][ \t]*(.*)$/.exec(zeile)
    if (sz === null) continue
    const zustand = VOM_ZEICHEN.get(sz[2] ?? '')
    if (zustand === undefined) continue
    const [text1, ...segmente] = (sz[3] ?? '').split(/[ \t]+\|[ \t]+/)
    const s: Schritt = { nr: Number(sz[1]), zustand, text: (text1 ?? '').trim(), nach: [] }
    for (const seg of segmente.map(x => x.trim())) {
      let m: RegExpExecArray | null
      let ab: number | undefined
      if ((m = /^nach[ \t]+([\d,\s]+)$/i.exec(seg)) !== null) s.nach = (m[1] ?? '').split(/[,\s]+/).filter(x => x !== '').map(Number)
      else if ((m = /^wartet[ \t]+#(\d+)$/i.exec(seg)) !== null) s.wartet = Number(m[1])
      else if ((m = /^ab[ \t]+(.+)$/i.exec(seg)) !== null && (ab = zeitLesen(m[1] ?? '', jahr)) !== undefined) s.ab = ab
      else if ((m = /^stand:[ \t]*(.*)$/i.exec(seg)) !== null) s.stand = m[1] ?? ''
      else if ((zustand === 'inArbeit' || zustand === 'verwaist') && (m = /^(\S+)[ \t]+seit[ \t]+(.+)$/.exec(seg)) !== null) {
        s.sitzung = m[1]
        const t = zeitLesen(m[2] ?? '', jahr)
        if (t !== undefined) s.seit = t
      } else if (zustand === 'erledigt') {
        if (/^\d{2}\.\d{2}\.(\d{4})?$/.test(seg)) s.am = seg
        else if (s.beleg === undefined) s.beleg = seg
      } else if (zustand === 'entfaellt' && s.grund === undefined) s.grund = seg
    }
    plan.schritte.push(s)
  }
  return plan
}

function schrittZeile(s: Schritt): string {
  const teile = [s.text]
  if (s.nach.length > 0) teile.push(`nach ${s.nach.join(',')}`)
  if (s.wartet !== undefined) teile.push(`wartet #${s.wartet}`)
  if (s.ab !== undefined) teile.push(`ab ${zeitText(s.ab)}`)
  if ((s.zustand === 'inArbeit' || s.zustand === 'verwaist') && s.sitzung !== undefined) {
    teile.push(`${s.sitzung} seit ${s.seit !== undefined ? zeitText(s.seit) : '?'}`)
  }
  if (s.zustand === 'erledigt') {
    if (s.beleg !== undefined) teile.push(s.beleg)
    if (s.am !== undefined) teile.push(s.am)
  } else {
    if (s.stand !== undefined && s.stand !== '') teile.push(`stand: ${s.stand}`)
    if (s.zustand === 'entfaellt' && s.grund !== undefined) teile.push(s.grund)
  }
  return `${s.nr} [${ZEICHEN[s.zustand]}] ${teile.join(' | ')}`
}

export function planText(p: Plan): string {
  const kopf = [`# P${p.nr} ${p.titel} | ${p.zustand}`]
  if (p.ziel !== '') kopf.push(`ziel: ${p.ziel}`)
  if (p.bezug !== '') kopf.push(`bezug: ${p.bezug}`)
  if (p.details !== '') kopf.push(`details: ${p.details}`)
  if (p.grund !== undefined && p.grund !== '') kopf.push(`grund: ${p.grund}`)
  if (p.angelegt !== undefined) kopf.push(`angelegt: ${p.angelegt}`)
  if (p.gemeldet !== undefined) kopf.push(`gemeldet: ${p.gemeldet}`)
  return `${[...kopf, ...p.schritte.map(schrittZeile)].join('\n')}\n`
}

// ───────────────────────── Eingang: Zäune, Blöcke, Marken ─────────────────────────

type Zaun = { info: string; zeilen: string[] }

/**
 * Trennt eine Antwort wie Markdown es tut: Zäune (``` oder ~~~, mit gleich langem Abschluss) und
 * freier Text. Was in einem Zaun steht, zählt nur, wenn es ein ```plan-Zaun ist; ein ```plan in einem
 * längeren Zaun oder in einer Zitatzeile ist Beispieltext.
 */
function zaeune(antwort: string): { zaeune: Zaun[]; frei: string[] } {
  const frei: string[] = []
  const aus: Zaun[] = []
  let offen: { zeichen: string; laenge: number; zaun: Zaun } | null = null
  for (const zeile of antwort.split(/\r?\n/)) {
    if (offen !== null) {
      const c = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(zeile)
      if (c !== null && (c[1] ?? '')[0] === offen.zeichen && (c[1] ?? '').length >= offen.laenge) offen = null
      else offen.zaun.zeilen.push(zeile)
      continue
    }
    const o = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\r\n]*)$/.exec(zeile)
    if (o !== null && !((o[1] ?? '')[0] === '`' && (o[2] ?? '').includes('`'))) {
      const zaun: Zaun = { info: ((o[2] ?? '').trim().split(/\s+/)[0] ?? '').toLowerCase(), zeilen: [] }
      aus.push(zaun)
      offen = { zeichen: (o[1] ?? '')[0] ?? '`', laenge: (o[1] ?? '').length, zaun }
      continue
    }
    frei.push(zeile)
  }
  return { zaeune: aus, frei }
}

export type BlockSchritt = { nr: number; text: string; nach: number[]; wartet?: number; /** Text hinter „ab“, gelesen beim Anwenden. */ ab?: string }

/** Ein ```plan-Block: nr gesetzt = Änderung („# P7 Titel“), sonst neuer Plan („# Titel“). */
export type PlanBlock = {
  nr?: number
  titel: string
  ziel?: string
  bezug?: string
  details?: string
  schritte: BlockSchritt[]
  /** Zeilen und Angaben, die nicht verstanden wurden - gehen mit in die Rückmeldung. */
  fehler: string[]
}

function planBlockLesen(zeilen: readonly string[]): PlanBlock {
  const b: PlanBlock = { titel: '', schritte: [], fehler: [] }
  let kopf = false
  for (const roh of zeilen) {
    const z = roh.trim()
    if (z === '') continue
    const k = /^#[ \t]+P(\d+)(?:[ \t]+(.*))?$/.exec(z) ?? (/^#[ \t]+(.+)$/.exec(z) !== null ? /^#[ \t]+()(.+)$/.exec(z) : null)
    if (k !== null) {
      if (kopf) {
        b.fehler.push('mehr als ein Kopf „# …“ in einem Block (nur der erste gilt)')
        continue
      }
      kopf = true
      if ((k[1] ?? '') !== '') b.nr = Number(k[1])
      b.titel = planKurz(k[2] ?? '', PLAN_TITEL_MAX)
      continue
    }
    const feld = /^(ziel|bezug|details):[ \t]*(.*)$/i.exec(z)
    if (feld !== null) {
      const name = (feld[1] ?? '').toLowerCase() as 'ziel' | 'bezug' | 'details'
      b[name] = planKurz(feld[2] ?? '', name === 'ziel' ? PLAN_STAND_MAX : 120)
      continue
    }
    const sz = /^(\d+)[.)][ \t]+(.+)$/.exec(z)
    if (sz !== null) {
      const [text, ...segmente] = (sz[2] ?? '').split('|').map(t => t.trim())
      const s: BlockSchritt = { nr: Number(sz[1]), text: (text ?? '').replace(/\s+/g, ' '), nach: [] }
      for (const seg of segmente) {
        let m: RegExpExecArray | null
        if (seg === '') continue
        if ((m = /^nach[ \t]+([\d,\s]+)$/i.exec(seg)) !== null) s.nach = (m[1] ?? '').split(/[,\s]+/).filter(x => x !== '').map(Number)
        else if ((m = /^wartet[ \t]+#?(\d+)$/i.exec(seg)) !== null) s.wartet = Number(m[1])
        else if ((m = AB_ANGABE.exec(seg)) !== null) s.ab = (m[1] ?? '').trim()
        else b.fehler.push(`Schritt ${s.nr}: Angabe „${planKurz(seg, 40)}“ nicht verstanden (nur „nach N“, „wartet #N“ und „ab TT.MM. HH:MM“)`)
      }
      b.schritte.push(s)
      continue
    }
    b.fehler.push(`Zeile „${planKurz(z, 40)}“ nicht verstanden`)
  }
  return b
}

/** Die ```plan-Blöcke einer Antwort (nur echte Zäune, keine Beispiele in Code oder Zitat). */
export const planBloeckeLesen = (antwort: string): PlanBlock[] =>
  zaeune(antwort).zaeune.filter(z => z.info === 'plan').map(z => planBlockLesen(z.zeilen))

export type PlanMarke =
  | { art: 'begonnen' | 'stand' | 'erledigt' | 'blockiert' | 'entfaellt'; plan: number; schritt: number; text: string }
  | { art: 'ruht' | 'abgebrochen'; plan: number; text: string }

const MARKE_SCHRITT = /^ {0,3}[*_]{0,2}schritt[ \t]+(begonnen|stand|erledigt|blockiert|entf(?:ä|ae)llt)[*_]{0,2}:[*_]{0,2}[ \t]*P(\d+)\.(\d+)(?!\d)(?:[ \t]*[–—-]?[ \t]*(.*))?$/i
const MARKE_PLAN = /^ {0,3}[*_]{0,2}plan[ \t]+(ruht|abgebrochen)[*_]{0,2}:[*_]{0,2}[ \t]*P(\d+)(?!\d)(?:[ \t]*[–—-]?[ \t]*(.*))?$/i

const markeText = (t: string | undefined): string => (t ?? '').trim().replace(/[*_`]+$/, '').trim()

/**
 * Plan-Marken am Zeilenanfang, nur mit P-Nummer: „schritt erledigt: P7.2 – Commit abc1234“,
 * „plan ruht: P7“. Zitatzeilen, Zäune und eingerückter Code zählen nicht.
 */
export function planMarkenLesen(antwort: string): PlanMarke[] {
  const aus: PlanMarke[] = []
  for (const zeile of zaeune(antwort).frei) {
    const s = MARKE_SCHRITT.exec(zeile)
    if (s !== null) {
      const art = (s[1] ?? '').toLowerCase().replace('ae', 'ä').replace('entfällt', 'entfaellt') as 'begonnen' | 'stand' | 'erledigt' | 'blockiert' | 'entfaellt'
      aus.push({ art, plan: Number(s[2]), schritt: Number(s[3]), text: markeText(s[4]) })
      continue
    }
    const p = MARKE_PLAN.exec(zeile)
    if (p !== null) aus.push({ art: (p[1] ?? '').toLowerCase() as 'ruht' | 'abgebrochen', plan: Number(p[2]), text: markeText(p[3]) })
  }
  return aus
}

/** Gibt es in der Antwort etwas für die Planverwaltung? (billige Vorprüfung) */
export const hatPlanEingang = (antwort: string): boolean =>
  /(?:schritt|plan)[ \t]+(?:begonnen|stand|erledigt|blockiert|entf(?:ä|ae)llt|ruht|abgebrochen)|```+[ \t]*plan|~~~+[ \t]*plan/i.test(antwort)

const markeKurz = (m: PlanMarke): string => (m.art === 'ruht' || m.art === 'abgebrochen' ? `plan ${m.art}: P${m.plan}` : `schritt ${m.art === 'entfaellt' ? 'entfällt' : m.art}: P${m.plan}.${m.schritt}`)

export type Beleg = { art: 'commit'; kuerzel: string } | { art: 'geprueft'; text: string }

/** „Commit abc1234“ oder „geprüft: Text“; alles andere ist kein Beleg. */
export function belegLesen(text: string): Beleg | null {
  const c = /^commit[ \t:]+([0-9a-f]{7,40})\b/i.exec(text.trim())
  if (c !== null) return { art: 'commit', kuerzel: (c[1] ?? '').toLowerCase() }
  const g = /^gepr(?:ü|ue)ft:[ \t]*(\S.*)$/i.exec(text.trim())
  if (g !== null) return { art: 'geprueft', text: planKurz(g[1] ?? '', PLAN_STAND_MAX) }
  return null
}

/** Die Commit-Kürzel, die „schritt erledigt“-Marken als Beleg nennen - der Betrieb prüft sie mit git cat-file. */
export const markenCommits = (marken: readonly PlanMarke[]): string[] => [...new Set(marken.flatMap(m => {
  if (m.art !== 'erledigt') return []
  const b = belegLesen(m.text)
  return b?.art === 'commit' ? [b.kuerzel] : []
}))]

// ───────────────────────── Zustandsübergänge ─────────────────────────

export type PlanKontext = {
  /** Die eigene Sitzung (nie leer). */
  sitzung: string
  /** Die anderen Sitzungen mit frischem Lebenszeichen. */
  lebende: ReadonlySet<string>
  jetzt: number
  /** Nummern der offenen Punkte (für „wartet #N“); fehlt: nicht prüfen. */
  offenePunkte?: ReadonlySet<number>
  /** Ergebnis von git cat-file je Kürzel; fehlt: nicht geprüft. */
  commits?: ReadonlyMap<string, boolean>
}

export type Uebergang = { plan: Plan; ok: boolean; antwort: string; abgeschlossen?: boolean }

/** Hält eine andere, lebende Sitzung den Schritt? */
const fremdLebend = (s: Schritt, k: PlanKontext): boolean =>
  s.zustand === 'inArbeit' && s.sitzung !== undefined && s.sitzung !== k.sitzung && k.lebende.has(s.sitzung)

/** In Arbeit bei einer Sitzung, die nicht mehr lebt: gilt als verwaist, auch wenn die Datei es noch nicht sagt. */
export const wirksam = (s: Schritt, k: PlanKontext): SchrittZustand =>
  s.zustand === 'inArbeit' && s.sitzung !== undefined && s.sitzung !== k.sitzung && !k.lebende.has(s.sitzung) ? 'verwaist' : s.zustand

const bearbeitetText = (s: Schritt, p: Plan): string =>
  `P${p.nr}.${s.nr} bearbeitet Sitzung ${sitzungKurz(s.sitzung ?? '')} seit ${s.seit !== undefined ? uhrzeit(s.seit) : '?'}`

const vorgaengerOffen = (p: Plan, s: Schritt): Schritt[] => s.nach.flatMap(n => {
  const v = p.schritte.find(x => x.nr === n)
  return v !== undefined && !zu(v) ? [v] : []
})

/** Trägt der Schritt ein „ab“, das noch nicht erreicht ist? */
const zuFrueh = (s: Schritt, jetzt: number): boolean => s.ab !== undefined && s.ab > jetzt

/** Frei: offen, alle Vorgänger erledigt oder entfallen, keine Wartebedingung, „ab“ erreicht. */
export const frei = (p: Plan, s: Schritt, jetzt: number): boolean =>
  s.zustand === 'offen' && s.wartet === undefined && !zuFrueh(s, jetzt) && vorgaengerOffen(p, s).length === 0

/** Der Schritt, dem nur noch die Uhrzeit fehlt (der früheste). */
const wartetAufZeit = (p: Plan, jetzt: number, ohne = -1): Schritt | undefined =>
  p.schritte.filter(s => s.nr !== ohne && zuFrueh(s, jetzt) && frei(p, s, s.ab!)).sort((a, b) => a.ab! - b.ab!)[0]

/** Der nächste freie Schritt (kleinste Nummer), optional ohne einen bestimmten. */
export const naechsterSchritt = (p: Plan, jetzt: number, ohne = -1): Schritt | undefined => p.schritte.find(s => s.nr !== ohne && frei(p, s, jetzt))

/** Worauf ein Plan ohne freien Schritt wartet: erst die Uhrzeit, dann ein Punkt; leer, wenn auf keins von beiden. */
function keinFreiGrund(p: Plan, jetzt: number, ohne = -1): string {
  const spaeter = wartetAufZeit(p, jetzt, ohne)
  if (spaeter !== undefined) return `P${p.nr}.${spaeter.nr} erst ab ${zeitText(spaeter.ab!)}`
  const wartet = p.schritte.find(s => s.zustand === 'blockiert')
  return wartet !== undefined ? `P${p.nr}.${wartet.nr} wartet auf #${wartet.wartet ?? '?'}` : ''
}

/** „als Nächstes P7.3 Ausrollen“ - oder warum nichts frei ist. */
function naechsterText(p: Plan, k: PlanKontext, ohne = -1): string {
  const n = naechsterSchritt(p, k.jetzt, ohne)
  if (n !== undefined) return `als Nächstes P${p.nr}.${n.nr} ${planKurz(n.text, 60)}`
  const aktiv = p.schritte.find(s => s.nr !== ohne && s.zustand === 'inArbeit')
  if (aktiv !== undefined) return `P${p.nr}.${aktiv.nr} läuft noch${fremdLebend(aktiv, k) ? ` bei Sitzung ${sitzungKurz(aktiv.sitzung ?? '')}` : ''}`
  const grund = keinFreiGrund(p, k.jetzt, ohne)
  if (grund !== '') return `kein Schritt frei (${grund})`
  const verwaist = p.schritte.find(s => s.nr !== ohne && wirksam(s, k) === 'verwaist')
  if (verwaist !== undefined) return `P${p.nr}.${verwaist.nr} ist verwaist`
  return 'kein Schritt frei'
}

/** Sind alle Schritte erledigt oder entfallen, ist der Plan abgeschlossen. */
export function abschlussPruefen(p: Plan): Plan {
  if (p.zustand !== 'aktiv' && p.zustand !== 'ruht') return p
  return p.schritte.length > 0 && p.schritte.every(zu) ? { ...p, zustand: 'erledigt' } : p
}

const ersetzen = (p: Plan, s: Schritt): Plan => ({ ...p, schritte: p.schritte.map(x => (x.nr === s.nr ? s : x)) })

const ohneBearbeiter = (s: Schritt): Schritt => {
  const { sitzung: _s, seit: _t, ...rest } = s
  return rest
}

/** Ohne „wartet #N“ und „ab …“ (geschlossen, von Hand geöffnet oder neu gesetzt). */
const ohneBedingung = (s: Schritt): Schritt => {
  const { wartet: _w, ab: _a, ...rest } = s
  return rest
}

/** Wendet eine Marke auf einen Plan an; bei Ablehnung bleibt der Plan, wie er ist. */
export function markeAnwenden(plan: Plan, m: PlanMarke, k: PlanKontext): Uebergang {
  const nein = (grund: string): Uebergang => ({ plan, ok: false, antwort: `Plan: abgelehnt „${markeKurz(m)}“ – ${grund}.` })
  const geschlossen = plan.zustand === 'erledigt' || plan.zustand === 'abgebrochen'
  if (geschlossen) return nein(`P${plan.nr} ist schon ${plan.zustand === 'erledigt' ? 'abgeschlossen' : 'abgebrochen'}`)

  if (m.art === 'ruht') return { plan: { ...plan, zustand: 'ruht' }, ok: true, antwort: `Plan: P${plan.nr} ruht.` }
  if (m.art === 'abgebrochen') {
    if (m.text === '') return nein('Grund fehlt („plan abgebrochen: P7 – Grund“)')
    return { plan: { ...plan, zustand: 'abgebrochen', grund: planKurz(m.text, PLAN_STAND_MAX) }, ok: true, antwort: `Plan: P${plan.nr} abgebrochen.` }
  }

  const s = plan.schritte.find(x => x.nr === m.schritt)
  const id = `P${plan.nr}.${m.schritt}`
  if (s === undefined) return nein(`${id} gibt es nicht (P${plan.nr} hat die Schritte 1–${plan.schritte.length})`)
  if (zu(s)) return nein(`${id} ist schon ${s.zustand === 'erledigt' ? 'erledigt' : 'entfallen'}`)
  if (fremdLebend(s, k)) return nein(bearbeitetText(s, plan))
  const offeneVor = vorgaengerOffen(plan, s)
  const wiederAktiv = plan.zustand === 'ruht' ? { zustand: 'aktiv' as const } : {}
  const mitPlan = (p: Plan): Plan => ({ ...p, ...wiederAktiv })
  const ruhtHinweis = plan.zustand === 'ruht' ? ` (P${plan.nr} war ruhend, ist wieder aktiv)` : ''

  if (m.art === 'begonnen') {
    if (s.zustand === 'blockiert') return nein(`${id} wartet auf #${s.wartet ?? '?'}`)
    if (offeneVor.length > 0) return nein(`Vorgänger ${offeneVor.map(v => `P${plan.nr}.${v.nr}`).join(', ')} noch offen`)
    if (zuFrueh(s, k.jetzt)) return nein(`${id} ist erst ab ${zeitText(s.ab!)} dran`)
    if (s.zustand === 'inArbeit' && s.sitzung === k.sitzung) return { plan: mitPlan(plan), ok: true, antwort: `Plan: ${id} läuft schon bei dir${ruhtHinweis}.` }
    const wasVerwaist = wirksam(s, k) === 'verwaist'
    const neu: Schritt = { ...s, zustand: 'inArbeit', sitzung: k.sitzung, seit: k.jetzt }
    const stand = wasVerwaist && (s.stand ?? '') !== '' ? ` Letzter Stand: ${planKurz(s.stand ?? '', 80)}` : ''
    return { plan: mitPlan(ersetzen(plan, neu)), ok: true, antwort: `Plan: ${id} begonnen${wasVerwaist ? ' (von verwaister Sitzung übernommen)' : ''}${ruhtHinweis}.${stand}` }
  }

  if (m.art === 'stand') {
    if (s.zustand === 'blockiert') return nein(`${id} wartet auf #${s.wartet ?? '?'}`)
    if (s.zustand !== 'inArbeit') return nein(`${id} ist nicht begonnen – erst „schritt begonnen: ${id}“`)
    if (m.text === '') return nein('Text fehlt („schritt stand: P7.2 – Text“)')
    const neu = { ...s, stand: planKurz(m.text, PLAN_STAND_MAX) }
    return { plan: ersetzen(plan, neu), ok: true, antwort: `Plan: ${id} Stand vermerkt.` }
  }

  if (m.art === 'blockiert') {
    const zeit = AB_ANGABE.exec(m.text)
    if (zeit !== null) {
      const ab = abLesen(zeit[1] ?? '', k.jetzt)
      if (ab === undefined) return nein('Zeit nicht verstanden („schritt blockiert: P7.4 – ab 20.12. 18:00“)')
      if (ab <= k.jetzt) return nein(`${zeitText(ab)} ist schon vorbei`)
      const neu: Schritt = { ...ohneBearbeiter(s), zustand: s.wartet !== undefined ? 'blockiert' : 'offen', ab }
      return { plan: ersetzen(plan, neu), ok: true, antwort: `Plan: ${id} ist erst ab ${zeitText(ab)} dran.` }
    }
    const nr = /#(\d+)/.exec(m.text)?.[1]
    if (nr === undefined) return nein('Punkt-Nummer oder Zeit fehlt („schritt blockiert: P7.4 – #899“ oder „– ab 20.12. 18:00“)')
    if (k.offenePunkte !== undefined && !k.offenePunkte.has(Number(nr))) return nein(`#${nr} ist kein offener Punkt`)
    const neu: Schritt = { ...ohneBearbeiter(s), zustand: 'blockiert', wartet: Number(nr) }
    return { plan: ersetzen(plan, neu), ok: true, antwort: `Plan: ${id} wartet auf #${nr}.` }
  }

  if (m.art === 'entfaellt') {
    if (m.text === '') return nein('Grund fehlt („schritt entfällt: P7.4 – Grund“)')
    const neu: Schritt = { ...ohneBedingung(ohneBearbeiter(s)), zustand: 'entfaellt', grund: planKurz(m.text, PLAN_STAND_MAX) }
    return abschliessen(plan, neu, `${id} entfällt`, k, mitPlan)
  }

  // erledigt
  const beleg = belegLesen(m.text)
  if (beleg === null) return nein('Beleg fehlt („– Commit <Kürzel>“ oder „– geprüft: <was>“)')
  if (beleg.art === 'commit' && k.commits?.get(beleg.kuerzel) === false) return nein(`Commit ${beleg.kuerzel} gibt es nicht (git cat-file)`)
  if (s.zustand === 'blockiert') return nein(`${id} wartet auf #${s.wartet ?? '?'}`)
  if (offeneVor.length > 0) return nein(`Vorgänger ${offeneVor.map(v => `P${plan.nr}.${v.nr}`).join(', ')} noch offen`)
  const neu: Schritt = {
    ...ohneBedingung(ohneBearbeiter(s)), zustand: 'erledigt', beleg: beleg.art === 'commit' ? beleg.kuerzel : `geprüft: ${beleg.text}`, am: tagKurz(k.jetzt),
  }
  delete neu.stand
  return abschliessen(plan, neu, `${id} erledigt`, k, mitPlan)
}

function abschliessen(plan: Plan, neu: Schritt, was: string, k: PlanKontext, mitPlan: (p: Plan) => Plan): Uebergang {
  const danach = abschlussPruefen(mitPlan(ersetzen(plan, neu)))
  if (danach.zustand === 'erledigt') return { plan: danach, ok: true, abgeschlossen: true, antwort: `Plan: ${was} – damit ist P${plan.nr} abgeschlossen.` }
  return { plan: danach, ok: true, antwort: `Plan: ${was}, ${naechsterText(danach, k, neu.nr)}.` }
}

// ───────────────────────── Anlegen und Ändern per Block ─────────────────────────

export type BlockErgebnis = { plan: Plan | null; ok: boolean; antwort: string; neu: boolean }

/** Ein noch nicht begonnener Schritt aus einer Blockzeile; ab ist die schon gelesene Zeit. */
const schrittAusBlock = (bs: BlockSchritt, ab: number | undefined): Schritt => ({
  nr: bs.nr, text: bs.text, nach: bs.nach, zustand: bs.wartet !== undefined ? 'blockiert' : 'offen',
  ...(bs.wartet !== undefined ? { wartet: bs.wartet } : {}), ...(ab !== undefined ? { ab } : {}),
})

const titelSchluessel = (t: string): string => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/**
 * Wendet einen ```plan-Block an: ohne Nummer wird ein neuer Plan (Nummer nr) angelegt, mit Nummer wird der
 * bestehende geändert - erledigte Schritte bleiben unverändert, offene werden ersetzt, neue angehängt.
 */
export function blockAnwenden(b: PlanBlock, bestehende: readonly Plan[], k: PlanKontext, nr: number): BlockErgebnis {
  const nein = (grund: string, neu = b.nr === undefined): BlockErgebnis => ({ plan: null, ok: false, neu, antwort: `Plan: ${b.nr !== undefined ? `Änderung an P${b.nr}` : 'neuer Plan'} abgelehnt – ${grund}.` })
  const notizen: string[] = [...b.fehler]
  const kuerzungen = (liste: readonly BlockSchritt[]): BlockSchritt[] => liste.map(s => {
    if (s.text.length <= PLAN_SCHRITT_MAX) return s
    notizen.push(`Schritt ${s.nr} auf ${PLAN_SCHRITT_MAX} Zeichen gekürzt`)
    return { ...s, text: planKurz(s.text, PLAN_SCHRITT_MAX) }
  })
  for (const s of b.schritte) if (s.text === '') return nein(`Schritt ${s.nr} hat keinen Text`)
  for (const s of b.schritte) {
    if (s.wartet !== undefined && k.offenePunkte !== undefined && !k.offenePunkte.has(s.wartet)) return nein(`Schritt ${s.nr}: #${s.wartet} ist kein offener Punkt`)
  }
  // Eine unlesbare Zeit lehnt den Block ab: ohne „ab“ wäre der Schritt sofort frei.
  const zeiten = new Map<number, number>()
  for (const s of b.schritte) {
    if (s.ab === undefined) continue
    const ab = abLesen(s.ab, k.jetzt)
    if (ab === undefined) return nein(`Schritt ${s.nr}: Zeit „ab ${planKurz(s.ab, 30)}“ nicht verstanden (z. B. „ab 20.12. 18:00“)`)
    if (ab <= k.jetzt) notizen.push(`Schritt ${s.nr}: ${zeitText(ab)} ist schon vorbei, der Schritt wartet nicht`)
    else zeiten.set(s.nr, ab)
  }
  const schritte = kuerzungen(b.schritte)
  const mitNotizen = (text: string): string => (notizen.length > 0 ? `${text} Hinweise: ${notizen.join('; ')}.` : text)

  if (b.nr === undefined) {
    if (b.titel === '') return nein('Titel fehlt („# Titel“ als erste Zeile)')
    if (schritte.length === 0) return nein('mindestens ein Schritt nötig („1. Text“)')
    if (schritte.length > PLAN_MAX_SCHRITTE) return nein(`höchstens ${PLAN_MAX_SCHRITTE} Schritte (${schritte.length}) – teile es in zwei Pläne`)
    if (schritte.some((s, i) => s.nr !== i + 1)) return nein('die Schritte müssen ab 1 fortlaufend nummeriert sein')
    for (const s of schritte) {
      if (s.nach.some(n => n < 1 || n >= s.nr)) return nein(`Schritt ${s.nr}: „nach“ darf nur auf frühere Schritte zeigen`)
    }
    const doppelt = bestehende.find(p => (p.zustand === 'aktiv' || p.zustand === 'ruht') && titelSchluessel(p.titel) === titelSchluessel(b.titel))
    if (doppelt !== undefined) return nein(`P${doppelt.nr} „${doppelt.titel}“ gibt es schon – ändern mit „# P${doppelt.nr} Titel“`)
    const plan: Plan = {
      nr, titel: b.titel, zustand: 'aktiv', angelegt: k.jetzt, ziel: b.ziel ?? '', bezug: b.bezug ?? '', details: b.details ?? '',
      schritte: schritte.map(s => schrittAusBlock(s, zeiten.get(s.nr))),
    }
    const n = naechsterSchritt(plan, k.jetzt)
    return { plan, ok: true, neu: true, antwort: mitNotizen(`Plan: P${nr} „${plan.titel}“ angelegt, ${schritte.length} ${schritte.length === 1 ? 'Schritt' : 'Schritte'}, ${n !== undefined ? `als Nächstes P${nr}.${n.nr} ${planKurz(n.text, 60)}` : naechsterText(plan, k)}.`) }
  }

  const alt = bestehende.find(p => p.nr === b.nr)
  if (alt === undefined) return nein(`P${b.nr} gibt es nicht`, false)
  if (alt.zustand === 'erledigt' || alt.zustand === 'abgebrochen') return nein(`P${alt.nr} ist schon ${alt.zustand === 'erledigt' ? 'abgeschlossen' : 'abgebrochen'} – leg einen neuen Plan an`, false)
  let steps = alt.schritte
  const geaendert: number[] = []
  const neuNrn: number[] = []
  const abgelehnt: string[] = []
  for (const bs of schritte) {
    const vorhanden = steps.find(s => s.nr === bs.nr)
    if (vorhanden !== undefined) {
      if (zu(vorhanden)) {
        abgelehnt.push(`P${alt.nr}.${bs.nr} ist schon ${vorhanden.zustand === 'erledigt' ? 'erledigt' : 'entfallen'}, nicht geändert`)
        continue
      }
      if (fremdLebend(vorhanden, k)) {
        abgelehnt.push(`${bearbeitetText(vorhanden, alt)}, nicht geändert`)
        continue
      }
      const ab = zeiten.get(bs.nr)
      // Mit Bedingung hält niemand den Schritt, bis sie erfüllt ist; ohne läuft ein begonnener weiter.
      const ersatz: Schritt = bs.wartet !== undefined || ab !== undefined
        ? { ...ohneBedingung(ohneBearbeiter(vorhanden)), ...schrittAusBlock(bs, ab) }
        : { ...ohneBedingung(vorhanden), text: bs.text, nach: bs.nach, zustand: vorhanden.zustand === 'blockiert' ? 'offen' : vorhanden.zustand }
      steps = steps.map(s => (s.nr === bs.nr ? ersatz : s))
      geaendert.push(bs.nr)
      continue
    }
    const naechste = Math.max(0, ...steps.map(s => s.nr)) + 1
    if (bs.nr !== naechste) {
      abgelehnt.push(`Schritt ${bs.nr} passt nicht (die nächste neue Nummer ist ${naechste})`)
      continue
    }
    steps = [...steps, schrittAusBlock(bs, zeiten.get(bs.nr))]
    neuNrn.push(bs.nr)
  }
  if (steps.length > PLAN_MAX_SCHRITTE) return nein(`höchstens ${PLAN_MAX_SCHRITTE} Schritte (${steps.length}) – teile es in zwei Pläne`, false)
  for (const s of steps) {
    if (s.nach.some(n => n < 1 || n >= s.nr || !steps.some(x => x.nr === n))) return nein(`Schritt ${s.nr}: „nach“ darf nur auf frühere, vorhandene Schritte zeigen`, false)
  }
  const kopfNeu = (b.titel !== '' && b.titel !== alt.titel) || (b.ziel !== undefined && b.ziel !== alt.ziel) ||
    (b.bezug !== undefined && b.bezug !== alt.bezug) || (b.details !== undefined && b.details !== alt.details)
  if (geaendert.length + neuNrn.length === 0 && !kopfNeu) {
    return nein(abgelehnt.length > 0 ? abgelehnt.join('; ') : 'der Block ändert nichts', false)
  }
  const plan: Plan = {
    ...alt, titel: b.titel !== '' ? b.titel : alt.titel, ziel: b.ziel ?? alt.ziel, bezug: b.bezug ?? alt.bezug, details: b.details ?? alt.details,
    schritte: steps,
  }
  notizen.push(...abgelehnt)
  const teile = [geaendert.length > 0 ? `${geaendert.map(n => `P${alt.nr}.${n}`).join(', ')} ersetzt` : '', neuNrn.length > 0 ? `${neuNrn.length} neu angehängt` : '', kopfNeu ? 'Kopf aktualisiert' : ''].filter(t => t !== '')
  return { plan, ok: true, neu: false, antwort: mitNotizen(`Plan: P${alt.nr} geändert (${teile.join(', ')}).`) }
}

// ───────────────────────── Verwaist, Freigabe, Ruhe ─────────────────────────

/** Schritte in Arbeit bei einer Sitzung ohne Lebenszeichen werden verwaist; der Stand bleibt stehen. null: nichts zu tun. */
export function verwaistErkennen(plan: Plan, k: PlanKontext): Plan | null {
  if (plan.zustand !== 'aktiv' && plan.zustand !== 'ruht') return null
  let geaendert = false
  const schritte = plan.schritte.map(s => {
    if (wirksam(s, k) !== 'verwaist' || s.zustand === 'verwaist') return s
    geaendert = true
    return { ...s, zustand: 'verwaist' as const }
  })
  return geaendert ? { ...plan, schritte } : null
}

/** Ein Punkt wurde geschlossen: Schritte, die auf ihn warteten, sind frei, das Ergebnis steht im Stand. null: keiner wartete. */
export function punktFrei(plan: Plan, nr: number, ergebnis: string): Plan | null {
  if (plan.zustand !== 'aktiv' && plan.zustand !== 'ruht') return null
  if (!plan.schritte.some(s => s.zustand === 'blockiert' && s.wartet === nr)) return null
  const stand = planKurz(`#${nr} geschlossen${ergebnis.trim() !== '' ? `: ${ergebnis}` : ''}`, PLAN_STAND_MAX)
  return {
    ...plan,
    schritte: plan.schritte.map(s => {
      if (!(s.zustand === 'blockiert' && s.wartet === nr)) return s
      const { wartet: _w, ...rest } = s
      return { ...rest, zustand: 'offen' as const, stand }
    }),
  }
}

/** Schritte, die auf einen Punkt warten, der inzwischen geschlossen ist (Nummer im Stand der Liste, nicht offen). */
export function wartendeAufGeschlossene(plan: Plan, punkte: readonly Punkt[]): { nr: number; ergebnis: string }[] {
  const aus: { nr: number; ergebnis: string }[] = []
  for (const s of plan.schritte) {
    if (s.zustand !== 'blockiert' || s.wartet === undefined) continue
    if (punkte.some(p => p.nr === s.wartet && p.status === 'offen')) continue
    const zugemacht = punkte.find(p => p.nr === s.wartet && p.status !== 'offen')
    if (zugemacht !== undefined && !aus.some(a => a.nr === s.wartet)) aus.push({ nr: s.wartet, ergebnis: zugemacht.ergebnis ?? '' })
  }
  return aus
}

/** 14 Tage ohne Änderung und noch nicht gemeldet; wer nur auf eine Uhrzeit wartet, ruht nicht, und danach zählen die 14 Tage ab dieser Zeit. */
export function ruheFaellig(plan: Plan, geaendertMs: number, jetzt: number): boolean {
  if (plan.zustand !== 'aktiv' || plan.gemeldet !== undefined || geaendertMs <= 0) return false
  const dran = naechsterSchritt(plan, jetzt)
  if (dran === undefined && wartetAufZeit(plan, jetzt) !== undefined) return false
  return jetzt - Math.max(geaendertMs, dran?.ab ?? 0) >= PLAN_RUHE_MS
}

/** Der Punkt an den Nutzer („P7 ruht seit 14 Tagen: weiter, ruhen, abbrechen“). */
export function planRuhePunkt(plan: Plan, id: string, jetzt: number, sitzung: string): Punkt {
  const fertig = plan.schritte.filter(zu).length
  return {
    id, titel: `P${plan.nr} ruht seit 14 Tagen`, art: 'entscheidung', stufe: 'normal',
    frage: `P${plan.nr} „${plan.titel}“ (${fertig}/${plan.schritte.length} Schritte) wurde seit 14 Tagen nicht angefasst – wie weiter?`,
    info: 'Pläne schließen sich nicht still; ohne Antwort bleibt P' + plan.nr + ' aktiv.', abwaegung: '', anleitung: '',
    optionen: [
      { label: 'Weiterarbeiten', antwort: `Arbeite P${plan.nr} weiter: nimm den nächsten freien Schritt auf.` },
      { label: 'Ruhen lassen', antwort: `Lass P${plan.nr} ruhen („plan ruht: P${plan.nr}“).` },
      { label: 'Abbrechen, Grund:', antwort: `Brich P${plan.nr} ab („plan abgebrochen: P${plan.nr} – Grund“), Grund:` },
    ],
    status: 'offen', zurueckgestellt: 0, ohneBezug: 0, erstellt: jetzt, ...(sitzung !== '' ? { sitzung } : {}),
  }
}

/** Eintrag für den Tagesverlauf, wenn ein Plan abgeschlossen ist. */
export function planVerlaufEintrag(plan: Plan, jetzt: number): string {
  const belege = plan.schritte.flatMap(s => (s.zustand === 'erledigt' && s.beleg !== undefined ? [s.beleg] : []))
  const entfallen = plan.schritte.filter(s => s.zustand === 'entfaellt').length
  return [
    `## ${uhrzeit(jetzt)} · Plan P${plan.nr} ${plan.titel} – abgeschlossen`,
    `**Ergebnis:** ${plan.schritte.length - entfallen} von ${plan.schritte.length} Schritten erledigt${entfallen > 0 ? `, ${entfallen} entfallen` : ''}${belege.length > 0 ? ` (Belege: ${belege.slice(0, 8).join(', ')})` : ''}`,
  ].join('\n\n') + '\n'
}

// ───────────────────────── Einspielung für Claude ─────────────────────────

/** Der Kopfsatz (Entscheidung #906: Planschritte arbeitet eine Sitzung von selbst weiter). */
export const planKopfSatz = (beispiel: string): string =>
  `Planschritte (Plugin offene-punkte): Planschritte sind Arbeit für dich, keine Frage an den Nutzer. Erledige zuerst, was die Nachricht des Nutzers verlangt; danach nimm den nächsten freien Schritt mit \`schritt begonnen: ${beispiel}\` auf und arbeite ihn ab.`

/** Der Kopfsatz, wenn kein Schritt frei ist und einer nur auf seine Uhrzeit wartet. */
export const PLAN_KOPF_WARTET = 'Planschritte (Plugin offene-punkte): Gerade ist kein Schritt frei, nimm keinen auf; nur zur Kenntnis:'

/** Der Dauerhinweis (nur mit aktivem Plan): eine Zeile mit der Marken-Kurzform; Anlegen und Format stehen im Skill. */
export const PLAN_HINWEIS = `Planschritte: Marke am Zeilenanfang mit P-Nr: schritt begonnen|stand|erledigt (Commit abc1234 oder geprüft: Text)|blockiert (#Nr oder ab 20.12. 18:00)|entfällt: P7.2 – Text; plan ruht|abgebrochen: P7. Neuer Plan/Format: Skill offene-punkte:plan`

const istAktiv = (p: Plan): boolean => p.zustand === 'aktiv'

/** Gibt es einen aktiven Plan mit offenen Schritten (für den Dauerhinweis)? */
export const hatAktivenPlan = (plaene: readonly Plan[]): boolean => plaene.some(p => istAktiv(p) && p.schritte.some(s => !zu(s)))

function planZeile(p: Plan, k: PlanKontext): string {
  const fertig = p.schritte.filter(zu).length
  const kopf = `P${p.nr} ${planKurz(p.titel, 28)} ${fertig}/${p.schritte.length}`
  const eigen = p.schritte.find(s => s.zustand === 'inArbeit' && s.sitzung === k.sitzung)
  const verwaist = p.schritte.find(s => wirksam(s, k) === 'verwaist')
  const naechster = naechsterSchritt(p, k.jetzt)
  const mitStand = (s: Schritt, wer: string): string =>
    `dran: P${p.nr}.${s.nr} ${planKurz(s.text, 45)} (${wer}${(s.stand ?? '') !== '' ? `; Stand: ${planKurz(s.stand ?? '', 45)}` : ''})`
  let dran: string
  if (eigen !== undefined) dran = mitStand(eigen, 'du')
  else if (verwaist !== undefined) dran = mitStand(verwaist, 'verwaist')
  else if (naechster !== undefined) dran = mitStand(naechster, 'frei')
  else {
    const grund = keinFreiGrund(p, k.jetzt)
    dran = grund !== '' ? `nichts frei (${grund})` : 'nichts frei'
  }
  const zeile = `${kopf} · ${dran}`
  return zeile.length > PLAN_ZEILE_MAX ? `${zeile.slice(0, PLAN_ZEILE_MAX - 1)}…` : zeile
}

/**
 * Was Claude zu den Plänen mitbekommt: Kopfsatz, eine Zeile je Plan (höchstens drei, je 160 Zeichen),
 * verwaiste Schritte mit letztem Stand, fremde lebende Schritte und weitere Pläne nur als Zahl. Leer ohne aktiven Plan.
 * nurEigene (Sitzung ohne Menschen): nur Pläne, an denen diese Sitzung selbst einen Schritt hält.
 */
export function planEinspielung(plaene: readonly Plan[], k: PlanKontext, nurEigene = false): string {
  const aktive = plaene.filter(p => istAktiv(p) && p.schritte.some(s => !zu(s)))
    .filter(p => !nurEigene || p.schritte.some(s => s.sitzung === k.sitzung && (s.zustand === 'inArbeit' || wirksam(s, k) === 'verwaist')))
  if (aktive.length === 0) return ''
  // Pläne mit Arbeit für diese Sitzung zuerst (eigener, verwaister, freier Schritt), sonst nach Nummer.
  const gewicht = (p: Plan): number => (p.schritte.some(s => s.zustand === 'inArbeit' && s.sitzung === k.sitzung) ? 0
    : p.schritte.some(s => wirksam(s, k) === 'verwaist') ? 1 : naechsterSchritt(p, k.jetzt) !== undefined ? 2 : 3)
  const sortiert = [...aktive].sort((a, b) => gewicht(a) - gewicht(b) || a.nr - b.nr)
  const gezeigt = sortiert.slice(0, PLAN_ZEILEN_MAX)
  const rest = sortiert.length - gezeigt.length
  const zeilen = gezeigt.map(p => planZeile(p, k))
  const verwaiste = gezeigt.flatMap(p => p.schritte.filter(s => wirksam(s, k) === 'verwaist').map(s => `P${p.nr}.${s.nr} verwaist, letzter Stand: ${(s.stand ?? '') !== '' ? planKurz(s.stand ?? '', 80) : 'keiner'}; erst git status und log prüfen, dann \`schritt begonnen: P${p.nr}.${s.nr}\`.`)).slice(0, 3)
  const fremde = gezeigt.reduce((n, p) => n + p.schritte.filter(s => fremdLebend(s, k)).length, 0)
  const zahlen = [rest > 0 ? `${rest} weitere ${rest === 1 ? 'Plan' : 'Pläne'} (Ordner plaene/)` : '', fremde > 0 ? `${fremde} ${fremde === 1 ? 'Schritt' : 'Schritte'} bei anderen Sitzungen` : ''].filter(t => t !== '')
  const erster = gezeigt[0]
  const bsp = erster !== undefined ? (() => {
    const s = erster.schritte.find(x => x.zustand === 'inArbeit' && x.sitzung === k.sitzung) ?? naechsterSchritt(erster, k.jetzt) ?? erster.schritte.find(x => !zu(x))
    return s !== undefined ? `P${erster.nr}.${s.nr}` : 'P7.2'
  })() : 'P7.2'
  // Wartet überall nur noch die Uhr, gibt es nichts aufzunehmen: keine Aufforderung, die danach abgelehnt würde.
  const nurZeit = gezeigt.every(p => gewicht(p) === 3) && gezeigt.some(p => wartetAufZeit(p, k.jetzt) !== undefined)
  return [nurZeit ? PLAN_KOPF_WARTET : planKopfSatz(bsp), ...zeilen, ...verwaiste, ...(zahlen.length > 0 ? [`${zahlen.join('; ')}.`] : [])].join('\n')
}

// ───────────────────────── Abhaken: Commit-Zeilen, Haiku ─────────────────────────

export type CommitTreffer = { plan: number; schritt: number; kuerzel: string; erledigt: boolean }

/** Format für git log: je Commit \x1e, Kürzel, \x1f, Nachricht. */
export const PLAN_LOG_FORMAT = '--format=%x1e%h%x1f%B'

/**
 * Plan-Bezüge in Commit-Nachrichten: „Plan: P7.2 erledigt“ (auch „P7.2, P7.3 erledigt“) schließt den Schritt,
 * jede andere Nennung von P7.2 trägt nur das Kürzel in den Stand ein.
 */
export function planCommitTreffer(log: string): CommitTreffer[] {
  const aus = new Map<string, CommitTreffer>()
  for (const eintrag of log.split('\x1e')) {
    const [kopf, ...rest] = eintrag.split('\x1f')
    const kuerzel = (kopf ?? '').trim()
    if (!/^[0-9a-f]{7,40}$/i.test(kuerzel)) continue
    const nachricht = rest.join('\x1f')
    const erledigt = new Set<string>()
    for (const z of nachricht.split(/\r?\n/)) {
      const m = /^Plan:[ \t]*((?:P\d+\.\d+(?:[ \t]*(?:,|und|\+)[ \t]*|[ \t]+))+)erledigt\b/i.exec(z.trim())
      if (m === null) continue
      for (const n of (m[1] ?? '').matchAll(/P(\d+)\.(\d+)/gi)) erledigt.add(`${n[1]}.${n[2]}`)
    }
    for (const n of nachricht.matchAll(/\bP(\d+)\.(\d+)\b/g)) {
      const schluessel = `${n[1]}.${n[2]}`
      const t: CommitTreffer = { plan: Number(n[1]), schritt: Number(n[2]), kuerzel: kuerzel.toLowerCase(), erledigt: erledigt.has(schluessel) }
      const alt = aus.get(`${schluessel}@${t.kuerzel}`)
      if (alt === undefined || (t.erledigt && !alt.erledigt)) aus.set(`${schluessel}@${t.kuerzel}`, t)
    }
  }
  return [...aus.values()]
}

/** Commit-Treffer auf einen Plan: erledigt (mit Kürzel als Beleg) oder nur das Kürzel im Stand. Rückmeldungen je Treffer, der etwas ändert. */
export function commitAnwenden(plan: Plan, treffer: readonly CommitTreffer[], k: PlanKontext): { plan: Plan; meldungen: string[]; abgeschlossen: boolean } {
  let p = plan
  const meldungen: string[] = []
  let abgeschlossen = false
  // Erst die Schließenden, damit eine bloße Nennung desselben Schritts ihn nicht überholt.
  for (const t of [...treffer].filter(x => x.plan === plan.nr).sort((a, b) => Number(b.erledigt) - Number(a.erledigt))) {
    const s = p.schritte.find(x => x.nr === t.schritt)
    if (s === undefined || zu(s) || p.zustand === 'erledigt' || p.zustand === 'abgebrochen') continue
    if (t.erledigt) {
      const r = markeAnwenden(p, { art: 'erledigt', plan: t.plan, schritt: t.schritt, text: `Commit ${t.kuerzel}` }, { ...k, commits: new Map([[t.kuerzel, true]]), sitzung: s.sitzung ?? k.sitzung })
      if (r.ok) {
        p = r.plan
        abgeschlossen = abgeschlossen || r.abgeschlossen === true
        meldungen.push(`P${t.plan}.${t.schritt} erledigt (Commit ${t.kuerzel})`)
      }
      continue
    }
    if ((s.stand ?? '').includes(t.kuerzel)) continue
    p = ersetzen(p, { ...s, stand: planKurz(`Commit ${t.kuerzel} nennt den Schritt${(s.stand ?? '') !== '' ? `; ${s.stand}` : ''}`, PLAN_STAND_MAX) })
  }
  return { plan: p, meldungen, abgeschlossen }
}

export const PLAN_ABGLEICH_ZUSATZ = `Zusätzlich bekommst du PLANSCHRITTE (Arbeit für Claude, nicht für den Nutzer), die seit Stunden offen, in Arbeit oder verwaist sind. Entscheide je Schritt, ob die Commits sie klar erledigt haben. Du schließt keinen Schritt, du nennst nur den Beleg: im JSON ein weiteres Feld "schritte": [{"schritt":"P7.2","kuerzel":"abc1234","grund":"kurzer Satz"}]. Nur mit einem Commit-Kürzel aus der Liste und nur, wenn der Commit den Schritt eindeutig umsetzt; im Zweifel weglassen.`

export type PlanAbgleichKandidat = { plan: number; schritt: number; text: string; stand: string; seit: number; zustand: SchrittZustand }

/** Schritte, die seit PLAN_ABGLEICH_NACH_MS offen, in Arbeit oder verwaist sind (Alter: Zeit in Arbeit, sonst die letzte Änderung des Plans). */
export function planAbgleichKandidaten(plaene: readonly { plan: Plan; geaendert: number }[], k: PlanKontext, geprueft: ReadonlyMap<string, number> = new Map()): PlanAbgleichKandidat[] {
  const aus: PlanAbgleichKandidat[] = []
  for (const { plan, geaendert } of plaene) {
    if (plan.zustand !== 'aktiv') continue
    for (const s of plan.schritte) {
      const z = wirksam(s, k)
      if (z !== 'offen' && z !== 'inArbeit' && z !== 'verwaist') continue
      if (z === 'offen' && !frei(plan, s, k.jetzt)) continue
      if ((s.stand ?? '').startsWith('laut Abgleich')) continue
      const seit = z === 'offen' ? (geaendert > 0 ? Math.max(geaendert, s.ab ?? 0) : 0) : (s.seit ?? geaendert)
      if (seit <= 0 || k.jetzt - seit < PLAN_ABGLEICH_NACH_MS) continue
      if (k.jetzt - (geprueft.get(`P${plan.nr}.${s.nr}`) ?? 0) < PLAN_ABGLEICH_NACH_MS) continue
      aus.push({ plan: plan.nr, schritt: s.nr, text: s.text, stand: s.stand ?? '', seit, zustand: z })
    }
  }
  return aus.slice(0, 12)
}

export function planAbgleichAnfrage(kandidaten: readonly PlanAbgleichKandidat[]): string {
  const zeilen = kandidaten.map(c => `P${c.plan}.${c.schritt} (${c.zustand === 'inArbeit' ? 'in Arbeit' : c.zustand === 'verwaist' ? 'verwaist' : 'offen'} seit ${zeitText(c.seit)}): ${c.text}${c.stand !== '' ? ` – Stand: ${c.stand}` : ''}`)
  return `PLANSCHRITTE:\n\n${zeilen.join('\n')}`
}

export type PlanAbgleichErgebnis = { plan: number; schritt: number; kuerzel: string }

/** Liest "schritte" aus der Antwort des Abgleichs; Unlesbares fällt weg. */
export function liesPlanAbgleich(roh: string): PlanAbgleichErgebnis[] {
  const start = roh.indexOf('{')
  const ende = roh.lastIndexOf('}')
  if (start < 0 || ende <= start) return []
  let d: unknown
  try {
    d = JSON.parse(roh.slice(start, ende + 1))
  } catch {
    return []
  }
  const liste = typeof d === 'object' && d !== null ? (d as Record<string, unknown>).schritte : undefined
  if (!Array.isArray(liste)) return []
  const aus: PlanAbgleichErgebnis[] = []
  for (const x of liste) {
    if (typeof x !== 'object' || x === null) continue
    const e = x as Record<string, unknown>
    const m = /^P(\d+)\.(\d+)$/i.exec(typeof e.schritt === 'string' ? e.schritt.trim() : '')
    const kuerzel = typeof e.kuerzel === 'string' ? e.kuerzel.trim().toLowerCase() : ''
    if (m === null || !/^[0-9a-f]{7,40}$/.test(kuerzel)) continue
    aus.push({ plan: Number(m[1]), schritt: Number(m[2]), kuerzel })
  }
  return aus
}

/** „laut Abgleich erledigt (abc1234)“ in den Stand - Haiku schließt nie selbst. null: nichts zu tun. */
export function abgleichVermerken(plan: Plan, schritt: number, kuerzel: string): Plan | null {
  const s = plan.schritte.find(x => x.nr === schritt)
  if (s === undefined || zu(s) || (s.stand ?? '').startsWith('laut Abgleich')) return null
  const vermerk = `laut Abgleich erledigt (${kuerzel})`
  return ersetzen(plan, { ...s, stand: planKurz(`${vermerk}${(s.stand ?? '') !== '' ? ` · ${s.stand}` : ''}`, PLAN_STAND_MAX) })
}

// ───────────────────────── Sitzungswechsel (/clear) ─────────────────────────

/** Die Schritte der alten Sitzung gehören der neuen (nach /clear); null: keine. */
export function sitzungUebertragen(plan: Plan, alt: string, neu: string): Plan | null {
  if (alt === '' || alt === neu || !plan.schritte.some(s => s.sitzung === alt)) return null
  return { ...plan, schritte: plan.schritte.map(s => (s.sitzung === alt ? { ...s, sitzung: neu } : s)) }
}

// ───────────────────────── Befehle von Hand, Anzeige, Statuszeile ─────────────────────────

/** Kurzfassung für offen.json (Feld „plaene“, wird nie zurückgelesen). */
export type PlanKurzFassung = { nr: number; titel: string; zustand: PlanZustand; fertig: number; gesamt: number; dran: string }

const fertigZahl = (p: Plan): number => p.schritte.filter(zu).length

const eigenerSchritt = (p: Plan, k: PlanKontext): Schritt | undefined =>
  p.schritte.find(s => s.zustand === 'inArbeit' && s.sitzung === k.sitzung)

/** Gibt es in dieser Sitzung etwas weiterzuführen: einen eigenen begonnenen, freien oder verwaisten Schritt? */
export const planWeiterMoeglich = (p: Plan, k: PlanKontext): boolean =>
  p.zustand === 'aktiv' && (eigenerSchritt(p, k) !== undefined || naechsterSchritt(p, k.jetzt) !== undefined || p.schritte.some(s => wirksam(s, k) === 'verwaist'))

/** Der Schritt, der „dran“ ist: eigener in Arbeit, sonst verwaister, sonst der nächste freie, sonst einer bei anderen, sonst der nächste mit Uhrzeit. */
function dranSchritt(p: Plan, k: PlanKontext): { s: Schritt; wer: string } | undefined {
  const eigen = eigenerSchritt(p, k)
  if (eigen !== undefined) return { s: eigen, wer: 'du' }
  const verwaist = p.schritte.find(s => wirksam(s, k) === 'verwaist')
  if (verwaist !== undefined) return { s: verwaist, wer: 'verwaist' }
  const frei1 = naechsterSchritt(p, k.jetzt)
  if (frei1 !== undefined) return { s: frei1, wer: 'frei' }
  const fremd = p.schritte.find(s => fremdLebend(s, k))
  if (fremd !== undefined) return { s: fremd, wer: `Sitzung ${sitzungKurz(fremd.sitzung ?? '')}` }
  const spaeter = wartetAufZeit(p, k.jetzt)
  return spaeter !== undefined ? { s: spaeter, wer: `ab ${zeitText(spaeter.ab!)}` } : undefined
}

export function planKurzFassung(p: Plan, k: PlanKontext): PlanKurzFassung {
  const d = dranSchritt(p, k)
  return { nr: p.nr, titel: p.titel, zustand: p.zustand, fertig: fertigZahl(p), gesamt: p.schritte.length, dran: d !== undefined ? `P${p.nr}.${d.s.nr} ${planKurz(d.s.text, 60)}${d.s.zustand === 'offen' && zuFrueh(d.s, k.jetzt) ? ` (${d.wer})` : ''}` : '' }
}

/** Eine Zeile je Plan für /offen und das Pane: Fortschritt, Zustand, dran mit Bearbeiter. */
export function planAnzeigeZeile(p: Plan, k: PlanKontext): string {
  const d = dranSchritt(p, k)
  const dran = p.zustand === 'aktiv' || p.zustand === 'ruht' ? (d !== undefined ? ` · dran: P${p.nr}.${d.s.nr} ${planKurz(d.s.text, 50)} (${d.wer})` : ' · nichts frei') : ''
  return `P${p.nr} ${planKurz(p.titel, 40)} ${fertigZahl(p)}/${p.schritte.length} · ${p.zustand}${dran}`
}

/** Statuszeilen-Teil: „P7 1/4 · P8 0/3“, höchstens zwei aktive Pläne; leer ohne aktiven Plan. */
export function planStatusText(plaene: readonly Plan[]): string {
  const aktiv = plaene.filter(p => p.zustand === 'aktiv' && p.schritte.some(s => !zu(s))).sort((a, b) => a.nr - b.nr)
  if (aktiv.length === 0) return ''
  const rest = aktiv.length - 2
  return `${aktiv.slice(0, 2).map(p => `P${p.nr} ${fertigZahl(p)}/${p.schritte.length}`).join(' · ')}${rest > 0 ? ` +${rest}` : ''}`
}

const SCHRITT_ZEICHEN: Record<SchrittZustand, string> = { offen: '○', inArbeit: '▶', erledigt: '✓', blockiert: '⏸', entfaellt: '✗', verwaist: '?' }

/** Ein Schritt als Zeile mit Zeichen, Beleg, Bearbeiter und Stand; `zustand` ist der wirksame (ein Schritt ohne lebende Sitzung ist verwaist). */
export type SchrittZeile = { nr: number; zustand: SchrittZustand; text: string }

export function planSchrittZeilen(p: Plan, k: PlanKontext): SchrittZeile[] {
  return p.schritte.map(s => {
    const z = wirksam(s, k)
    const wer = z === 'inArbeit' ? ` (${s.sitzung === k.sitzung ? 'du' : `Sitzung ${sitzungKurz(s.sitzung ?? '')}`}${s.seit !== undefined ? ` seit ${uhrzeit(s.seit)}` : ''})`
      : z === 'verwaist' ? ` (verwaist, zuletzt Sitzung ${sitzungKurz(s.sitzung ?? '')})`
        : z === 'blockiert' ? ` (wartet auf #${s.wartet ?? '?'})` : z === 'erledigt' ? ` (${s.beleg ?? ''}${s.am !== undefined ? `, ${s.am}` : ''})` : z === 'entfaellt' ? ` (${s.grund ?? ''})` : ''
    const bedingung = z === 'offen' || z === 'blockiert' ? [z === 'offen' && s.nach.length > 0 ? `nach ${s.nach.join(', ')}` : '', zuFrueh(s, k.jetzt) ? `ab ${zeitText(s.ab!)}` : ''].filter(t => t !== '').join(', ') : ''
    return { nr: s.nr, zustand: z, text: `${SCHRITT_ZEICHEN[z]} P${p.nr}.${s.nr} ${s.text}${wer}${bedingung !== '' ? ` (${bedingung})` : ''}${(s.stand ?? '') !== '' && z !== 'erledigt' ? ` – Stand: ${s.stand}` : ''}` }
  })
}

/** /offen plan 7: alle Schritte mit Zustand, Beleg, Bearbeiter und Stand. */
export function planDetailText(p: Plan, k: PlanKontext): string {
  const kopf = [`P${p.nr} ${p.titel} · ${p.zustand} · ${fertigZahl(p)}/${p.schritte.length}`, p.ziel !== '' ? `Ziel: ${p.ziel}` : '', p.bezug !== '' ? `Bezug: ${p.bezug}` : '', p.details !== '' ? `Details: ${p.details}` : '', p.grund !== undefined && p.grund !== '' ? `Grund: ${p.grund}` : '']
  return [...kopf.filter(t => t !== ''), ...planSchrittZeilen(p, k).map(s => s.text)].join('\n')
}

/** /offen plan: alle Pläne im Ordner, eine Zeile je Plan. */
export function planListeText(plaene: readonly Plan[], k: PlanKontext): string {
  if (plaene.length === 0) return 'Keine Pläne – Claude legt sie als ```plan-Block an (Skill offene-punkte:plan).'
  return `Pläne (${plaene.length}):\n${plaene.map(p => planAnzeigeZeile(p, k)).join('\n')}\n\n/offen plan <Nr> zeigt die Schritte · /offen plan <Nr> weiter|ruht|aktiv|abbrechen [Grund] · /offen plan <Nr> schritt <n> erledigt|offen|entfällt [Text]`
}

/** „/offen plan 7 weiter“: die Bitte an Claude (eine Maschinen-Eingabe wie die Klärung - nur Marken zählen). */
export function planWeiterBitte(p: Plan, k: PlanKontext): string {
  const eigen = eigenerSchritt(p, k)
  if (eigen !== undefined) {
    const stand = (eigen.stand ?? '') !== '' ? ` Letzter Stand: ${eigen.stand}.` : ''
    return `Automatische Klärung der Planschritte: Der Nutzer bittet, P${p.nr} „${p.titel}“ weiterzuführen. Setze den Schritt P${p.nr}.${eigen.nr} „${planKurz(eigen.text, 60)}“ fort, den du schon begonnen hast, und arbeite ihn ab.${stand}`
  }
  const n = naechsterSchritt(p, k.jetzt)
  const verwaist = p.schritte.filter(s => wirksam(s, k) === 'verwaist')
  const was = n !== undefined ? `den nächsten freien Schritt P${p.nr}.${n.nr} „${planKurz(n.text, 60)}“` : `den verwaisten Schritt P${p.nr}.${verwaist[0]?.nr ?? '?'}`
  const vorsicht = n === undefined ? ' Prüfe vorher mit git status und log, was davon schon im Arbeitsordner liegt.' : ''
  return `Automatische Klärung der Planschritte: Der Nutzer bittet, P${p.nr} „${p.titel}“ weiterzuführen. Nimm ${was} mit „schritt begonnen: P${p.nr}.${n?.nr ?? verwaist[0]?.nr ?? 1}“ auf und arbeite ihn ab.${vorsicht}`
}

/**
 * „/offen pläne abarbeiten“: erst jeden Plan mit der Wirklichkeit abgleichen, dann abarbeiten, was frei ist. Marken liest
 * der Mod nur aus der letzten Antwort des Turns - deshalb sammelt Claude sie dort.
 */
export function plaeneAbarbeitenBitte(plaene: readonly Plan[], k: PlanKontext, ordner: string): string {
  const liste = plaene.map(p => [
    planAnzeigeZeile(p, k),
    ...(p.ziel !== '' ? [`  Ziel: ${p.ziel}`] : []),
    ...planSchrittZeilen(p, k).filter(s => s.zustand !== 'erledigt' && s.zustand !== 'entfaellt').map(s => `  ${s.text}`),
  ].join('\n')).join('\n')
  return `Automatische Klärung aller Pläne: Der Nutzer bittet, alle offenen Pläne zu prüfen und abzuarbeiten. Offene Schritte:

${liste}

Die vollständigen Pläne liegen in ${ordner}/plaene/ (nur lesen, Änderungen über Marken und \`\`\`plan-Block).

1. Prüfen: Gleiche jeden Plan mit dem tatsächlichen Stand ab (Dateien, git log und status, Tests), auch die als erledigt geführten Schritte. Was schon fertig ist, hakst du mit Beleg ab, Hinfälliges streichst du. Ist ein erledigter Schritt in Wahrheit nicht fertig, häng einen neuen Schritt für den Rest an.
2. Abarbeiten: Nimm danach in jedem aktiven Plan die freien, eigenen und verwaisten Schritte der Reihe nach auf, bis keiner mehr frei ist; wird durch einen fertigen Schritt der nächste frei, mach mit ihm weiter. Bei verwaisten Schritten sieh vorher nach, was davon schon im Arbeitsordner liegt. Ruhende Pläne prüfst du nur. Schritte bei einer anderen Sitzung, mit späterem „ab“ oder mit „wartet auf #N“ lässt du liegen.
3. Diese Bitte ist keine neue Freigabe: Push, Veröffentlichen, Löschen und Ähnliches nur, wenn der Nutzer es schon erlaubt hat. Sonst leg einen Punkt im \`\`\`offen-Block an und arbeite am nächsten freien Schritt weiter.

Marken zählen nur in deiner letzten Antwort. Dort steht je Schritt eine Zeile, in der Reihenfolge der Schritte: „schritt erledigt: P7.2 – Commit abc1234“ (oder „– geprüft: …“), „schritt entfällt: P7.4 – Grund“, bei Angefangenem „schritt begonnen: P7.3“ und danach „schritt stand: P7.3 – …“. Dazu je Plan ein Satz: was fertig ist und worauf der Rest wartet.`
}

/** Plan-Zustand von Hand: ruht, aktiv, abbrechen. */
export function planZustandHand(plan: Plan, tun: 'ruht' | 'aktiv' | 'abbrechen', text: string): { plan: Plan; ok: boolean; antwort: string } {
  const nein = (grund: string) => ({ plan, ok: false, antwort: `P${plan.nr}: ${grund}.` })
  if (tun === 'abbrechen') {
    if (plan.zustand === 'abgebrochen') return nein('schon abgebrochen')
    if (plan.zustand === 'erledigt') return nein('schon abgeschlossen')
    return { plan: { ...plan, zustand: 'abgebrochen', grund: planKurz(text !== '' ? text : 'vom Nutzer abgebrochen', PLAN_STAND_MAX) }, ok: true, antwort: `P${plan.nr} abgebrochen.` }
  }
  if (tun === 'ruht') {
    if (plan.zustand !== 'aktiv') return nein(`ist ${plan.zustand}, nicht aktiv`)
    return { plan: { ...plan, zustand: 'ruht' }, ok: true, antwort: `P${plan.nr} ruht.` }
  }
  if (plan.zustand === 'aktiv') return nein('ist schon aktiv')
  if (plan.schritte.every(zu)) return nein('hat keinen offenen Schritt mehr')
  const { grund: _g, ...rest } = plan
  return { plan: { ...rest, zustand: 'aktiv' }, ok: true, antwort: `P${plan.nr} ist wieder aktiv.` }
}

/**
 * Korrektur von Hand durch den Nutzer: ohne Beleg-Pflicht (Beleg „von Hand“), auch an fremden und verwaisten Schritten.
 * Ein erledigter Plan, dessen Schritt wieder aufgemacht wird, ist wieder aktiv; sind alle zu, schließt er sich.
 */
export function schrittHand(plan: Plan, nr: number, tun: 'erledigt' | 'offen' | 'entfaellt', text: string, k: PlanKontext): Uebergang {
  const s = plan.schritte.find(x => x.nr === nr)
  const id = `P${plan.nr}.${nr}`
  if (s === undefined) return { plan, ok: false, antwort: `${id} gibt es nicht (P${plan.nr} hat die Schritte 1–${plan.schritte.length}).` }
  const frisch = ohneBedingung(ohneBearbeiter(s))
  let neu: Schritt
  if (tun === 'erledigt') {
    delete frisch.stand
    neu = { ...frisch, zustand: 'erledigt', beleg: text !== '' ? `von Hand: ${planKurz(text, 80)}` : 'von Hand', am: tagKurz(k.jetzt) }
  } else if (tun === 'entfaellt') neu = { ...frisch, zustand: 'entfaellt', grund: planKurz(text !== '' ? text : 'von Hand', PLAN_STAND_MAX) }
  else {
    delete frisch.beleg
    delete frisch.am
    delete frisch.grund
    neu = { ...frisch, zustand: 'offen' }
  }
  let p = ersetzen(plan, neu)
  if (tun === 'offen' && (p.zustand === 'erledigt')) p = { ...p, zustand: 'aktiv' }
  p = abschlussPruefen(p)
  const was = tun === 'erledigt' ? 'erledigt (von Hand)' : tun === 'entfaellt' ? 'entfällt' : 'wieder offen'
  return { plan: p, ok: true, abgeschlossen: p.zustand === 'erledigt' && plan.zustand !== 'erledigt', antwort: `${id} ${was}${p.zustand === 'erledigt' && plan.zustand !== 'erledigt' ? ` – damit ist P${plan.nr} abgeschlossen` : ''}.` }
}
