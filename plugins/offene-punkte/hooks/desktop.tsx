// Zeichnungen nur fuer die Claude-App: das Widget (kleine Form des Pane) und die Planbalken
import type { EngineInterface } from 'claude-code'
import type { Abschluss, Punkt } from '../types'
import type { PlanKurzFassung } from './logik'
import { kopf, schlussFarbe, schlussTitel } from './oberflaeche'

type Els = ReturnType<EngineInterface['ui']['resolve']>

/** `nrn`: die Pläne, an denen diese Sitzung weiterarbeiten kann. */
export type PlanWeiter = { nrn: readonly number[]; tun: (nr: number) => void }

/** Ein Balken je Plan, darunter der Schritt, der dran ist, und der Knopf zum Weiterarbeiten. */
export function planBalken(els: Els, plaene: readonly PlanKurzFassung[], mitSchritt: boolean, weiter: PlanWeiter) {
  const { Box, Button, Text } = els
  if (!('Progress' in els)) return []
  return plaene.map(p => (
    <Box key={`balken-${p.nr}`} flexDirection="column">
      <els.Progress
        label={`P${p.nr} ${p.titel}${p.zustand === 'ruht' ? ' (ruht)' : ''}`}
        value={p.fertig}
        max={Math.max(1, p.gesamt)}
        valueText={`${p.fertig} von ${p.gesamt}`}
      />
      {mitSchritt && p.dran !== '' && <Text dimColor wrap="wrap">Dran: {p.dran}</Text>}
      {weiter.nrn.includes(p.nr) && (
        <Box key={`weiter-${p.nr}-zeile`} flexDirection="row" justifyContent="flex-end">
          <Button key={`weiter-${p.nr}`} label="Weiterarbeiten" onPress={() => weiter.tun(p.nr)} />
        </Box>
      )}
    </Box>
  ))
}

/** Auf einen Blick. Einziger Knopf ist „Weiterarbeiten“: Klicks kommen im Widget laut Engine nicht sicher an, im Pane steht er auch. */
export function widget(els: Els, dran: readonly Punkt[], ruhend: number, plaene: readonly PlanKurzFassung[], schluss: Abschluss | null, weiter: PlanWeiter) {
  const { Box, Text } = els
  const erster = dran[0]
  const aktiv = plaene.filter(p => p.zustand === 'aktiv').slice(0, 2)
  return (
    <Box flexDirection="column" gap={1}>
      {schluss !== null && <Text key="abschluss" color={schlussFarbe(schluss)} bold wrap="wrap">{schlussTitel(schluss)}</Text>}
      <Text>
        <Text bold>{dran.length === 0 ? 'Nichts offen' : `${dran.length} offen`}</Text>
        <Text dimColor>{ruhend > 0 ? ` · ${ruhend} zurückgelegt` : ''}</Text>
      </Text>
      {erster !== undefined && (
        <Box key="erster" flexDirection="column">
          <Text color={kopf(erster).farbe}>{kopf(erster).zeichen}{erster.nr !== undefined ? ` #${erster.nr}` : ''}</Text>
          <Text bold wrap="wrap">{erster.titel}</Text>
        </Box>
      )}
      {planBalken(els, aktiv, false, weiter)}
    </Box>
  )
}
