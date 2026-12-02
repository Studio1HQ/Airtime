import { Text, View } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { Card } from '../components/Card'
import { Icon } from '../components/Icon'
import { Leaderboard } from '../components/Leaderboard'
import { Screen } from '../components/Screen'
import { SpeakerAvatar } from '../components/SpeakerAvatar'
import { SpeakerTimeline } from '../components/SpeakerTimeline'
import { formatDuration, speakerName } from '../features/recap/leaderboard'
import { getRecap } from '../storage/recaps'
import { colors, radius, spacing, speakerColor, speakerSoftColor } from '../theme'
import type { Routes } from './routes'

export function RecapScreen() {
  const { params } = useRoute() as { params: Routes['Recap'] }
  return <RecapView id={params.id} />
}

/** The recap for one saved conversation. Also shown in place when an analysis finishes. */
export function RecapView({ id }: { id: string }) {
  const saved = getRecap(id)

  if (saved === undefined) {
    return (
      <Screen>
        <Text color={colors.textMuted}>This recap was deleted.</Text>
      </Screen>
    )
  }

  const { leaderboard, recap, timings } = saved
  const top = leaderboard.speakers[0]

  return (
    <Screen>
      <View layout={{ marginBottom: spacing.lg, gap: spacing.sm }}>
        <Text fontSize={13} fontWeight="semibold" color={colors.textFaint}>
          {`${saved.title.toUpperCase()} · ${formatDuration(saved.durationSeconds)}`}
        </Text>
        {top === undefined ? (
          <Text fontSize={28} fontWeight="bold" color={colors.text}>No speech found</Text>
        ) : (
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <SpeakerAvatar speaker={top.speaker} size={52} />
            <View layout={{ flex: 1 }}>
              <Text fontSize={40} fontWeight="bold" color={speakerColor(top.speaker)}>
                {`${Math.round(top.share * 100)}%`}
              </Text>
              <Text color={colors.textMuted}>{`${speakerName(top.speaker)} did most of the talking`}</Text>
            </View>
          </View>
        )}
      </View>

      <Card title="Summary">
        <Text color={colors.text} lineHeight={23}>{recap.summary}</Text>
        {recap.actions.length > 0 ? (
          <View layout={{ gap: spacing.sm, marginTop: spacing.xs }}>
            <Text fontSize={15} fontWeight="semibold" color={colors.text}>Next steps</Text>
            {recap.actions.map((action) => (
              <View key={action} layout={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
                <Icon name="checkmark.circle" size={18} color={colors.accent} />
                <Text color={colors.text} layout={{ flex: 1 }}>{action}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </Card>

      <Card title="Who spoke when">
        <SpeakerTimeline turns={leaderboard.turns} durationSeconds={leaderboard.durationSeconds} />
        <View layout={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text fontSize={12} color={colors.textFaint}>0:00</Text>
          <Text fontSize={12} color={colors.textFaint}>{formatDuration(leaderboard.durationSeconds)}</Text>
        </View>
      </Card>

      <Card title="Talk-time leaderboard">
        <Leaderboard speakers={leaderboard.speakers} />
      </Card>

      <Card title="Transcript">
        {leaderboard.turns
          .filter((turn) => turn.text.length > 0)
          .map((turn, index) => (
            <View key={`${index}-${turn.start}`} layout={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
              <SpeakerAvatar speaker={turn.speaker} size={28} />
              <View
                layout={{ flex: 1, paddingVertical: 10, paddingHorizontal: 12, gap: 4 }}
                style={{ background: speakerSoftColor(turn.speaker), cornerRadius: radius.md }}
              >
                <Text fontSize={12} fontWeight="semibold" color={speakerColor(turn.speaker)}>
                  {`${speakerName(turn.speaker)} · ${formatDuration(turn.start)}`}
                </Text>
                <Text color={colors.text} lineHeight={21}>{turn.text}</Text>
              </View>
            </View>
          ))}
      </Card>

      <Card title="Ran on this iPhone">
        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md }}>
          <Stat label="Find speakers" value={seconds(timings.diarizeMs)} />
          <Stat label="Transcribe" value={seconds(timings.transcribeMs)} />
          <Stat label="Write recap" value={seconds(timings.summarizeMs)} />
          <Stat label="First word" value={seconds(saved.firstTokenMs)} />
          <Stat label="Speed" value={`${saved.tokensPerSecond.toFixed(0)} tok/s`} />
          <Stat label="Audio" value={formatDuration(saved.durationSeconds)} />
        </View>
        <Text fontSize={12} color={colors.textFaint}>{saved.languageModel}</Text>
      </Card>
    </Screen>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View layout={{ width: '33.3%', gap: 2 }}>
      <Text fontSize={20} fontWeight="semibold" color={colors.text}>{value}</Text>
      <Text fontSize={12} color={colors.textMuted}>{label}</Text>
    </View>
  )
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`
}
