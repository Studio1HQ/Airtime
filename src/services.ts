import { AudioRecorder, BackgroundWork, LanguageModel, LaunchEnvironment, ModelStore, SpeechEngine } from 'app-airtimeml'
import { ACTIVE_POLICY } from './config'
import type { PipelineDeps } from './features/pipeline/runPipeline'
import { measure } from './monitoring/measure'

/** Native singletons. Each wraps Swift code in `Modules/AirtimeML`. */
export const modelStore = new ModelStore()
export const speechEngine = new SpeechEngine()
export const languageModel = new LanguageModel()
export const audioRecorder = new AudioRecorder()
export const backgroundWork = new BackgroundWork()
export const launchEnvironment = new LaunchEnvironment()

export const pipelineDeps: PipelineDeps = {
  installer: modelStore,
  speech: speechEngine,
  llm: languageModel,
  monitor: measure,
  policy: ACTIVE_POLICY,
}
