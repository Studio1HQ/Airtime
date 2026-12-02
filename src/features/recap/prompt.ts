import { speakerName, type Leaderboard } from './leaderboard'

/**
 * Two short prompts instead of one long one. In testing on real transcripts, LFM2.5-350M wrote a
 * good summary and a clean list of next steps when each was its own request, with the transcript
 * first (inside <transcript> tags) and the instruction after it.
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
    user: `<transcript>\n${transcript}\n</transcript>\n\nSummarize the conversation above in two sentences, under 45 words. Reply with the summary only.`,
  }
}

export function nextStepsPrompt(transcript: string): ChatPrompt {
  return {
    system: 'You extract action items from meeting transcripts.',
    user: `<transcript>\n${transcript}\n</transcript>\n\nWhat did people agree to do next? Reply with a short bulleted list of at most three tasks, one per line, starting with "- ".`,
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
  return steps.slice(0, 3)
}

/** Removes lead-ins such as "Summary:" or "Here is the summary:" and keeps at most two sentences. */
export function cleanSummary(text: string): string {
  let cleaned = text.trim().replace(/^(here (is|are)[^:\n]*:|[a-z ]*summary:)\s*/i, '')
  cleaned = cleaned.replace(/^\d+\.\s*/, '').replace(/\s+/g, ' ').trim()
  const sentences = cleaned.match(/[^.!?]+[.!?]+/g)
  if (sentences === null) return cleaned
  return sentences
    .slice(0, 2)
    .map((sentence) => sentence.trim())
    .join(' ')
}
