/** A model file the app downloads at runtime. */
export interface ModelFileSpec {
  /** File name inside the app's model directory. */
  fileName: string
  url: string
  sizeBytes: number
  /** Lowercase hex SHA-256 of the complete file. */
  sha256: string
}

/** One stretch of speech assigned to a speaker by diarization. */
export interface SpeechSegment {
  /** Seconds from the start of the recording. */
  start: number
  end: number
  /** Zero-based speaker index, stable within one recording. */
  speaker: number
}

export interface Recording {
  /** Absolute path to a 16 kHz mono 16-bit WAV file. */
  path: string
  durationSeconds: number
}

export interface GenerationStats {
  promptTokens: number
  generatedTokens: number
  /** Milliseconds from the start of the call to the first generated token. */
  firstTokenMs: number
  tokensPerSecond: number
}

export interface DeviceInfo {
  physicalMemoryBytes: number
  freeDiskBytes: number
  isSimulator: boolean
}
