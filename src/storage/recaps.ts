import { MMKV } from 'nitro-mmkv'
import type { Leaderboard } from '../features/recap/leaderboard'
import type { ParsedRecap } from '../features/recap/prompt'

export interface SavedRecap {
  id: string
  createdAt: number
  title: string
  durationSeconds: number
  leaderboard: Leaderboard
  recap: ParsedRecap
  recapText: string
  languageModel: string
  timings: { diarizeMs: number; transcribeMs: number; summarizeMs: number; totalMs: number }
  firstTokenMs: number
  tokensPerSecond: number
}

const store = new MMKV({ id: 'recaps' })

export function saveRecap(recap: SavedRecap): void {
  store.set(recap.id, JSON.stringify(recap))
}

export function getRecap(id: string): SavedRecap | undefined {
  const raw = store.getString(id)
  if (raw === undefined) return undefined
  try {
    return JSON.parse(raw) as SavedRecap
  } catch {
    // One unreadable entry shouldn't take the whole history down.
    return undefined
  }
}

export function listRecaps(): SavedRecap[] {
  const recaps: SavedRecap[] = []
  for (const key of store.getAllKeys()) {
    const recap = getRecap(key)
    if (recap !== undefined) recaps.push(recap)
  }
  return recaps.sort((a, b) => b.createdAt - a.createdAt)
}

export function deleteRecap(id: string): void {
  store.remove(id)
}

export function newRecapId(now = Date.now()): string {
  return `${now.toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`
}
