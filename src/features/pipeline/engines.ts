import type { ModelFile } from '../models/registry'

/**
 * The parts of the native modules the pipeline uses. The Nitro classes in `app-airtimeml`
 * satisfy these interfaces, and tests pass in-memory fakes.
 */
export interface DeviceInfo {
  physicalMemoryBytes: number
  freeDiskBytes: number
  isSimulator: boolean
}

export interface ModelInstaller {
  deviceInfo(): DeviceInfo
  isInstalled(file: ModelFile): boolean
  pathFor(file: ModelFile): string
  download(file: ModelFile, resumable: boolean, onProgress: (received: number, total: number) => void): Promise<void>
}

export interface DiarizedSegment {
  start: number
  end: number
  speaker: number
}

export interface SpeechEngineLike {
  readonly isDiarizerLoaded: boolean
  readonly isTranscriberLoaded: boolean
  loadDiarizer(segmentationModelPath: string, embeddingModelPath: string): Promise<void>
  diarize(recordingPath: string, speakerCount: number, onProgress: (fraction: number) => void): Promise<DiarizedSegment[]>
  diarizeBlocking(recordingPath: string, speakerCount: number): DiarizedSegment[]
  loadTranscriber(modelPath: string, tokensPath: string): Promise<void>
  transcribe(recordingPath: string, start: number, end: number): Promise<string>
  unloadDiarizer(): void
  unloadTranscriber(): void
}

export interface GenerationStats {
  promptTokens: number
  generatedTokens: number
  firstTokenMs: number
  tokensPerSecond: number
}

export interface LanguageModelLike {
  readonly isLoaded: boolean
  load(modelPath: string, contextTokens: number, gpuLayers: number): Promise<void>
  generate(
    systemPrompt: string,
    userPrompt: string,
    maxTokens: number,
    onToken: (text: string) => void,
  ): Promise<GenerationStats>
  unload(): void
}
