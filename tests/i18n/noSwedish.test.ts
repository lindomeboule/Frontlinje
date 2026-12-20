import { describe, expect, it } from 'vitest'
import { findSwedish, scanRepo, STILL_SWEDISH } from './swedishScan'

describe('findSwedish', () => {
  it('flags a Swedish word without å/ä/ö', () => {
    expect(findSwedish('const a = "Avbryt";')).toHaveLength(1)
  })
  it('flags å/ä/ö', () => {
    expect(findSwedish('const a = "Stäng";')).toHaveLength(1)
  })
  it('ignores line comments', () => {
    expect(findSwedish('// Stäng\nconst a = 1;')).toEqual([])
    expect(findSwedish('const a = 1; // och så vidare')).toEqual([])
  })
  it('ignores block and multi-line JSDoc comments', () => {
    expect(findSwedish('/* Stäng */ const a = 1;')).toEqual([])
    expect(findSwedish('/**\n * Spela upp och välj\n */\nconst a = 1;')).toEqual([])
  })
  it('keeps line numbers across stripped comments', () => {
    expect(findSwedish('/**\n * x\n */\nconst a = "inte";')).toEqual(['const a = "inte";'])
  })
  it('does not treat a URL as a comment', () => {
    expect(findSwedish('const u = "https://example.com"; const a = "Avbryt";')).toHaveLength(1)
  })
  it('flags the wider word list', () => {
    expect(findSwedish("'I strid'")).toHaveLength(1)
    expect(findSwedish("'Din armé'")).toHaveLength(1)
  })
  it('leaves English words and names alone', () => {
    expect(findSwedish("'Cancel'")).toEqual([])
    expect(findSwedish("'Fred'")).toEqual([])
    expect(findSwedish("'Your army'")).toEqual([])
  })
  it('the allowlist exempts only its file and text', () => {
    const line = "m = new RegExp(`^/m/${CODE}/(?:play|spela)$`)"
    expect(findSwedish(line, 'src/net/routes.ts')).toEqual([])
    expect(findSwedish(line, 'src/other.ts')).toHaveLength(1)
    expect(findSwedish(line)).toHaveLength(1)
    expect(findSwedish(line + "\nconst a = 'spela'", 'src/net/routes.ts')).toHaveLength(1)
  })
  it('matches whole words only', () => {
    expect(findSwedish('"Cancel"')).toEqual([])
    expect(findSwedish('const spelare = 1; const second = 2;')).toEqual([])
  })
})

describe('repo text', () => {
  const { hits: found, scanned } = scanRepo()

  it('scans a plausible set of files', () => {
    expect(scanned.length).toBeGreaterThanOrEqual(60)
    for (const f of ['src/game/App.tsx', 'server/app.ts', 'public/sw.js', 'index.html', 'public/manifest.webmanifest', 'src/world/worldData.json'])
      expect(scanned).toContain(f)
  })

  it('STILL_SWEDISH has no duplicates', () => {
    expect(STILL_SWEDISH.filter((p, i) => STILL_SWEDISH.indexOf(p) !== i)).toEqual([])
  })

  it('everyScannedFileIsEnglishUnlessListed', () => {
    const unlisted = [...found.entries()]
      .filter(([path]) => !STILL_SWEDISH.includes(path))
      .map(([path, hits]) => `${path}: ${hits.slice(0, 3).map(h => (h.line ? `${h.line}: ` : '') + h.text).join(' | ')}  (${hits.length} hit${hits.length === 1 ? '' : 's'})`)
    expect(unlisted, 'Swedish text in files not listed in STILL_SWEDISH (up to 3 hits shown):').toEqual([])
  })

  it('listedFilesStillNeedIt', () => {
    const stale = STILL_SWEDISH.filter(path => !found.has(path))
    expect(stale, `No Swedish left in these files; remove them from STILL_SWEDISH:\n${stale.join('\n')}`).toEqual([])
  })
})

describe('the screen words the first list missed', () => {
  it('flags Swedish screen words without å/ä/ö', () => {
    for (const w of ['Meny', 'PAUSAT', 'Nytt spel', 'Tillbaka', 'Starta tiden', 'Till startsidan', 'Din armé', 'Ingen'])
      expect(findSwedish(`const a = "${w}";`), w).toHaveLength(1);
  });
  it('leaves their English look-alikes alone', () => {
    for (const w of ['Menu', 'PAUSED', 'New game', 'Back', 'Start the match', 'Your army', 'Match 4', 'Keep playing'])
      expect(findSwedish(`const a = "${w}";`), w).toEqual([]);
  });
});
