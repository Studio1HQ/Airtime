import type { Attributes, AttributeValue, Monitor, Span } from '../src/monitoring/types'
import type {
  DiarizedSegment,
  GenerationStats,
  LanguageModelLike,
  ModelInstaller,
  SpeechEngineLike,
} from '../src/features/pipeline/engines'
import type { ModelFile } from '../src/features/models/registry'

export interface RecordedSpan {
  name: string
  parent?: string
  attributes: Record<string, AttributeValue>
  checkpoints: string[]
  ok?: boolean
}

/** Records every monitoring call so tests can assert what Measure would receive. */
export class FakeMonitor implements Monitor {
  readonly enabled = true
  events: { name: string; attributes: Attributes }[] = []
  errors: { error: unknown; attributes: Attributes }[] = []
  spans: RecordedSpan[] = []

  event(name: string, attributes: Attributes = {}) {
    this.events.push({ name, attributes })
  }
  screen() {}
  error(error: unknown, attributes: Attributes = {}) {
    this.errors.push({ error, attributes })
  }
  info() {}
  warn() {}
  startSpan(name: string, parent?: Span): Span {
    const record: RecordedSpan = {
      name,
      parent: parent === undefined ? undefined : (parent as FakeSpan).record.name,
      attributes: {},
      checkpoints: [],
    }
    this.spans.push(record)
    return new FakeSpan(record)
  }
  span(name: string): RecordedSpan {
    const found = this.spans.find((span) => span.name === name)
    if (found === undefined) throw new Error(`No span named ${name}`)
    return found
  }
}

class FakeSpan implements Span {
  constructor(readonly record: RecordedSpan) {}
  setAttribute(key: string, value: AttributeValue) {
    this.record.attributes[key] = value
  }
  setAttributes(attributes: Attributes) {
    Object.assign(this.record.attributes, attributes)
  }
  checkpoint(name: string) {
    this.record.checkpoints.push(name)
  }
  end(ok: boolean) {
    this.record.ok = ok
  }
}

export class FakeInstaller implements ModelInstaller {
  installed = new Set<string>()
  downloads: { file: string; resumable: boolean }[] = []
  failOn?: string
  constructor(public memoryBytes = 8 * 1024 ** 3, public freeDisk = 64e9) {}
  deviceInfo() {
    return { physicalMemoryBytes: this.memoryBytes, freeDiskBytes: this.freeDisk, isSimulator: true }
  }
  isInstalled(file: ModelFile) {
    return this.installed.has(file.fileName)
  }
  pathFor(file: ModelFile) {
    return `/models/${file.fileName}`
  }
  async download(file: ModelFile, resumable: boolean, onProgress: (received: number, total: number) => void) {
    this.downloads.push({ file: file.fileName, resumable })
    if (this.failOn === file.fileName) throw new Error(`HTTP 503 for ${file.fileName}`)
    onProgress(file.sizeBytes / 2, file.sizeBytes)
    onProgress(file.sizeBytes, file.sizeBytes)
    this.installed.add(file.fileName)
  }
}

export class FakeSpeech implements SpeechEngineLike {
  isDiarizerLoaded = false
  isTranscriberLoaded = false
  blockingCalls = 0
  asyncCalls = 0
  constructor(public segments: DiarizedSegment[]) {}
  async loadDiarizer() {
    this.isDiarizerLoaded = true
  }
  async diarize(_path: string, _count: number, onProgress: (fraction: number) => void) {
    this.asyncCalls += 1
    onProgress(1)
    return this.segments
  }
  diarizeBlocking() {
    this.blockingCalls += 1
    return this.segments
  }
  async loadTranscriber() {
    this.isTranscriberLoaded = true
  }
  async transcribe(_path: string, start: number, end: number) {
    return `words from ${start.toFixed(1)} to ${end.toFixed(1)}`
  }
  unloadDiarizer() {
    this.isDiarizerLoaded = false
  }
  unloadTranscriber() {
    this.isTranscriberLoaded = false
  }
}

export class FakeLlm implements LanguageModelLike {
  isLoaded = false
  loads: { path: string; context: number }[] = []
  prompts: { system: string; user: string }[] = []
  async load(path: string, context: number) {
    this.loads.push({ path, context })
    this.isLoaded = true
  }
  async generate(system: string, user: string, _max: number, onToken: (text: string) => void): Promise<GenerationStats> {
    this.prompts.push({ system, user })
    const tokens = system.includes('action items')
      ? ['- Borrow the old test phone\n', '- Run five recordings\n', '- Run five recordings\n']
      : ['Two people ', 'planned a launch.']
    for (const token of tokens) onToken(token)
    return { promptTokens: 120, generatedTokens: tokens.length, firstTokenMs: 840, tokensPerSecond: 20 }
  }

  unload() {
    this.isLoaded = false
  }
}
