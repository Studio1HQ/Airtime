import { View } from 'nitro-ui-renderer'
import type { Turn } from '../features/recap/leaderboard'
import { colors, radius, speakerColor } from '../theme'

/** One row of colored blocks: who held the floor across the recording. */
export function SpeakerTimeline({ turns, durationSeconds }: { turns: readonly Turn[]; durationSeconds: number }) {
  const total = Math.max(durationSeconds, 0.001)
  return (
    <View layout={{ height: 36, overflow: 'hidden' }} style={{ background: colors.surfaceMuted, cornerRadius: radius.sm }}>
      {turns.map((turn, index) => (
        <View
          key={`${index}-${turn.start}`}
          layout={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: `${(turn.start / total) * 100}%`,
            width: `${(Math.max(turn.end - turn.start, 0) / total) * 100}%`,
          }}
          style={{ background: speakerColor(turn.speaker), opacity: 0.9 }}
        />
      ))}
    </View>
  )
}
