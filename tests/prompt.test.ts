import { describe, expect, test } from 'bun:test'
import { buildLeaderboard } from '../src/features/recap/leaderboard'
import { cleanSummary, nextStepsPrompt, parseNextSteps, summaryPrompt, transcriptText } from '../src/features/recap/prompt'

const board = buildLeaderboard(
  [
    { start: 0, end: 10, speaker: 0, text: 'we should ship the beta on friday' },
    { start: 11, end: 20, speaker: 1, text: 'only if the crash on older phones is fixed' },
  ],
  20,
)

describe('transcriptText', () => {
  test('writes one line per turn with the speaker name', () => {
    const transcript = transcriptText(board, 1000)
    expect(transcript.text).toBe('Speaker 1: we should ship the beta on friday\nSpeaker 2: only if the crash on older phones is fixed')
    expect(transcript.words).toBe(16)
    expect(transcript.truncated).toBe(false)
  })

  test('cuts at the word budget', () => {
    const transcript = transcriptText(board, 10)
    expect(transcript.truncated).toBe(true)
    expect(transcript.words).toBe(10)
    expect(transcript.text.endsWith('Speaker 2: only if the')).toBe(true)
  })
})

test('prompts wrap the transcript in tags', () => {
  expect(summaryPrompt('Speaker 1: hi').user).toContain('<transcript>\nSpeaker 1: hi\n</transcript>')
  expect(nextStepsPrompt('Speaker 1: hi').user).toContain('<transcript>\nSpeaker 1: hi\n</transcript>')
})

describe('parseNextSteps', () => {
  test('reads bullet lines and removes duplicates', () => {
    expect(parseNextSteps('- Borrow the test phone  \n- Run five recordings\n- Run five recordings')).toEqual([
      'Borrow the test phone',
      'Run five recordings',
    ])
  })

  test('ignores prose and "none"', () => {
    expect(parseNextSteps('Here are the steps:\n- none')).toEqual([])
  })
})

describe('cleanSummary', () => {
  test('drops lead-ins and keeps two sentences', () => {
    expect(cleanSummary('Meetings summary: They met. They planned a test. Then more.')).toBe('They met. They planned a test.')
    expect(cleanSummary('Here are the two summaries:\n\n1. The team met. They agreed.')).toBe('The team met. They agreed.')
  })

  test('keeps text without sentence punctuation', () => {
    expect(cleanSummary('They talked about lunch')).toBe('They talked about lunch')
  })
})
