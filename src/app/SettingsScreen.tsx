import { Text, View } from 'nitro-ui-renderer'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { Screen } from '../components/Screen'
import { ACTIVE_POLICY } from '../config'
import { crashForTesting, measure, measureSessionId } from '../monitoring/measure'
import { colors, spacing } from '../theme'

/** How long the freeze check blocks the main thread. Measure's default hang threshold is 2 s. */
const FREEZE_SECONDS = 3

export function SettingsScreen() {
  const sessionId = measureSessionId()
  return (
    <Screen>
      <Card title="Measure">
        <Text color={colors.text}>{measure.enabled ? 'Connected' : 'Off: add ios/NitroUI/MeasureConfig.plist'}</Text>
        {sessionId === undefined ? null : (
          <Text fontSize={13} color={colors.textMuted}>{`Session ${sessionId}`}</Text>
        )}
      </Card>

      <Card title="Pipeline">
        <Text color={colors.text}>{`Policy ${ACTIVE_POLICY.name}`}</Text>
        <Text fontSize={13} color={colors.textMuted}>
          {`Context ${ACTIVE_POLICY.llmContextTokens} tokens · ${ACTIVE_POLICY.diarizeOnMainThread ? 'diarizes on the main thread' : 'diarizes in the background'} · ${ACTIVE_POLICY.unloadBetweenStages ? 'frees models between stages' : 'keeps models loaded'}`}
        </Text>
      </Card>

      <Card title="Measure checks">
        <Text fontSize={13} color={colors.textMuted}>
          Use these once to confirm data reaches your Measure dashboard. A crash uploads the next time the app opens.
        </Text>
        <View layout={{ gap: spacing.sm }}>
          <Button
            title="Send a test error" icon="exclamationmark.triangle"
            variant="secondary"
            onPress={() => measure.error(new Error('Test error from Airtime settings'), { screen: 'Settings' })}
          />
          <Button title={`Freeze the app for ${FREEZE_SECONDS} seconds`} icon="hourglass" variant="secondary" onPress={freezeMainThread} />
          <Button title="Crash the app" variant="danger" icon="bolt.fill" onPress={crashForTesting} />
        </View>
      </Card>
    </Screen>
  )
}

/** NitroUI runs JavaScript on the main thread, so a busy loop here is a real app hang. */
function freezeMainThread() {
  measure.event('test_freeze', { seconds: FREEZE_SECONDS })
  const until = Date.now() + FREEZE_SECONDS * 1000
  while (Date.now() < until) {
    // Intentionally blocking.
  }
}
