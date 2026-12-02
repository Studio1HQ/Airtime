import { installBundles, type DownloadProgress } from '../models/modelManager'
import { allBundles, languageModel, segmentation, speakerEmbedding, transcriber, type ModelBundle } from '../models/registry'
import { buildLeaderboard, buildTurns, type Leaderboard, type Segment, type Turn } from '../recap/leaderboard'
import { cleanSummary, nextStepsPrompt, parseNextSteps, summaryPrompt, transcriptText, type ChatPrompt, type ParsedRecap } from '../recap/prompt'
import { errorMessage, withSpan, type Monitor, type Span } from '../../monitoring/types'
import type { DiarizedSegment, GenerationStats, LanguageModelLike, ModelInstaller, SpeechEngineLike } from './engines'
import type { PipelinePolicy } from './policy'

export interface PipelineDeps {
  installer: ModelInstaller
  speech: SpeechEngineLike
  llm: LanguageModelLike
  monitor: Monitor
  policy: PipelinePolicy
}

export interface RecordingInput {
  path: string
  durationSeconds: number
}

export type PipelineStage = 'models' | 'diarize' | 'transcribe' | 'summarize'

export interface PipelineProgress {
  stage: PipelineStage
  /** 0 to 1 within the stage. */
  fraction: number
  detail: string
}

export interface PipelineResult {
  leaderboard: Leaderboard
  recapText: string
  recap: ParsedRecap
  languageModel: string
  timings: { diarizeMs: number; transcribeMs: number; summarizeMs: number; totalMs: number }
  generation: GenerationStats
}

export interface PipelineCallbacks {
  onProgress?: (progress: PipelineProgress) => void
  onToken?: (text: string) => void
}

/** Longest audio window sent to the transcriber at once. */
export const MAX_TRANSCRIBE_WINDOW_SECONDS = 20
/** Turns shorter than this are usually breaths or "mm-hm" and are skipped. */
export const MIN_TRANSCRIBE_SECONDS = 0.5
export const SUMMARY_MAX_TOKENS = 160
export const NEXT_STEPS_MAX_TOKENS = 120

/** Splits turns into windows the transcriber can handle. */
export function transcriptionWindows(turns: readonly Turn[]): { turnIndex: number; start: number; end: number }[] {
  const windows: { turnIndex: number; start: number; end: number }[] = []
  turns.forEach((turn, turnIndex) => {
    if (turn.end - turn.start < MIN_TRANSCRIBE_SECONDS) return
    for (let start = turn.start; start < turn.end; start += MAX_TRANSCRIBE_WINDOW_SECONDS) {
      const end = Math.min(turn.end, start + MAX_TRANSCRIBE_WINDOW_SECONDS)
      if (end - start >= MIN_TRANSCRIBE_SECONDS) windows.push({ turnIndex, start, end })
    }
  })
  return windows
}

/**
 * Loads every model up front. This is the 1.0 behavior (`preloadModelsAtLaunch`):
 * the first recap starts sooner, but all three models sit in memory from launch.
 */
export async function preloadModels(deps: PipelineDeps): Promise<void> {
  const { installer, speech, llm, monitor, policy } = deps
  await withSpan(monitor, 'models_preload', async () => {
    await speech.loadDiarizer(pathOf(installer, segmentation), pathOf(installer, speakerEmbedding))
    await speech.loadTranscriber(pathOf(installer, transcriber, 0), pathOf(installer, transcriber, 1))
    await llm.load(pathOf(installer, languageModel), policy.llmContextTokens, policy.llmGpuLayers)
  }, { attributes: { policy: policy.name, model: languageModel.id } })
}

/**
 * Record → who spoke when → what they said → leaderboard and recap. Everything runs on the
 * phone. Each stage is a Measure span under one `recap` span, so a slow or failing stage shows
 * up with its timing, device and session.
 */
// The engines are shared, so recaps run one at a time. Leaving the Processing screen doesn't
// cancel a run, and a second recap started meanwhile waits for the first instead of racing it.
let activeRun: Promise<unknown> = Promise.resolve()

export function runPipeline(
  recording: RecordingInput,
  deps: PipelineDeps,
  callbacks: PipelineCallbacks = {},
): Promise<PipelineResult> {
  const run = activeRun.catch(() => undefined).then(() => runPipelineNow(recording, deps, callbacks))
  activeRun = run
  return run
}

