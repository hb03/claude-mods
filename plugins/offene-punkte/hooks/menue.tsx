// Das Menue im Pane: alles, was es sonst nur als Befehl gibt, in vier Gruppen
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { Menue, Punkt } from '../types'
import { fremd, gedankeZustand, offene, ruht } from './logik'
import { z } from './zustand'
import { aendere, sicht } from './dateien'
import { gedankenDatei, offenKommando } from './kommandos'
import { planWeiterKnopf } from './plaene'

type Els = ReturnType<EngineInterface['ui']['resolve']>

const LEER: Menue = { art: '', titel: '', text: '' }

// Eigene Referenzen je Datei, siehe dateien.ts.
const punkteA = atom({ plugin: 'offene-punkte', key: 'punkte' } as const, [])
const menueA = atom({ plugin: 'offene-punkte', key: 'menue' } as const, { art: '', titel: '', text: '' })

/** Diese Befehle schicken Claude etwas oder lesen seinen Verlauf: nicht in einen laufenden Turn hinein. */
const BRAUCHT_RUHE = new Set(['klären', 'fragen', 'pläne abarbeiten', 'gedanken prüfen', 'zusammenfassung', 'übergabe nur', 'abschluss'])

/** Ein Doppelklick zählt einmal; was Claude etwas schickt, braucht einen Moment, bis der Turn läuft. */
const DOPPELT_MS = 5000

/** Einen /offen-Befehl aus dem Menue ausfuehren. Das Ergebnis steht darunter. */
export async function menueBefehl($: EngineInterface, titel: string, args: string) {
  const zeigen = async (text: string) => {
    await update($, menueA, () => ({ art: 'text' as const, titel, text }))
  }
  const jetzt = await $.clock.now()
  if (z.menueLaeuft || (z.menueZuletzt === args && jetzt - z.menueGedrueckt < DOPPELT_MS)) return
  if (z.turnLaeuft && BRAUCHT_RUHE.has(args)) return zeigen('Claude arbeitet noch – danach noch einmal drücken.')
  z.menueLaeuft = true
  z.menueZuletzt = args
  z.menueGedrueckt = jetzt
  try {
    // Zusammenfassung und Uebergabe brauchen eine Weile: gleich zeigen, dass etwas laeuft.
    await zeigen('Einen Moment …')
    await zeigen((await offenKommando($, args)) ?? '')
  } catch (fehler) {
    await zeigen(`Nicht ausgeführt (${String(fehler)})`)
  } finally {
    z.menueLaeuft = false
  }
}

/** Zurueckgelegtes dieser Sitzung wieder fragen; was gerade im Interview ist, bleibt liegen. */
async function alleAufnehmen($: EngineInterface) {
  const s = await sicht($)
  await aendere($, l => l.map(p => {
    if (!aufnehmbar(p, s)) return p
    const { ruht: _r, ...rest } = p
    return rest
  }))
}

type Sicht = Awaited<ReturnType<typeof sicht>>
const aufnehmbar = (p: Punkt, s: Sicht): boolean =>
  p.status === 'offen' && p.ruht?.interview !== true && !fremd(p, s.sitzung) && ruht(p, s)

