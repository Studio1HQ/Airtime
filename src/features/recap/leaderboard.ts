/** A stretch of speech from diarization, with optional transcript text. */
export interface Segment {
  start: number
  end: number
  speaker: number
  text?: string
}

/** Consecutive segments from one speaker, merged. */
export interface Turn {
  speaker: number
  start: number
  end: number
  text: string
  /** True when this turn started before the previous speaker finished. */
  interrupted: boolean
}

export interface SpeakerStats {
  speaker: number
  talkSeconds: number
  /** Share of all speaking time, 0 to 1. */
  share: number
  turns: number
  longestTurnSeconds: number
  interruptions: number
  words: number
}

export interface Leaderboard {
  durationSeconds: number
  speakers: SpeakerStats[]
  turns: Turn[]
}

/** Gaps shorter than this between one speaker's segments still count as one turn. */
export const TURN_MERGE_GAP_SECONDS = 0.6
/** A new speaker starting this soon before the previous one stops counts as an interruption. */
export const INTERRUPTION_OVERLAP_SECONDS = 0.2

export function buildTurns(segments: readonly Segment[]): Turn[] {
  const sorted = [...segments]
    .filter((segment) => segment.end > segment.start)
    .sort((a, b) => a.start - b.start)

  const turns: Turn[] = []
  for (const segment of sorted) {
    const text = segment.text?.trim() ?? ''
    const last = turns[turns.length - 1]
    if (last !== undefined && last.speaker === segment.speaker && segment.start - last.end <= TURN_MERGE_GAP_SECONDS) {
      last.end = Math.max(last.end, segment.end)
      last.text = joinText(last.text, text)
      continue
    }
    const interrupted =
      last !== undefined && last.speaker !== segment.speaker && last.end - segment.start >= INTERRUPTION_OVERLAP_SECONDS
    turns.push({ speaker: segment.speaker, start: segment.start, end: segment.end, text, interrupted })
  }
  return turns
}

export function buildLeaderboard(segments: readonly Segment[], durationSeconds: number): Leaderboard {
  const turns = buildTurns(segments)
  const bySpeaker = new Map<number, SpeakerStats>()

  for (const turn of turns) {
    const stats = bySpeaker.get(turn.speaker) ?? emptyStats(turn.speaker)
    const length = turn.end - turn.start
    stats.talkSeconds += length
    stats.turns += 1
    stats.longestTurnSeconds = Math.max(stats.longestTurnSeconds, length)
    stats.words += countWords(turn.text)
    if (turn.interrupted) stats.interruptions += 1
    bySpeaker.set(turn.speaker, stats)
  }

  const totalTalk = [...bySpeaker.values()].reduce((sum, stats) => sum + stats.talkSeconds, 0)
  const speakers = [...bySpeaker.values()]
    .map((stats) => ({ ...stats, share: totalTalk > 0 ? stats.talkSeconds / totalTalk : 0 }))
    .sort((a, b) => b.talkSeconds - a.talkSeconds || a.speaker - b.speaker)

  return { durationSeconds, speakers, turns }
}

export function speakerName(speaker: number): string {
  return `Speaker ${speaker + 1}`
}

export function formatDuration(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds))
  const minutes = Math.floor(whole / 60)
  const rest = whole % 60
  return `${minutes}:${rest.toString().padStart(2, '0')}`
}

function emptyStats(speaker: number): SpeakerStats {
  return { speaker, talkSeconds: 0, share: 0, turns: 0, longestTurnSeconds: 0, interruptions: 0, words: 0 }
}

function joinText(a: string, b: string): string {
  if (a.length === 0) return b
  if (b.length === 0) return a
  return `${a} ${b}`
}

function countWords(text: string): number {
  const trimmed = text.trim()
  return trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length
}