async function runPipelineNow(
  recording: RecordingInput,
  deps: PipelineDeps,
  callbacks: PipelineCallbacks,
): Promise<PipelineResult> {
  const { installer, monitor, policy } = deps
  const device = installer.deviceInfo()
  const started = Date.now()

  monitor.event('recap_started', {
    audio_seconds: Math.round(recording.durationSeconds),
    policy: policy.name,
    model: languageModel.id,
  })

  try {
    const result = await withSpan(
      monitor,
      'recap',
      async (recap) => {
        await installBundles(installer, monitor, allBundles, {
          resumable: policy.resumableDownloads,
          parent: recap,
          onProgress: (progress: DownloadProgress) =>
            callbacks.onProgress?.({ stage: 'models', fraction: progress.fraction, detail: progress.currentFile }),
        })
        recap.checkpoint('models_ready')

        const diarizeStarted = Date.now()
        const segments = await diarizeStage(recording, deps, recap, callbacks)
        const diarizeMs = Date.now() - diarizeStarted
        recap.checkpoint('diarized')

        const transcribeStarted = Date.now()
        const transcribed = await transcribeStage(recording, segments, deps, recap, callbacks)
        const transcribeMs = Date.now() - transcribeStarted
        recap.checkpoint('transcribed')

        const leaderboard = buildLeaderboard(transcribed, recording.durationSeconds)

        const summarizeStarted = Date.now()
        const { summary, actions, generation } = await summarizeStage(leaderboard, deps, recap, callbacks)
        const summarizeMs = Date.now() - summarizeStarted
        recap.checkpoint('summarized')

        recap.setAttributes({
          audio_seconds: Math.round(recording.durationSeconds),
          speakers: leaderboard.speakers.length,
          policy: policy.name,
          model: languageModel.id,
        })

        return {
          leaderboard,
          recapText: actions.length > 0 ? `${summary}\n\n${actions.map((step) => `- ${step}`).join('\n')}` : summary,
          recap: { summary, actions },
          languageModel: languageModel.label,
          timings: { diarizeMs, transcribeMs, summarizeMs, totalMs: Date.now() - started },
          generation,
        }
      },
      { attributes: { device_memory_gb: Math.round(device.physicalMemoryBytes / 1024 ** 3), simulator: device.isSimulator } },
    )

    monitor.event('recap_completed', {
      speakers: result.leaderboard.speakers.length,
      total_ms: result.timings.totalMs,
      first_token_ms: Math.round(result.generation.firstTokenMs),
      policy: policy.name,
    })
    return result
  } catch (error) {
    monitor.error(error, { stage: 'recap', policy: policy.name })
    monitor.event('recap_failed', { reason: errorMessage(error).slice(0, 256), policy: policy.name })
    throw error
  }
}

async function diarizeStage(
  recording: RecordingInput,
  deps: PipelineDeps,
  parent: Span,
  callbacks: PipelineCallbacks,
): Promise<DiarizedSegment[]> {
  const { installer, speech, monitor, policy } = deps
  return withSpan(
    monitor,
    'diarize',
    async (span) => {
      if (speech.isDiarizerLoaded === false) {
        await speech.loadDiarizer(pathOf(installer, segmentation), pathOf(installer, speakerEmbedding))
        span.checkpoint('models_loaded')
      }
      callbacks.onProgress?.({ stage: 'diarize', fraction: 0, detail: 'Finding speakers' })

      try {
        const segments = policy.diarizeOnMainThread
          ? speech.diarizeBlocking(recording.path, -1)
          : await speech.diarize(recording.path, -1, (fraction) =>
              callbacks.onProgress?.({ stage: 'diarize', fraction, detail: 'Finding speakers' }),
            )

        const speakers = new Set(segments.map((segment) => segment.speaker)).size
        span.setAttributes({
          segments: segments.length,
          speakers,
          audio_seconds: Math.round(recording.durationSeconds),
          main_thread: policy.diarizeOnMainThread,
        })
        return segments
      } finally {
        // Free the models on failure too, not only after a successful run.
        if (policy.unloadBetweenStages) speech.unloadDiarizer()
      }
    },
    { parent },
  )
}

