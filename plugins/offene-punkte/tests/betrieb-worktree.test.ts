// Ablageort: ein git-Worktree und ein Unterordner des Repos teilen den Ordner des Hauptrepos; ohne git der alte Rückfall
import type { On } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'

import { ablageText, hauptRepoAus, istVorabOrdner } from '../hooks/logik'
import type { Eng } from './helfer'
import { befehl, pfad } from './helfer'

const T = new Date(2026, 11, 8, 10, 12).getTime()

type Git = { common: string | null; ohnePathFormat?: boolean }

/** root: Startordner der Sitzung; gitDatei: .git dort ist eine Datei (Worktree), sonst fehlt es (Unterordner). */
function welt(on: On, root: string | { pfad: string }, git: Git, istRepo = false) {
  // Als Objekt: der Startordner kann sich während des Tests ändern (Umzug einer vorab gestarteten Sitzung).
  const wo = () => (typeof root === 'string' ? root : root.pfad)
  const dateien = new Map<string, string>()
  const befehle: string[][] = []
  on('ui.status', () => ({ value: undefined }) as never)
  on('ui.log', () => ({ value: undefined }) as never)
  on('ui.toast', () => ({ value: {} }) as never)
  on('ui.open', () => ({ value: { isPlaced: false } }) as never)
  on('command.register', () => ({ value: {} }) as never)
  on('prompt.context', (_, e) => ({ blocks: e.blocks }) as never)
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('session.start', (_, e) => ({ cwd: e.cwd }) as never)
  on('session.root', () => ({ value: wo() }) as never)
  on('session.id', () => ({ value: 'A' }) as never)
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/x' : undefined }) as never)
  on('fs.exists', (_, e) => ({ value: dateien.has(pfad(e.path)) || /\/offene-punkte$/.test(pfad(e.path)) }) as never)
  on('fs.stat', (_, e) => {
    const p = pfad(e.path)
    if (istRepo && p === `${wo()}/.git`) return { value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false } } as never
    if (!istRepo && git.common !== null && p === `${wo()}/.git` && wo().includes('wt')) return { value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false } } as never
    throw new Error('ENOENT')
  })
  on('fs.read', (_, e) => {
    const t = dateien.get(pfad(e.path))
    if (t === undefined) throw new Error('ENOENT')
    return { value: t } as never
  })
  on('fs.write', (_, e) => {
    dateien.set(pfad(e.path), e.text)
    return { value: undefined } as never
  })
  on('fs.list', () => ({ value: [] }) as never)
  on('process.run', (_, e) => {
    const argv = [...e.argv]
    befehle.push(argv)
    if (argv[0] === 'git' && argv.includes('--git-common-dir')) {
      if (git.common === null || (git.ohnePathFormat === true && argv.includes('--path-format=absolute'))) return { value: { exitCode: 129, stdout: '', stderr: 'usage' } } as never
      return { value: { exitCode: 0, stdout: `${git.common}\n`, stderr: '' } } as never
    }
    if (argv[0] === 'mv') {
      const von = dateien.get(pfad(argv[2] ?? ''))
      if (von !== undefined) {
        dateien.set(pfad(argv[3] ?? ''), von)
        dateien.delete(pfad(argv[2] ?? ''))
      }
    }
    return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
  })
  return { dateien, befehle }
}

const start = ($: Eng) => $.session.start({ cwd: '/x', surface: 'terminal', isInteractive: true } as never)

const lege = async ($: Eng, on: On) => {
  const uhr = mock.clock(on, { now: T })
  await start($)
  await uhr.settle()
  await befehl($, 'neu Ein Punkt')
  await uhr.settle()
}

describe('hauptRepoAus', () => {
  test('absolute, relative, Windows-Pfade und Ausreißer', () => {
    expect(hauptRepoAus('/home/m/proj/.git\n', '/home/m/proj/wt1')).toBe('/home/m/proj')
    expect(hauptRepoAus('C:\\proj\\.git\r\n', 'C:\\proj\\wt1')).toBe('C:/proj')
    expect(hauptRepoAus('../.git', '/home/m/proj/sub')).toBe('/home/m/proj')
    expect(hauptRepoAus('../../.git', '/home/m/proj/sub')).toBe('/home/m')
    expect(hauptRepoAus('', '/p')).toBeNull()
    // Submodul und bares Repo: kein gewöhnliches <repo>/.git
    expect(hauptRepoAus('/home/m/proj/.git/modules/lib', '/home/m/proj/lib')).toBeNull()
    expect(hauptRepoAus('/srv/git/proj.git', '/srv/git/wt')).toBeNull()
  })
})