/** Vier Gruppen mit Knoepfen, darunter Eingabefeld, Rueckfrage oder Ergebnis. `planNrn`: hier weiterfuehrbare Plaene, `planZahl`: alle offenen. */
export async function menue($: EngineInterface, els: Els, planNrn: readonly number[], planZahl: number) {
  const { Box, Button, Markdown, Text } = els
  const [ansicht, punkte, s, g] = await Promise.all([read($, menueA), read($, punkteA), sicht($), gedankenDatei($).catch(() => null)])
  const offen = offene(punkte)
  const ruhend = offen.filter(p => aufnehmbar(p, s)).length
  const abklaerbar = offen.some(p => !fremd(p, s.sitzung) && p.ruht?.interview !== true)
  const inArbeit = (g?.d.gedanken ?? []).some(x => gedankeZustand(x) === 'in Arbeit')
  const mitFeld = 'Input' in els
  const zu = () => void update($, menueA, () => LEER)
  const feld = (art: 'neu' | 'gedanke') => () => void update($, menueA, m => (m.art === art ? LEER : { ...LEER, art }))
  const los = (key: string, label: string, args: string) =>
    <Button key={`menue-${key}`} label={label} onPress={() => void menueBefehl($, label, args)} />

  const gruppen = [
    { titel: 'Punkte', knoepfe: [
      ...(mitFeld ? [<Button key="menue-neu" label="Neuer Punkt" onPress={feld('neu')} />] : []),
      ...(abklaerbar ? [los('fragen', 'Alle Fragen abklären', 'fragen')] : []),
      ...(offen.length > 0 ? [los('klaeren', 'Erledigtes aussortieren', 'klären')] : []),
      ...(ruhend > 0 ? [<Button key="menue-aufnehmen" label={`Zurückgelegte wieder fragen (${ruhend})`} onPress={() => void alleAufnehmen($)} />] : []),
      ...(offen.length > 0 ? [<Button key="menue-leeren" label="Liste leeren" onPress={() => void update($, menueA, () => ({ ...LEER, art: 'leeren' as const }))} />] : []),
    ] },
    { titel: 'Pläne', knoepfe: [
      ...(planZahl > 0 ? [los('plaene', 'Alle prüfen und abarbeiten', 'pläne abarbeiten')] : []),
      ...planNrn.slice(0, 3).map(nr =>
        <Button key={`menue-plan-${nr}`} label={`An P${nr} arbeiten`} onPress={() => void planWeiterKnopf($, nr)} />),
    ] },
    { titel: 'Gedanken', knoepfe: [
      ...(mitFeld ? [<Button key="menue-gedanke" label="Notieren" onPress={feld('gedanke')} />] : []),
      ...(inArbeit ? [los('pruefen', 'Prüfen lassen', 'gedanken prüfen')] : []),
    ] },
    { titel: 'Sitzung', knoepfe: [
      los('zusammenfassung', 'Zusammenfassung', 'zusammenfassung'),
      // Aus dem Menue nie mit /clear: ein Klick soll den Verlauf nicht leeren.
      los('uebergabe', 'Übergabe schreiben', 'übergabe nur'),
      los('abschluss', 'Abschluss', 'abschluss'),
      los('kosten', 'Kosten', 'kosten'),
      los('hilfe', 'Alle Befehle', 'hilfe'),
    ] },
  ].filter(x => x.knoepfe.length > 0)

  // Tabellen (Kosten, Befehle) brauchen feste Zeichenbreite.
  const fest = ansicht.titel === 'Kosten' || ansicht.titel === 'Alle Befehle'
  return (
    <Box key="menue" flexDirection="column" marginBottom={1}>
      {gruppen.map(x => (
        <Box key={`menue-gruppe-${x.titel}`} flexDirection="row" flexWrap="wrap" alignItems="center" gap={1}>
          <Text dimColor>{x.titel}:</Text>
          {x.knoepfe}
        </Box>
      ))}
      {(ansicht.art === 'neu' || ansicht.art === 'gedanke') && 'Input' in els && (
        <Box key="menue-feld" flexDirection="column">
          <els.Input
            key={`menue-text-${ansicht.art}`}
            label={ansicht.art === 'neu' ? 'Neuer Punkt: ' : 'Gedanke: '}
            placeholder={ansicht.art === 'neu' ? 'was du nicht vergessen willst' : 'Einfall für später, Claude reagiert nicht darauf'}
            submitLabel="anlegen"
            autoFocus
            onSubmit={(text: string) => {
              if (text.trim() === '') return
              void menueBefehl($, ansicht.art === 'neu' ? 'Neuer Punkt' : 'Gedanke', `${ansicht.art} ${text.trim()}`)
            }}
          />
          <Button key="menue-abbrechen" label="Abbrechen" onPress={zu} />
        </Box>
      )}
      {ansicht.art === 'leeren' && (
        <Box key="menue-rueckfrage" flexDirection="row" flexWrap="wrap" alignItems="center" gap={1}>
          <Text color="red">{offen.length === 1 ? 'Den offenen Punkt schließen?' : `Alle ${offen.length} offenen Punkte schließen, auch die anderer Sitzungen?`}</Text>
          <Button key="menue-leeren-ja" label="Ja, leeren" onPress={() => void menueBefehl($, 'Liste leeren', 'leeren ja')} />
          <Button key="menue-leeren-nein" label="Nein" onPress={zu} />
        </Box>
      )}
      {ansicht.art === 'text' && (
        <Box key="menue-ergebnis" flexDirection="column" borderStyle="round" paddingX={1}>
          <Text bold>{ansicht.titel}</Text>
          <Markdown key="menue-ergebnis-text" text={fest ? `\`\`\`text\n${ansicht.text}\n\`\`\`` : ansicht.text} />
          <Button key="menue-zu" label="Schließen" onPress={zu} />
        </Box>
      )}
    </Box>
  )
}
