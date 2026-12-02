# Architecture

## Layers

```
TypeScript (NitroUI, runs on the main thread)
  app/ screens ── features/pipeline/runPipeline ── monitoring/measure
        │                    │                           │
        │          engines.ts interfaces                 │
        ▼                    ▼                           ▼
Nitro modules (Swift)
  AirtimeML: AudioRecorder, ModelStore, SpeechEngine, LanguageModel
  MeasureBridge: MeasureBridge, MeasureSpan
        │                    │                           │
        ▼                    ▼                           ▼
AVAudioEngine        sherpa-onnx / llama.cpp       Measure iOS SDK
URLSession           (serial background queues)    (started in AppDelegate)
```

## Threading

NitroUI renders synchronously on the main thread, and its runtime runs JavaScript on the main thread so it can call UIKit synchronously (`JSRuntime.swift` in `nitro-ui-runtime`). Rules that follow:

- Anything that takes longer than a frame goes through a Promise-returning native method that runs on its own serial `DispatchQueue` (`airtime.speech`, `airtime.llm`).
- Progress and token callbacks use Nitro's owning `Callback` with `callAndForget`, which hops back to the JS thread.
- `SpeechEngine.diarizeBlocking` exists only so the 1.0 policy can reproduce the main-thread hang. Nothing in 1.1 calls it.
- Unloading a model is queued behind any work already running on that queue, so a run in progress never sees a freed handle. Recaps run one at a time, because the engines are shared.

## Memory

The three model groups are loaded right before their stage and freed right after (`unloadBetweenStages`), including when the stage fails. Peak memory is the largest single stage, not the sum. The language model context is 4,096 tokens in 1.1; the recap prompt caps the transcript at 1,800 words.

## Downloads

`ModelStore` uses one `URLSession` with a delegate. On failure it saves the resume data next to the model directory and the next attempt continues from there (`resumableDownloads`). When a failure gives no resume data, such as an HTTP error, the old resume file is deleted so it isn't reused. Resume covers network failures while the app is running; if the app is killed mid-download, the next attempt starts over. Installs run one at a time, so the Models screen and a recap never download the same file twice. A file only moves to its final path after its size and SHA-256 match, so "file exists" means "file is good".

## Monitoring

`monitoring/types.ts` defines a small `Monitor` interface. Production code uses the Measure implementation; tests use `FakeMonitor`, which records spans, events and errors so tests can assert exactly what Measure would receive.

Spans:

| Span | Parent | Attributes |
| --- | --- | --- |
| `recap` | none | device_memory_gb, simulator, audio_seconds, speakers, policy, model |
| `models_download` | recap | files, total_mb |
| `model_download` | models_download | file, size_mb, resumable, seconds, mb_per_second |
| `diarize` | recap | segments, speakers, audio_seconds, main_thread |
| `transcribe` | recap | turns, windows |
| `summarize` | recap | model, context_tokens, prompt_tokens, generated_tokens, first_token_ms, tokens_per_second, next_steps, transcript_words, transcript_truncated |
| `models_preload` | none | policy, model (1.0 only) |
| `history_load` | none | recap_count |

Events: `recap_started`, `recap_completed`, `recap_failed`, `models_download_started`, `models_download_completed`, `recording_started`, `recording_stopped`, `recording_interrupted`, `recording_resumed`, `recording_interruption_ended`, `background_time_expired`, `sample_imported`, `microphone_denied`, and `test_crash` / `test_freeze` from the Settings screen.
