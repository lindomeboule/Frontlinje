import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

/**
 * Files that still hold Swedish player-facing text. Repo-relative, forward
 * slashes. Each translation task removes its own files from this list; the
 * last task leaves it empty.
 */
export const STILL_SWEDISH: string[] = [
  'src/game/App.tsx',
  'src/game/MatchApp.tsx',
  'src/game/StartScreen.tsx',
  'src/game/WorldMap.tsx',
  'src/game/clockText.ts',
  'src/game/diplomacy.ts',
  'src/game/lobby/CreateMatch.tsx',
  'src/game/lobby/JoinMatch.tsx',
  'src/game/lobby/LobbyParts.tsx',
  'src/game/lobby/WaitingRoom.tsx',
  'src/game/main.tsx',
  'src/game/mobile/ArmyList.tsx',
  'src/game/mobile/BottomSheet.tsx',
  'src/game/mobile/MobileShell.tsx',
  'src/game/mobile/MobileTopBar.tsx',
  'src/game/mobile/TabBar.tsx',
  'src/game/mobile/rules.ts',
  'src/game/mobile/shell.ts',
  'src/game/paperDay.ts',
  'src/game/rejoin.ts',
  'src/game/scoreText.ts',
  'src/game/text.ts',
  'src/game/ui/ArmyCard.tsx',
  'src/game/ui/AwaySummary.tsx',
  'src/game/ui/CountryPanel.tsx',
  'src/game/ui/EliminatedBanner.tsx',
  'src/game/ui/Inbox.tsx',
  'src/game/ui/Newspaper.tsx',
  'src/game/ui/NoticeButton.tsx',
  'src/game/ui/ProvinceSection.tsx',
  'src/game/ui/ScorePanel.tsx',
  'src/game/ui/TopBar.tsx',
  'src/game/ui/parts.tsx',
  'src/game/words.ts',
]

const SWEDISH_WORDS = [
  'och', 'inte', 'eller', 'avbryt', 'marschera', 'spela', 'välj', 'ansluter',
  'fortsätt', 'armén', 'provinsen', 'pengar', 'kriget', 'freden', 'dagar',
  'startsidan', 'matchen', 'landet',
  'du', 'ditt', 'inga', 'har', 'enheter', 'strid', 'kvar', 'klart', 'av', 'dag',
  'utbyggnad', 'styre', 'ekonomi', 'armé', 'arméer', 'karta', 'tidning', 'nej',
  'skapa', 'skicka', 'namn', 'krig', 'rike',
]

// Whole-word match that also works next to non-ASCII letters.
const WORD_RE = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${SWEDISH_WORDS.join('|')})(?![\\p{L}\\p{N}_])`, 'iu')
const LETTER_RE = /[åäöÅÄÖ]/

/** Swedish kept on purpose: the line of `file` containing `contains` is not a hit. */
export const ALLOWED: { file: string; contains: string }[] = [
  // the old name of the play link; links handed out before must keep working
  { file: 'src/net/routes.ts', contains: '(?:play|spela)' },
]

/**
 * Blanks out `//` and block/JSDoc comments, keeping every newline so line
 * numbers stay valid. A small tokenizer: quotes ' and " end at the line end,
 * backticks span lines, so `https://` inside a string is not a comment.
 * Known blind spots: regex literals containing quotes, `//`, `/*` or
 * backticks (they can open or close a string or comment by mistake), and an
 * unquoted `//` in JSX text (treated as a comment, hiding the rest of the
 * line), or an apostrophe in JSX text followed by `//` on the same line.
 */
export function stripComments(text: string): string {
  let out = ''
  let i = 0
  let quote: string | null = null
  while (i < text.length) {
    const c = text[i]
    const next = text[i + 1]
    if (quote) {
      out += c
      if (c === '\\' && next !== undefined) {
        out += next
        i += 2
        continue
      }
      if (c === quote || (c === '\n' && quote !== '`')) quote = null
      i++
      continue
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c
      out += c
      i++
    } else if (c === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i++
    } else if (c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2)
      const stop = end === -1 ? text.length : end + 2
      for (let k = i; k < stop; k++) if (text[k] === '\n') out += '\n'
      i = stop
    } else {
      out += c
      i++
    }
  }
  return out
}

export interface SwedishHit {
  line: number
  text: string
}

export function scanText(text: string, file?: string): SwedishHit[] {
  const hits: SwedishHit[] = []
  const raw = text.split(/\r?\n/)
  const allowed = ALLOWED.filter(a => a.file === file)
  stripComments(text).split(/\r?\n/).forEach((line, idx) => {
    if (allowed.some(a => raw[idx]?.includes(a.contains))) return
    if (LETTER_RE.test(line) || WORD_RE.test(line)) hits.push({ line: idx + 1, text: line.trim() })
  })
  return hits
}

/** Offending lines (comment text removed) of a source text. */
export function findSwedish(text: string, file?: string): string[] {
  return scanText(text, file).map(h => h.text)
}

const ROOT = join(__dirname, '..', '..')

function rel(abs: string): string {
  return relative(ROOT, abs).split(sep).join('/')
}

function walk(dir: string, accept: (file: string) => boolean, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name)
    if (statSync(abs).isDirectory()) walk(abs, accept, out)
    else if (accept(name)) out.push(abs)
  }
  return out
}

function scanJsonNames(file: string): SwedishHit[] {
  const data = JSON.parse(readFileSync(join(ROOT, file), 'utf8')) as {
    nations: { name: string }[]
    provinces: { name: string }[]
  }
  const names = [...data.nations.map(n => n.name), ...data.provinces.map(p => p.name)]
  const hits: SwedishHit[] = []
  names.forEach((name) => {
    if (LETTER_RE.test(name) || WORD_RE.test(name)) hits.push({ line: 0, text: name })
  })
  return hits
}

/** Every player-facing file with Swedish in it, keyed by repo-relative path. */
export function scanRepo(): { hits: Map<string, SwedishHit[]>; scanned: string[] } {
  const files: string[] = [
    ...walk(join(ROOT, 'src'), n => /\.(ts|tsx)$/.test(n)),
    ...walk(join(ROOT, 'server'), n => n.endsWith('.ts')),
    join(ROOT, 'index.html'),
    join(ROOT, 'public', 'sw.js'),
    join(ROOT, 'public', 'manifest.webmanifest'),
  ]
  const result = new Map<string, SwedishHit[]>()
  const scanned: string[] = []
  for (const abs of files) {
    scanned.push(rel(abs))
    const path = rel(abs)
    const hits = scanText(readFileSync(abs, 'utf8'), path)
    if (hits.length) result.set(path, hits)
  }
  const worldPath = 'src/world/worldData.json'
  scanned.push(worldPath)
  const worldHits = scanJsonNames(worldPath)
  if (worldHits.length) result.set(worldPath, worldHits)
  return { hits: result, scanned }
}
