/**
 * How the on-device pipeline uses memory, threads and the network.
 *
 * Airtime 1.0 shipped with `firstRelease`: the obvious way to write it, which works on a
 * simulator and on a new iPhone. Airtime 1.1 ships `productionReady`, after Measure showed
 * where 1.0 broke. Both stay here so the difference is easy to read and to reproduce.
 * See docs/measure-scenarios.md.
 */
export interface PipelinePolicy {
  name: string
  /** Load every model at app launch instead of right before its stage. */
  preloadModelsAtLaunch: boolean
  /** Free each model as soon as its stage is done. */
  unloadBetweenStages: boolean
  /**
   * Call the synchronous diarizer. NitroUI runs JavaScript on the main thread,
   * so this freezes the UI for the length of the work.
   */
  diarizeOnMainThread: boolean
  /** Continue interrupted downloads instead of starting over. */
  resumableDownloads: boolean
  /** Context window for the language model, in tokens. Memory grows with it. */
  llmContextTokens: number
  /** Layers offloaded to Metal on a device. The Simulator always uses the CPU. */
  llmGpuLayers: number
  /** Longest transcript, in words, sent to the language model. */
  maxTranscriptWords: number
}

export const firstRelease: PipelinePolicy = {
  name: '1.0',
  preloadModelsAtLaunch: true,
  unloadBetweenStages: false,
  diarizeOnMainThread: true,
  resumableDownloads: false,
  llmContextTokens: 32_768,
  llmGpuLayers: 99,
  maxTranscriptWords: 20_000,
}

export const productionReady: PipelinePolicy = {
  name: '1.1',
  preloadModelsAtLaunch: false,
  unloadBetweenStages: true,
  diarizeOnMainThread: false,
  resumableDownloads: true,
  llmContextTokens: 4_096,
  llmGpuLayers: 99,
  maxTranscriptWords: 1_800,
}