async function transcribeStage(
  recording: RecordingInput,
  segments: readonly DiarizedSegment[],
  deps: PipelineDeps,
  parent: Span,
  callbacks: PipelineCallbacks,
): Promise<Segment[]> {
  const { installer, speech, monitor, policy } = deps
  return withSpan(
    monitor,
    'transcribe',
    async (span) => {
      if (speech.isTranscriberLoaded === false) {
        await speech.loadTranscriber(pathOf(installer, transcriber, 0), pathOf(installer, transcriber, 1))
        span.checkpoint('model_loaded')
      }
      try {
        const turns = buildTurns(segments)
        const windows = transcriptionWindows(turns)
        const texts: string[] = turns.map(() => '')

        for (let index = 0; index < windows.length; index += 1) {
          const window = windows[index]
          if (window === undefined) continue
          callbacks.onProgress?.({
            stage: 'transcribe',
            fraction: index / windows.length,
            detail: `Transcribing ${index + 1} of ${windows.length}`,
          })
          const text = (await speech.transcribe(recording.path, window.start, window.end)).trim()
          if (text.length > 0) {
            const previous = texts[window.turnIndex] ?? ''
            texts[window.turnIndex] = previous.length > 0 ? `${previous} ${text}` : text
          }
        }

        span.setAttributes({ turns: turns.length, windows: windows.length })
        return turns.map((turn, index) => ({ start: turn.start, end: turn.end, speaker: turn.speaker, text: texts[index] ?? '' }))
      } finally {
        if (policy.unloadBetweenStages) speech.unloadTranscriber()
      }
    },
    { parent },
  )
}

async function summarizeStage(
  leaderboard: Leaderboard,
  deps: PipelineDeps,
  parent: Span,
  callbacks: PipelineCallbacks,
): Promise<{ summary: string; actions: string[]; generation: GenerationStats }> {
  const { installer, llm, monitor, policy } = deps
  return withSpan(
    monitor,
    'summarize',
    async (span) => {
      if (llm.isLoaded === false) {
        await llm.load(pathOf(installer, languageModel), policy.llmContextTokens, policy.llmGpuLayers)
        span.checkpoint('model_loaded')
      }
      try {
        const transcript = transcriptText(leaderboard, policy.maxTranscriptWords)
        if (transcript.words === 0) {
          return { summary: 'No speech was transcribed.', actions: [], generation: emptyGeneration() }
        }

        let firstToken = true
        const generate = async (prompt: ChatPrompt, maxTokens: number, stream: boolean) => {
          let text = ''
          const stats = await llm.generate(prompt.system, prompt.user, maxTokens, (token) => {
            if (firstToken) {
              span.checkpoint('first_token')
              firstToken = false
            }
            text += token
            if (stream) callbacks.onToken?.(token)
          })
          return { text: text.trim(), stats }
        }

        callbacks.onProgress?.({ stage: 'summarize', fraction: 0, detail: 'Writing the summary' })
        const summary = await generate(summaryPrompt(transcript.text), SUMMARY_MAX_TOKENS, true)
        span.checkpoint('summary_done')

        callbacks.onProgress?.({ stage: 'summarize', fraction: 0.6, detail: 'Finding next steps' })
        const nextSteps = await generate(nextStepsPrompt(transcript.text), NEXT_STEPS_MAX_TOKENS, false)
        const actions = parseNextSteps(nextSteps.text)

        const generation = combine(summary.stats, nextSteps.stats)
        span.setAttributes({
          model: languageModel.id,
          context_tokens: policy.llmContextTokens,
          prompt_tokens: generation.promptTokens,
          generated_tokens: generation.generatedTokens,
          first_token_ms: Math.round(generation.firstTokenMs),
          tokens_per_second: Math.round(generation.tokensPerSecond * 10) / 10,
          next_steps: actions.length,
          transcript_words: transcript.words,
          transcript_truncated: transcript.truncated,
        })
        return { summary: cleanSummary(summary.text), actions, generation }
      } finally {
        if (policy.unloadBetweenStages) llm.unload()
      }
    },
    { parent },
  )
}

function combine(first: GenerationStats, second: GenerationStats): GenerationStats {
  const generated = first.generatedTokens + second.generatedTokens
  const seconds =
    (first.tokensPerSecond > 0 ? first.generatedTokens / first.tokensPerSecond : 0) +
    (second.tokensPerSecond > 0 ? second.generatedTokens / second.tokensPerSecond : 0)
  return {
    promptTokens: first.promptTokens + second.promptTokens,
    generatedTokens: generated,
    firstTokenMs: first.firstTokenMs,
    tokensPerSecond: seconds > 0 ? generated / seconds : 0,
  }
}

function emptyGeneration(): GenerationStats {
  return { promptTokens: 0, generatedTokens: 0, firstTokenMs: 0, tokensPerSecond: 0 }
}

function pathOf(installer: ModelInstaller, bundle: ModelBundle, fileIndex = 0): string {
  const file = bundle.files[fileIndex]
  if (file === undefined) throw new Error(`${bundle.id} has no file at index ${fileIndex}`)
  return installer.pathFor(file)
}
