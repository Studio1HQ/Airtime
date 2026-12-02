import { speakerName, type Leaderboard } from './leaderboard'

/**
 * Two short prompts instead of one long one. In testing, LFM2.5-350M wrote a good summary and a
 * clean list of next steps when each was its own request, and drifted when asked for both at once.
 * The transcript goes inside <transcript> tags so the model treats it as a document to read.
 */
export interface ChatPrompt {
  system: string
  user: string
}

export interface TranscriptText {
  text: string
  /** True when the transcript was cut to fit the word budget. */
  truncated: boolean
  words: number
}

export function transcriptText(board: Leaderboard, maxWords: number): TranscriptText {
  const lines: string[] = []
  let words = 0
  let truncated = false
  for (const turn of board.turns) {
    if (turn.text.length === 0) continue
    const turnWords = turn.text.split(/\s+/)
    if (words + turnWords.length > maxWords) {
      const remaining = maxWords - words
      if (remaining > 0) lines.push(`${speakerName(turn.speaker)}: ${turnWords.slice(0, remaining).join(' ')}`)
      words = maxWords
      truncated = true
      break
    }
    lines.push(`${speakerName(turn.speaker)}: ${turn.text}`)
    words += turnWords.length
  }
  return { text: lines.join('\n'), truncated, words }
}

export function summaryPrompt(transcript: string): ChatPrompt {
  return {
    system: 'You write short meeting summaries.',
    user: `Summarize this conversation in two sentences.\n\n<transcript>\n${transcript}\n</transcript>`,
  }
}

export function nextStepsPrompt(transcript: string): ChatPrompt {
  return {
    system: 'You extract action items from meeting transcripts.',
    user: `What did people agree to do next? Reply with a short bulleted list, one task per line, starting with "- ".\n\n<transcript>\n${transcript}\n</transcript>`,
  }
}

export interface ParsedRecap {
  summary: string
  actions: string[]
}

/** Reads the "- task" lines from the next-steps answer. */
export function parseNextSteps(text: string): string[] {
  const steps: string[] = []
  for (const line of text.split('\n')) {
    const match = /^\s*[-*•]\s*(.+?)\s*$/.exec(line)
    const step = match?.[1]
    if (step === undefined || step.toLowerCase() === 'none') continue
    if (steps.includes(step) === false) steps.push(step)
  }
  return steps.slice(0, 5)
}