test('Worktree: die Sitzung nimmt den Ordner des Hauptrepos und trägt die Ausnahme dort ein, nicht im Worktree', async ($, on) => {
  const w = welt(on, '/home/m/proj-wt1', { common: '/home/m/proj/.git' })
  await lege($, on)
  expect([...w.dateien.keys()].some(k => k.startsWith('/home/m/proj/offene-punkte/offen.md'))).toBe(true)
  expect(w.dateien.get('/home/m/proj/.git/info/exclude')).toContain('/offene-punkte/')
  expect([...w.dateien.keys()].some(k => k.startsWith('/home/m/proj-wt1/'))).toBe(false)
  expect([...w.dateien.keys()].some(k => k.startsWith('/home/x/.claude/offene-punkte'))).toBe(false)
})

test('Unterordner des Repos: dasselbe, auch wenn git die Option --path-format nicht kennt (relative Ausgabe)', async ($, on) => {
  const w = welt(on, '/home/m/proj/sub/tief', { common: '../../.git', ohnePathFormat: true })
  await lege($, on)
  expect([...w.dateien.keys()].some(k => k.startsWith('/home/m/proj/offene-punkte/offen.md'))).toBe(true)
  expect(w.dateien.get('/home/m/proj/.git/info/exclude')).toContain('/offene-punkte/')
  expect(w.befehle.filter(b => b.includes('--git-common-dir'))).toHaveLength(2)
})

test('Ohne git oder ohne Repo: der alte Rückfall unter ~/.claude/offene-punkte, nichts bricht', async ($, on) => {
  const w = welt(on, '/home/m/nirgends', { common: null })
  await lege($, on)
  expect([...w.dateien.keys()].some(k => k.startsWith('/home/x/.claude/offene-punkte/home-m-nirgends/offen.md'))).toBe(true)
})

test('Hauptrepo selbst (.git ist ein Ordner): unverändert, git wird nicht gefragt', async ($, on) => {
  const w = welt(on, '/home/m/proj', { common: '/anderswo/.git' }, true)
  await lege($, on)
  expect([...w.dateien.keys()].some(k => k.startsWith('/home/m/proj/offene-punkte/offen.md'))).toBe(true)
  expect(w.befehle.some(b => b.includes('--git-common-dir'))).toBe(false)
})

describe('vorab gestartete Sitzung der Desktop-App', () => {
  test('istVorabOrdner', () => {
    expect(istVorabOrdner('C:\\Users\\x\\.claude\\spares\\spare-KGNgPi')).toBe(true)
    expect(istVorabOrdner('/home/x/.claude/spares/spare-1')).toBe(true)
    expect(istVorabOrdner('/home/x/.claude')).toBe(false)
    expect(istVorabOrdner('/home/x/spares/spare-1')).toBe(false)
  })

  test('im spare-Ordner entsteht nichts; nach dem Umzug kommen Liste, Überblick und Lebenszeichen', async ($, on) => {
    const ort = { pfad: '/home/x/.claude/spares/spare-1' }
    const w = welt(on, ort, { common: null })
    on('prompt.submit', (_, e) => ({ text: e.text, context: e.context }) as never)
    const projekt = '/home/x/.claude/offene-punkte/home-m-proj'
    w.dateien.set(`${projekt}/offen.md`, ablageText({
      punkte: [{ id: 'a', nr: 4, titel: 'Alt', frage: 'Alt?', info: '', art: 'entscheidung', anleitung: '', optionen: [], status: 'offen', zurueckgestellt: 0, erstellt: T - 1000, sitzung: 'weg' }],
      ueberblick: '- **Ziel:** Umzug', ueberblickVom: T - 1000, hoechsteNr: 4,
    }, T - 1000))
    const uhr = mock.clock(on, { now: T })
    await start($)
    await uhr.settle()
    expect([...w.dateien.keys()]).toEqual([`${projekt}/offen.md`])

    ort.pfad = '/home/m/proj'
    const r = (await $.prompt.submit({ text: 'Hallo', origin: { kind: 'composer' } } as never)) as { context?: string[] }
    await uhr.settle()
    expect((r.context ?? []).join('\n')).toContain('#4 Alt')
    expect(w.dateien.has(`${projekt}/.sitzungen/A`)).toBe(true)
    expect([...w.dateien.keys()].some(k => k.includes('spare'))).toBe(false)
    expect(await befehl($, '')).toContain('**Ziel:** Umzug')
  })

  test('erster Schritt nach dem Umzug ist ein Befehl: der Überblick des Projekts bleibt erhalten', async ($, on) => {
    const ort = { pfad: '/home/x/.claude/spares/spare-1' }
    const w = welt(on, ort, { common: null })
    const datei = '/home/x/.claude/offene-punkte/home-m-proj/offen.md'
    w.dateien.set(datei, ablageText({ punkte: [], ueberblick: '- **Ziel:** Umzug', ueberblickVom: T - 1000, hoechsteNr: 4 }, T - 1000))
    const uhr = mock.clock(on, { now: T })
    await start($)
    await uhr.settle()
    ort.pfad = '/home/m/proj'
    await befehl($, 'neu Ein Punkt')
    await uhr.settle()
    expect(w.dateien.get(datei)).toContain('**Ziel:** Umzug')
    expect(w.dateien.get(datei)).toContain('### 5. Ein Punkt')
  })
})
