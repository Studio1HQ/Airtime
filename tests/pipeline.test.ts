import { describe, expect, test } from 'bun:test'
import { allBundles, languageModel } from '../src/features/models/registry'
import { firstRelease, productionReady } from '../src/features/pipeline/policy'
import { runPipeline, transcriptionWindows } from '../src/features/pipeline/runPipeline'
import { FakeInstaller, FakeLlm, FakeMonitor, FakeSpeech } from './fakes'

const segments = [
  { start: 0, end: 12, speaker: 0 },
  { start: 12.4, end: 30, speaker: 1 },
  { start: 29.5, end: 31, speaker: 0 },
]
const recording = { path: '/rec/sample.wav', durationSeconds: 31 }

function setup(policy = productionReady) {
  const deps = {
    installer: new FakeInstaller(),
    speech: new FakeSpeech(segments),
    llm: new FakeLlm(),
    monitor: new FakeMonitor(),
    policy,
  }
  return deps
}

describe('runPipeline with the 1.1 policy', () => {
  test('produces a leaderboard and a parsed recap', async () => {
    const deps = setup()
    const tokens: string[] = []
    const result = await runPipeline(recording, deps, { onToken: (t) => tokens.push(t) })

    expect(result.leaderboard.speakers.map((s) => s.speaker)).toEqual([1, 0])
    expect(result.recap.summary).toBe('Two people planned a launch.')
    expect(result.recap.actions).toEqual(['Borrow the old test phone', 'Run five recordings'])
    expect(tokens.join('')).toBe('Two people planned a launch.')
  })

  test('downloads missing models resumably, then diarizes off the main thread', async () => {
    const deps = setup()
    await runPipeline(recording, deps)
    expect(deps.installer.downloads.every((d) => d.resumable)).toBe(true)
    expect(deps.installer.downloads).toHaveLength(
      allBundles.reduce((n, b) => n + b.files.length, 0),
    )
    expect(deps.speech.asyncCalls).toBe(1)
    expect(deps.speech.blockingCalls).toBe(0)
  })

  test('frees each model after its stage', async () => {
    const deps = setup()
    await runPipeline(recording, deps)
    expect(deps.speech.isDiarizerLoaded).toBe(false)
    expect(deps.speech.isTranscriberLoaded).toBe(false)
    expect(deps.llm.isLoaded).toBe(false)
  })

  test('loads the Liquid model with a 4k context and asks for the summary, then next steps', async () => {
    const deps = setup()
    await runPipeline(recording, deps)
    expect(deps.llm.loads[0]?.path).toBe(`/models/${languageModel.files[0]?.fileName}`)
    expect(deps.llm.loads[0]?.context).toBe(4096)
    expect(deps.llm.prompts.map((p) => p.system)).toEqual([
      'You write short meeting summaries.',
      'You extract action items from meeting transcripts.',
    ])
    expect(deps.llm.prompts[0]?.user).toContain('<transcript>\nSpeaker 1: words from 0.0 to 12.0')
  })

  test('reports each stage as a span under recap', async () => {
    const deps = setup()
    await runPipeline(recording, deps)
    const { monitor } = deps
    for (const name of ['diarize', 'transcribe', 'summarize', 'models_download']) {
      expect(monitor.span(name).parent).toBe('recap')
      expect(monitor.span(name).ok).toBe(true)
    }
    expect(monitor.span('summarize').attributes.first_token_ms).toBe(840)
    expect(monitor.span('summarize').checkpoints).toContain('first_token')
    expect(monitor.span('recap').checkpoints).toEqual(['models_ready', 'diarized', 'transcribed', 'summarized'])
    expect(monitor.events.map((e) => e.name)).toEqual([
      'recap_started',
      'models_download_started',
      'models_download_completed',
      'recap_completed',
    ])
  })

  test('a failed download ends the spans with an error and reports it', async () => {
    const deps = setup()
    deps.installer.failOn = languageModel.files[0]?.fileName
    await expect(runPipeline(recording, deps)).rejects.toThrow('HTTP 503')
    expect(deps.monitor.span('recap').ok).toBe(false)
    expect(deps.monitor.spans.filter((s) => s.name === 'model_download').at(-1)?.ok).toBe(false)
    expect(deps.monitor.errors).toHaveLength(1)
    expect(deps.monitor.events.at(-1)?.name).toBe('recap_failed')
  })

  test('refuses to start a download that does not fit on disk', async () => {
    const deps = setup()
    deps.installer.freeDisk = 100e6
    await expect(runPipeline(recording, deps)).rejects.toThrow('Not enough free space')
    expect(deps.installer.downloads).toHaveLength(0)
  })
})

describe('runPipeline with the 1.0 policy', () => {
  test('diarizes on the main thread, keeps models loaded and uses a 32k context', async () => {
    const deps = setup(firstRelease)
    await runPipeline(recording, deps)
    expect(deps.speech.blockingCalls).toBe(1)
    expect(deps.speech.asyncCalls).toBe(0)
    expect(deps.llm.isLoaded).toBe(true)
    expect(deps.llm.loads[0]?.context).toBe(32768)
    expect(deps.installer.downloads.every((d) => d.resumable === false)).toBe(true)
  })
})

test('transcriptionWindows skips short turns and splits long ones', () => {
  const windows = transcriptionWindows([
    { speaker: 0, start: 0, end: 0.3, text: '', interrupted: false },
    { speaker: 1, start: 1, end: 46, text: '', interrupted: false },
  ])
  expect(windows).toEqual([
    { turnIndex: 1, start: 1, end: 21 },
    { turnIndex: 1, start: 21, end: 41 },
    { turnIndex: 1, start: 41, end: 46 },
  ])
})
