import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { Icon } from '../components/Icon'
import { ProgressBar } from '../components/ProgressBar'
import { Screen } from '../components/Screen'
import { runPipeline, type PipelineProgress, type PipelineStage } from '../features/pipeline/runPipeline'
import { formatDuration } from '../features/recap/leaderboard'
import { withBackgroundTime } from '../lib/backgroundTime'
import { measure } from '../monitoring/measure'
import { errorMessage } from '../monitoring/types'
import { pipelineDeps } from '../services'
import { newRecapId, saveRecap } from '../storage/recaps'
import { colors, spacing } from '../theme'
import { RecapView } from './RecapScreen'
import type { Routes } from './routes'

const STAGES: { stage: PipelineStage; label: string; icon: string }[] = [
  { stage: 'models', label: 'Get the models', icon: 'arrow.down.circle' },
  { stage: 'diarize', label: 'Find who spoke when', icon: 'person.2.wave.2' },
  { stage: 'transcribe', label: 'Write down what was said', icon: 'text.bubble' },
  { stage: 'summarize', label: 'Write the recap', icon: 'sparkles' },
]

export function ProcessingScreen() {
  const { params } = useRoute() as { params: Routes['Processing'] }
  return <AnalysisView recording={params} />
}

/**
 * Runs the pipeline for one recording and shows its progress. When it finishes, the same screen
 * shows the recap, so Back always returns to Home.
 */
export function AnalysisView({ recording }: { recording: Routes['Processing'] }) {
  const params = recording
  const [recapId, setRecapId] = useState<string | undefined>()
  const [progress, setProgress] = useState<PipelineProgress>({ stage: 'models', fraction: 0, detail: 'Starting' })
  const [streamed, setStreamed] = useState('')
  const [failure, setFailure] = useState<string | undefined>()
  const [attempt, setAttempt] = useState(0)
  const running = useRef(false)

  useEffect(() => {
    if (running.current) return
    running.current = true
    setFailure(undefined)
    setStreamed('')

    withBackgroundTime('recap', () =>
      runPipeline(params, pipelineDeps, {
        onProgress: setProgress,
        onToken: (token) => setStreamed((text) => text + token),
      }),
    )
      .then((result) => {
        const id = newRecapId()
        saveRecap({
          id,
          createdAt: Date.now(),
          title: params.title,
          durationSeconds: params.durationSeconds,
          leaderboard: result.leaderboard,
          recap: result.recap,
          recapText: result.recapText,
          languageModel: result.languageModel,
          timings: result.timings,
          firstTokenMs: result.generation.firstTokenMs,
          tokensPerSecond: result.generation.tokensPerSecond,
        })
        measure.screen('Recap')
        setRecapId(id)
      })
      .catch((error: unknown) => {
        // runPipeline already reported the error to Measure.
        setFailure(errorMessage(error))
      })
      .finally(() => {
        running.current = false
      })
  }, [attempt])

  if (recapId !== undefined) return <RecapView id={recapId} />

  const activeIndex = STAGES.findIndex((item) => item.stage === progress.stage)

  return (
    <Screen>
      <View layout={{ marginBottom: spacing.lg, gap: spacing.xs }}>
        <Text fontSize={24} fontWeight="bold" color={colors.text}>{params.title}</Text>
        <Text color={colors.textMuted}>{`${formatDuration(params.durationSeconds)} of audio · analyzed on this iPhone`}</Text>
      </View>

      <Card>
        {STAGES.map((item, index) => {
          const done = index < activeIndex
          const active = index === activeIndex && failure === undefined
          const tint = done ? colors.accent : active ? colors.text : colors.textFaint
          return (
            <View key={item.stage} layout={{ flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' }}>
              <Icon name={done ? 'checkmark.circle.fill' : item.icon} size={22} color={tint} />
              <View layout={{ flex: 1, gap: 6 }}>
                <Text color={tint} fontWeight={active ? 'semibold' : 'regular'}>{item.label}</Text>
                {active ? <ProgressBar fraction={progress.fraction} height={6} /> : null}
                {active ? <Text fontSize={13} color={colors.textMuted}>{progress.detail}</Text> : null}
              </View>
            </View>
          )
        })}
      </Card>

      {streamed.length > 0 ? (
        <Card title="Summary, live from the model">
          <Text color={colors.text} lineHeight={23}>{streamed}</Text>
        </Card>
      ) : null}

      {failure === undefined ? null : (
        <Card title="Something went wrong">
          <Text color={colors.danger}>{failure}</Text>
          <Button title="Try again" icon="arrow.clockwise" onPress={() => setAttempt((value) => value + 1)} />
        </Card>
      )}
    </Screen>
  )
}
