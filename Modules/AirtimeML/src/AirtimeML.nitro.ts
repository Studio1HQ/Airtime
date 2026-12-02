import { iOS, type HybridObject } from 'nitro-core'
import type { DeviceInfo, GenerationStats, ModelFileSpec, Recording, SpeechSegment } from './types'

export * from '#nitro/ModelStore'
export * from '#nitro/AudioRecorder'
export * from '#nitro/SpeechEngine'
export * from '#nitro/LanguageModel'
export * from '#nitro/BackgroundWork'
export * from '#nitro/LaunchEnvironment'

/**
 * Downloads model files with URLSession into Application Support and verifies their SHA-256.
 * URLSession traffic is captured by Measure's network monitoring automatically.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridModelStore' } })
export declare class ModelStore extends HybridObject {
  public constructor()
  readonly directory: string
  deviceInfo(): DeviceInfo
  /** True when the file exists with the expected size. */
  isInstalled(file: ModelFileSpec): boolean
  pathFor(file: ModelFileSpec): string
  /**
   * Downloads the file and verifies its hash. With `resumable`, a partial file from an
   * interrupted download is continued instead of restarted.
   */
  download(
    file: ModelFileSpec,
    resumable: boolean,
    onProgress: (receivedBytes: number, totalBytes: number) => void,
  ): Promise<void>
  cancel(file: ModelFileSpec): void
  remove(file: ModelFileSpec): void
}

/** Records 16 kHz mono WAV with AVAudioEngine. */
@iOS({ language: 'swift', implementation: { className: 'HybridAudioRecorder' } })
export declare class AudioRecorder extends HybridObject {
  public constructor()
  readonly isRecording: boolean
  /** Input level from 0 to 1, for a meter. */
  readonly level: number
  requestPermission(): Promise<boolean>
  start(): Promise<void>
  stop(): Promise<Recording>
  /** Copies the bundled two-voice sample into the recordings directory. */
  importSample(): Promise<Recording>
  /**
   * Called when the audio session is interrupted (a call, Siri, another app) and when recording
   * resumes or fails to resume. `event` is `began`, `resumed`, `resume_failed` or `ended`.
   */
  setInterruptionListener(listener: (event: string, detail: string) => void): void
}

/**
 * Reads environment variables the app was launched with. Used for scripted Simulator demos:
 * `SIMCTL_CHILD_AIRTIME_DEMO=sample xcrun simctl launch <device> com.studio1hq.airtime`.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridLaunchEnvironment' } })
export declare class LaunchEnvironment extends HybridObject {
  public constructor()
  value(name: string): string | undefined
}

/**
 * Asks iOS for extra time to finish work after the app moves to the background.
 * `onExpire` runs if iOS ends that time before `end` is called.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridBackgroundWork' } })
export declare class BackgroundWork extends HybridObject {
  public constructor()
  begin(name: string, onExpire: () => void): number
  end(id: number): void
}

/**
 * Speaker diarization (pyannote segmentation + speaker embeddings) and speech-to-text
 * (NeMo Citrinet CTC), both through sherpa-onnx.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridSpeechEngine' } })
export declare class SpeechEngine extends HybridObject {
  public constructor()
  readonly isDiarizerLoaded: boolean
  readonly isTranscriberLoaded: boolean
  loadDiarizer(segmentationModelPath: string, embeddingModelPath: string): Promise<void>
  /** Pass a speaker count, or -1 to let clustering decide. */
  diarize(
    recordingPath: string,
    speakerCount: number,
    onProgress: (fraction: number) => void,
  ): Promise<SpeechSegment[]>
  /**
   * Same work as `diarize`, run synchronously on the calling thread.
   * NitroUI runs JavaScript on the main thread, so this blocks the UI. Only the 1.0 pipeline policy uses it.
   */
  diarizeBlocking(recordingPath: string, speakerCount: number): SpeechSegment[]
  loadTranscriber(modelPath: string, tokensPath: string): Promise<void>
  transcribe(recordingPath: string, start: number, end: number): Promise<string>
  unloadDiarizer(): void
  unloadTranscriber(): void
}

/** A small GGUF language model (Liquid AI LFM2.5) run with llama.cpp. */
@iOS({ language: 'swift', implementation: { className: 'HybridLanguageModel' } })
export declare class LanguageModel extends HybridObject {
  public constructor()
  readonly isLoaded: boolean
  /** `gpuLayers` is ignored in the Simulator, where llama.cpp runs on the CPU. */
  load(modelPath: string, contextTokens: number, gpuLayers: number): Promise<void>
  /** Applies the model's own chat template, then streams tokens to `onToken`. */
  generate(
    systemPrompt: string,
    userPrompt: string,
    maxTokens: number,
    onToken: (text: string) => void,
  ): Promise<GenerationStats>
  cancel(): void
  unload(): void
}
