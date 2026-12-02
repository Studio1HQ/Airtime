import { useEffect, useState } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import { Button } from '../components/Button'
import { Card, SectionLabel } from '../components/Card'
import { Icon } from '../components/Icon'
import { Pressable } from '../components/Pressable'
import { Screen } from '../components/Screen'
import { isReady } from '../features/models/modelManager'
import { allBundles, bundleSizeBytes, formatBytes } from '../features/models/registry'
import { formatDuration, speakerName } from '../features/recap/leaderboard'
import { runDemoLaunch } from '../lib/demoLaunch'
import { formatDate } from '../lib/formatDate'
import { measure } from '../monitoring/measure'
import { audioRecorder, modelStore } from '../services'
import { listRecaps, type SavedRecap } from '../storage/recaps'
import { cardShadow, colors, radius, spacing, speakerColor } from '../theme'
import type { Navigation } from './routes'

export function HomeScreen() {
  const navigation = useNavigation<Navigation>()
  const [recaps, setRecaps] = useState<SavedRecap[]>([])
  const [modelsReady, setModelsReady] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const refresh = () => {
      // Timed so Measure shows how loading the history scales as recaps pile up.
      const span = measure.startSpan('history_load')
      const loaded = listRecaps()
      span.setAttribute('recap_count', loaded.length)
      span.end(true)
      setRecaps(loaded)
      setModelsReady(isReady(modelStore, allBundles))
    }
    refresh()
    return navigation.addListener('focus', refresh)
  }, [navigation])

  useEffect(() => {
    runDemoLaunch(navigation).catch((error) => measure.error(error, { action: 'demo_launch' }))
  }, [navigation])

  async function trySample() {
    setBusy(true)
    try {
      const recording = await audioRecorder.importSample()
      measure.event('sample_imported', { audio_seconds: Math.round(recording.durationSeconds) })
      navigation.push('Processing', { ...recording, title: 'Sample conversation' })
    } catch (error) {
      measure.error(error, { screen: 'Home', action: 'import_sample' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <View layout={{ marginTop: spacing.xxl, marginBottom: spacing.xl, gap: spacing.xs }}>
        <Text fontSize={36} fontWeight="bold" color={colors.text}>Airtime</Text>
        <Text fontSize={17} color={colors.textMuted} lineHeight={24}>
          Who talked the most? Find out without your audio ever leaving this phone.
        </Text>
      </View>

      <View
        layout={{ padding: spacing.xl, marginBottom: spacing.md, alignItems: 'center', gap: spacing.lg }}
        style={{ background: colors.surface, cornerRadius: radius.lg, boxShadow: cardShadow }}
      >
        <Pressable
          onPress={() => navigation.push('Record')}
          layout={{ width: 96, height: 96, justifyContent: 'center', alignItems: 'center' }}
          style={{ background: colors.danger, cornerRadius: 48, boxShadow: [{ offsetX: 0, offsetY: 6, blurRadius: 18, color: '#e11d4840' }] }}
        >
          <Icon name="mic.fill" size={38} color={colors.onAccent} />
        </Pressable>
        <View layout={{ alignItems: 'center', gap: spacing.xs }}>
          <Text fontSize={20} fontWeight="semibold" color={colors.text}>Record a conversation</Text>
          <Text color={colors.textMuted} textAlign="center">A meeting, a podcast, a dinner debate</Text>
        </View>
        <View layout={{ alignSelf: 'stretch' }}>
          <Button title="Try the sample conversation" variant="secondary" icon="waveform" disabled={busy} onPress={trySample} />
        </View>
      </View>

      <Pressable onPress={() => navigation.push('Models')}>
        <View
          layout={{ padding: spacing.lg, marginBottom: spacing.xl, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
          style={{ background: colors.surface, cornerRadius: radius.lg, boxShadow: cardShadow }}
        >
          <View
            layout={{ width: 40, height: 40, justifyContent: 'center', alignItems: 'center' }}
            style={{ background: modelsReady ? colors.accentSoft : colors.surfaceMuted, cornerRadius: 12 }}
          >
            <Icon name={modelsReady ? 'checkmark.seal.fill' : 'arrow.down.circle'} size={22} color={modelsReady ? colors.accent : colors.textMuted} />
          </View>
          <View layout={{ flex: 1, gap: 2 }}>
            <Text fontWeight="semibold" color={colors.text}>On-device models</Text>
            <Text fontSize={13} color={colors.textMuted}>
              {modelsReady ? `Ready · ${formatBytes(bundleSizeBytes(allBundles))}` : `${formatBytes(bundleSizeBytes(allBundles))} download on first use`}
            </Text>
          </View>
          <Icon name="chevron.right" size={14} color={colors.textFaint} />
        </View>
      </Pressable>

      <View layout={{ marginBottom: spacing.sm }}>
        <SectionLabel>{recaps.length === 0 ? 'No recaps yet' : 'Recent recaps'}</SectionLabel>
      </View>
      {recaps.map((recap) => (
        <RecapRow key={recap.id} recap={recap} onPress={() => navigation.push('Recap', { id: recap.id })} />
      ))}

      <View layout={{ marginTop: spacing.xl }}>
        <Button title="Settings" variant="secondary" icon="gearshape" onPress={() => navigation.push('Settings')} />
      </View>
    </Screen>
  )
}

function RecapRow({ recap, onPress }: { recap: SavedRecap; onPress: () => void }) {
  const top = recap.leaderboard.speakers[0]
  return (
    <Pressable
      onPress={onPress}
      layout={{ padding: spacing.lg, marginBottom: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
      style={{ background: colors.surface, cornerRadius: radius.md, boxShadow: cardShadow }}
    >
      <View layout={{ flexDirection: 'row', gap: 3 }}>
        {recap.leaderboard.speakers.slice(0, 4).map((speaker) => (
          <View key={speaker.speaker} layout={{ width: 10, height: 10 }} style={{ background: speakerColor(speaker.speaker), cornerRadius: 5 }} />
        ))}
      </View>
      <View layout={{ flex: 1, gap: 2 }}>
        <Text fontWeight="semibold" color={colors.text} numberOfLines={1}>{recap.title}</Text>
        <Text fontSize={13} color={colors.textMuted}>
          {top === undefined
            ? `${formatDate(recap.createdAt)} · ${formatDuration(recap.durationSeconds)}`
            : `${speakerName(top.speaker)} ${Math.round(top.share * 100)}% · ${formatDuration(recap.durationSeconds)} · ${formatDate(recap.createdAt)}`}
        </Text>
      </View>
      <Icon name="chevron.right" size={14} color={colors.textFaint} />
    </Pressable>
  )
}
