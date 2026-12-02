import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { Icon } from '../components/Icon'
import { Pressable } from '../components/Pressable'
import { Screen } from '../components/Screen'
import { formatDuration } from '../features/recap/leaderboard'
import { formatTime } from '../lib/formatDate'
import { AnalysisView } from './ProcessingScreen'
import type { Routes } from './routes'
import { measure } from '../monitoring/measure'
import { audioRecorder } from '../services'
import { colors, spacing } from '../theme'

const METER_BARS = 28

export function RecordScreen() {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [levels, setLevels] = useState<number[]>(() => new Array(METER_BARS).fill(0))
  const [message, setMessage] = useState<string | undefined>()
  const [analysis, setAnalysis] = useState<Routes['Processing'] | undefined>()
  const startedAt = useRef(0)

  useEffect(() => {
    if (recording === false) return
    const timer = setInterval(() => {
      setSeconds((Date.now() - startedAt.current) / 1000)
      setLevels((previous) => [...previous.slice(1), audioRecorder.level])
    }, 80)
    return () => clearInterval(timer)
  }, [recording])

  useEffect(() => {
    // Recording continues in the background. A call, Siri or another app can still pause it.
    audioRecorder.setInterruptionListener((event, detail) => {
      if (event === 'began') {
        measure.event('recording_interrupted')
        setMessage('Recording paused by another app or a call.')
      } else if (event === 'resumed') {
        measure.event('recording_resumed')
        setMessage(undefined)
      } else if (event === 'resume_failed') {
        measure.error(new Error(`Recording could not resume: ${detail}`), { screen: 'Record', action: 'resume' })
        setMessage('Recording stopped after an interruption. Stop to keep what was recorded.')
      } else {
        measure.event('recording_interruption_ended', { detail })
        setMessage('Recording is paused. Stop to keep what was recorded.')
      }
    })
    return () => audioRecorder.setInterruptionListener(() => {})
  }, [])

  useEffect(() => {
    // Leaving the screen mid-recording stops the microphone.
    return () => {
      if (audioRecorder.isRecording) {
        audioRecorder.stop().catch((error) => measure.error(error, { screen: 'Record', action: 'stop_on_leave' }))
      }
    }
  }, [])

  async function start() {
    try {
      const allowed = await audioRecorder.requestPermission()
      if (allowed === false) {
        setMessage('Microphone access is off. Turn it on in Settings to record.')
        measure.event('microphone_denied')
        return
      }
      await audioRecorder.start()
      startedAt.current = Date.now()
      setSeconds(0)
      setRecording(true)
      setMessage(undefined)
      measure.event('recording_started')
    } catch (error) {
      measure.error(error, { screen: 'Record', action: 'start' })
      setMessage('Recording could not start.')
    }
  }

  async function stop() {
    try {
      const result = await audioRecorder.stop()
      setRecording(false)
      measure.event('recording_stopped', { audio_seconds: Math.round(result.durationSeconds) })
      if (result.durationSeconds < 3) {
        setMessage('That was too short. Record at least a few seconds of conversation.')
        return
      }
      measure.screen('Processing')
      setAnalysis({ ...result, title: `Recording at ${formatTime(Date.now())}` })
    } catch (error) {
      setRecording(false)
      measure.error(error, { screen: 'Record', action: 'stop' })
      setMessage('Recording could not be saved.')
    }
  }

  if (analysis !== undefined) return <AnalysisView recording={analysis} />

  return (
    <Screen>
      <View layout={{ alignItems: 'center', marginTop: 48, gap: spacing.sm }}>
        <Text fontSize={64} fontWeight="bold" color={colors.text}>{formatDuration(seconds)}</Text>
        <Text color={colors.textMuted}>{recording ? 'Listening' : 'Put the phone between the speakers'}</Text>
      </View>

      <View layout={{ height: 96, marginVertical: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        {levels.map((level, index) => (
          <View
            key={index}
            layout={{ width: 6, height: Math.max(6, Math.round(level * 96)) }}
            style={{ background: recording ? colors.danger : colors.border, cornerRadius: 3 }}
          />
        ))}
      </View>

      <View layout={{ alignItems: 'center', gap: spacing.md }}>
        <Pressable
          onPress={recording ? stop : start}
          layout={{ width: 88, height: 88, justifyContent: 'center', alignItems: 'center' }}
          style={{ background: colors.danger, cornerRadius: 44 }}
        >
          <Icon name={recording ? 'stop.fill' : 'mic.fill'} size={34} color={colors.onAccent} />
        </Pressable>
        <Text fontWeight="semibold" color={colors.text}>{recording ? 'Stop and analyze' : 'Start recording'}</Text>
      </View>

      {message === undefined ? null : (
        <Text color={colors.textMuted} textAlign="center" layout={{ marginTop: spacing.xl }}>{message}</Text>
      )}
    </Screen>
  )
}
