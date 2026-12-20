import { describe, expect, test } from 'claude-code/testing'

import { abschlussBitte, abschlussMarke, abschlussUrteil, istAbschlussBitte, istMaschinenEingabe, kommando } from '../hooks/logik'

const gut = { marke: { bereit: true, grund: '' }, agenten: [], schritte: [], dateien: 0, commits: 0, ungesendet: 0, offen: 0 }
const ok = { ok: true, text: '' }

describe('/offen abschluss', () => {
  test('der Befehl in allen Schreibweisen', async () => {
    for (const t of ['abschluss', 'Abschluss', 'abschließen', 'abschliessen']) expect(kommando(t)).toEqual({ art: 'abschluss' })
  })

  test('die Bitte gilt als Maschinen-Eingabe und nennt den Stand', async () => {
    const t = abschlussBitte({ punkte: [], plaene: ['P7 Kern 1/4'], schritte: [], agenten: ['Tests lesen'] })
    expect(istMaschinenEingabe(t)).toBe(true)
    expect(istAbschlussBitte(t)).toBe(true)
    expect(istAbschlussBitte('Automatische Klärung der offenen Punkte: …')).toBe(false)
    expect(t).toContain('Pläne: P7 Kern 1/4')
    expect(t).toContain('Laufende Agenten: Tests lesen')
    expect(t).toContain('Offene Punkte: keine')
  })

  test('die Schlusszeile: die letzte gilt, Fließtext zählt nicht', async () => {
    expect(abschlussMarke('Fertig.\nsitzung bereit')).toEqual({ bereit: true, grund: '' })
    expect(abschlussMarke('**Sitzung bereit**')).toEqual({ bereit: true, grund: '' })
    expect(abschlussMarke('sitzung bereit\nsitzung offen: Build läuft noch')).toEqual({ bereit: false, grund: 'Build läuft noch' })
    expect(abschlussMarke('Die Sitzung bereit zu machen dauert.')).toBeNull()
    expect(abschlussMarke('Alles erledigt.')).toBeNull()
  })

  test('Urteil: gesichert, Hinweis auf git, noch offen', async () => {
    expect(abschlussUrteil(gut, ok).stand).toBe('gesichert')
    // kein git: nichts zu melden
    expect(abschlussUrteil({ ...gut, dateien: null, commits: null }, ok).stand).toBe('gesichert')
    const h = abschlussUrteil({ ...gut, dateien: 1, commits: 2, offen: 3, schritte: ['P7.2 Prüfen'] }, ok)
    expect(h.stand).toBe('hinweis')
    expect(h.zeilen[0]).toBe('Nur auf diesem Rechner: 1 Datei nicht committet, 2 Commits nicht gepusht.')
    expect(h.zeilen[1]).toBe('Geht in die nächste Sitzung mit: 3 offene Punkte · angefangen: P7.2 Prüfen.')
    expect(abschlussUrteil({ ...gut, marke: null }, null).stand).toBe('offen')
    expect(abschlussUrteil({ ...gut, agenten: ['Suche'] }, null).zeilen[0]).toBe('1 Agent läuft noch: Suche.')
    expect(abschlussUrteil({ ...gut, ungesendet: 1 }, null).stand).toBe('offen')
    expect(abschlussUrteil(gut, { ok: false, text: 'Übergabe nicht gespeichert' }).stand).toBe('offen')
  })
})
