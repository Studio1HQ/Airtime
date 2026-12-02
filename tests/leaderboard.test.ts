import { describe, expect, test } from 'bun:test'
import { buildLeaderboard, buildTurns, formatDuration } from '../src/features/recap/leaderboard'

describe('buildTurns', () => {
  test('merges one speaker’s segments across short pauses', () => {
    const turns = buildTurns([
      { start: 0, end: 2, speaker: 0, text: 'hello' },
      { start: 2.3, end: 4, speaker: 0, text: 'there' },
      { start: 5, end: 7, speaker: 1, text: 'hi' },
    ])
    expect(turns).toHaveLength(2)
    expect(turns[0]).toMatchObject({ speaker: 0, start: 0, end: 4, text: 'hello there', interrupted: false })
  })

  test('marks a turn that starts before the previous speaker stops', () => {
    const turns = buildTurns([
      { start: 0, end: 5, speaker: 0 },
      { start: 4.5, end: 8, speaker: 1 },
    ])
    expect(turns[1]?.interrupted).toBe(true)
  })

  test('a tiny overlap is not an interruption', () => {
    const turns = buildTurns([
      { start: 0, end: 5, speaker: 0 },
      { start: 4.9, end: 8, speaker: 1 },
    ])
    expect(turns[1]?.interrupted).toBe(false)
  })

  test('ignores empty or reversed segments', () => {
    expect(buildTurns([{ start: 3, end: 3, speaker: 0 }, { start: 5, end: 4, speaker: 1 }])).toHaveLength(0)
  })
})

describe('buildLeaderboard', () => {
  test('ranks speakers by talk time and computes shares', () => {
    const board = buildLeaderboard(
      [
        { start: 0, end: 30, speaker: 0, text: 'a b c' },
        { start: 31, end: 41, speaker: 1, text: 'd e' },
        { start: 40, end: 60, speaker: 0, text: 'f' },
      ],
      60,
    )
    expect(board.speakers.map((s) => s.speaker)).toEqual([0, 1])
    expect(board.speakers[0]?.talkSeconds).toBe(50)
    expect(board.speakers[0]?.share).toBeCloseTo(50 / 60)
    expect(board.speakers[0]?.interruptions).toBe(1)
    expect(board.speakers[0]?.words).toBe(4)
    expect(board.speakers[0]?.longestTurnSeconds).toBe(30)
  })

  test('handles silence', () => {
    const board = buildLeaderboard([], 12)
    expect(board.speakers).toEqual([])
    expect(board.durationSeconds).toBe(12)
  })
})

test('formatDuration', () => {
  expect(formatDuration(0)).toBe('0:00')
  expect(formatDuration(65.4)).toBe('1:05')
  expect(formatDuration(600)).toBe('10:00')
})
