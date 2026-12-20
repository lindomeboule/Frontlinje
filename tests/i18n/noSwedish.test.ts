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
  it('matches whole words only', () => {
    expect(findSwedish('"Cancel"')).toEqual([])
    expect(findSwedish('const spelare = 1; const second = 2;')).toEqual([])
  })
})

describe('repo text', () => {
  const found = scanRepo()

  it('everyScannedFileIsEnglishUnlessListed', () => {
    const unlisted = [...found.entries()]
      .filter(([path]) => !STILL_SWEDISH.includes(path))
      .map(([path, hits]) => `${path}:${hits[0].line}  ${hits[0].text}  (${hits.length} line${hits.length === 1 ? '' : 's'})`)
    expect(unlisted, 'Swedish text in files not listed in STILL_SWEDISH (first hit shown):').toEqual([])
  })

  it('listedFilesStillNeedIt', () => {
    const stale = STILL_SWEDISH.filter(path => !found.has(path))
    expect(stale, `No Swedish left in these files; remove them from STILL_SWEDISH:\n${stale.join('\n')}`).toEqual([])
  })
})
