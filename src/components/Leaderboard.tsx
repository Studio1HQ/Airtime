import { Text, View } from 'nitro-ui-renderer'
import { formatDuration, speakerName, type SpeakerStats } from '../features/recap/leaderboard'
import { colors, spacing, speakerColor } from '../theme'
import { ProgressBar } from './ProgressBar'
import { SpeakerAvatar } from './SpeakerAvatar'

export function Leaderboard({ speakers }: { speakers: readonly SpeakerStats[] }) {
  return (
    <View layout={{ gap: spacing.lg }}>
      {speakers.map((speaker) => (
        <View key={speaker.speaker} layout={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
          <SpeakerAvatar speaker={speaker.speaker} />
          <View layout={{ flex: 1, gap: 6 }}>
            <View layout={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text fontWeight="semibold" color={colors.text}>{speakerName(speaker.speaker)}</Text>
              <Text fontWeight="semibold" color={speakerColor(speaker.speaker)}>{`${Math.round(speaker.share * 100)}%`}</Text>
            </View>
            <ProgressBar fraction={speaker.share} color={speakerColor(speaker.speaker)} />
            <Text fontSize={13} color={colors.textMuted}>
              {`${formatDuration(speaker.talkSeconds)} talking · ${plural(speaker.turns, 'turn')} · ${plural(speaker.interruptions, 'interruption')}`}
            </Text>
          </View>
        </View>
      ))}
    </View>
  )
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}
