# Airtime

**Who talked the most?** Airtime records an in-person conversation, figures out who spoke when, transcribes it, ranks everyone by talk time and writes a short recap with next steps. Everything runs on the phone, and no audio leaves the device.

It's a complete iOS app, not a model demo: recording, saved recaps, navigation, settings and model downloads, with on-device AI as one feature inside it. [Measure](https://measure.sh) monitors the whole app, from launch and screens to each AI step.

<p align="center">
  <img src="docs/images/home.png" width="250" alt="Home screen" />
  <img src="docs/images/analyzing.png" width="250" alt="Analyzing a recording on the phone" />
  <img src="docs/images/recap.png" width="250" alt="Recap with summary, next steps, timeline and leaderboard" />
</p>

## Tech stack

| | |
| --- | --- |
| **App framework** | [NitroUI](https://nitro-ui.com): native iOS apps in React and TypeScript |
| **Monitoring** | [Measure](https://measure.sh): open-source mobile app monitoring |
| **Speech** | [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) with pyannote, WeSpeaker and NeMo Citrinet |
| **Language model** | [llama.cpp](https://github.com/ggml-org/llama.cpp) with Liquid AI LFM2.5-350M |
| **Storage** | MMKV through `nitro-mmkv` |

## NitroUI

[NitroUI](https://github.com/margelo/nitro-ui) by Margelo renders React components as real UIKit views and connects TypeScript to Swift through Nitro modules. Airtime uses:

- **Native views and navigation.** Every screen is React and TypeScript, drawn with UIKit views, inside a UIKit navigation stack with native back gestures.
- **Nitro modules.** Typed TypeScript specs generate the Swift bindings. [`AirtimeML`](Modules/AirtimeML) handles recording, model downloads, diarization, transcription and the language model. [`MeasureBridge`](Modules/MeasureBridge) exposes the Measure iOS SDK to TypeScript.
- **Native gestures, animations and storage.** Buttons use NitroUI's gesture recognizers, and saved recaps live in MMKV.

NitroUI runs JavaScript on the main thread so it can call UIKit synchronously. Anything slow goes through a Promise-returning native method that runs on its own queue. See [docs/architecture.md](docs/architecture.md).

## On-device AI in production

A model inside a real app shares memory, CPU and the network with everything else, and it has to work on older iPhones too. Airtime 1.1 handles the usual failure points:

| Problem | What Airtime does |
| --- | --- |
| Memory pressure on phones with less RAM | Loads each model right before its step and frees it after |
| A frozen UI during long work | Runs diarization, transcription and the language model off the main thread |
| An oversized language model context | Uses a 4,096-token context and caps the transcript at 1,800 words |
| 285 MB of downloads over weak networks | Resumes interrupted downloads and checks each file's SHA-256 |

## Measure

[Measure](https://github.com/measure-sh/measure) is an open-source platform for monitoring mobile apps in production. Use [Measure Cloud](https://measure.sh) or [host it yourself](https://measure.sh/docs/hosting). In Airtime it records:

- **Crashes and app hangs**, each with a session replay of the screens, events, logs and network calls before it.
- **A trace for every recap**, with a span per step (download, diarize, transcribe, summarize) and attributes such as audio length, speaker count, time to first token and tokens per second.
- **Network requests, memory and launch times**, captured automatically. Measure starts in the app delegate, before any JavaScript runs. Memory is sampled for a small share of sessions unless you raise it in Adaptive Capture.
- **Screen views, custom events and handled errors** from TypeScript, through a small wrapper in [`src/monitoring`](src/monitoring).

[docs/measure-scenarios.md](docs/measure-scenarios.md) compares a naive first release with the current pipeline. In Simulator runs, 1.0 froze the UI on every recap (5 app hangs in 5 runs, 6.3–6.6 seconds each) and 1.1 on none.

## On-device models

The app downloads four models once, on first launch, about 285 MB in total. Each file is checked against its SHA-256 before use.

| Model | Job | Size | Model card | File | License |
| --- | --- | --- | --- | --- | --- |
| pyannote segmentation 3.0 | Finds when someone is speaking | 1.5 MB | [pyannote/segmentation-3.0](https://huggingface.co/pyannote/segmentation-3.0) | [int8 ONNX](https://huggingface.co/csukuangfj/sherpa-onnx-pyannote-segmentation-3-0) | MIT |
| WeSpeaker ResNet34 | Tells voices apart | 26.5 MB | [wenet-e2e/wespeaker](https://github.com/wenet-e2e/wespeaker) | [ONNX](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-recongition-models) | [CC BY 4.0](https://wenet-e2e.github.io/wespeaker/pretrained.html) (follows VoxCeleb) |
| NeMo Citrinet-512 | Speech to text (English) | 38 MB | [NVIDIA NGC](https://catalog.ngc.nvidia.com/orgs/nvidia/teams/nemo/models/stt_en_citrinet_512) | [int8 ONNX](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-ctc-en-citrinet-512) | [NGC Terms of Use](https://catalog.ngc.nvidia.com/orgs/nvidia/teams/nemo/models/stt_en_citrinet_512) |
| Liquid LFM2.5-350M | Writes the summary and next steps | 219 MB | [LiquidAI/LFM2.5-350M](https://huggingface.co/LiquidAI/LFM2.5-350M) | [Q4_0 GGUF](https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF) | [LFM Open License v1.0](https://www.liquid.ai/lfm-license) |

## How it works

```
Record      microphone → 16 kHz mono audio
Diarize     pyannote + WeSpeaker → who spoke when
Transcribe  Citrinet → what each person said
Rank        talk time, turns, longest turn, interruptions
Recap       LFM2.5-350M → a two-sentence summary, then next steps
```

## Getting started

You need an Apple Silicon Mac with Xcode 27 and an iOS Simulator, plus [Bun](https://bun.sh), CMake, wget and git.

```sh
bun install
scripts/setup-ios-vendor.sh
cp ios/MeasureConfig.example.plist ios/NitroUI/MeasureConfig.plist
xcrun simctl list devices available
bun run ios --device <simulator-UDID> --release
```

- `setup-ios-vendor.sh` builds sherpa-onnx and llama.cpp for iOS into `ios/Vendor`. You run it once, and it takes 15 to 25 minutes.
- In `MeasureConfig.plist`, add the API key and URL from the **Apps** section of your Measure dashboard. Without it the app still runs, with Measure turned off.
- Measure samples handled errors at 0% and memory at 0.01% of sessions by default. To see both while testing, raise them in [Adaptive Capture](https://measure.sh/docs/adaptive-capture) on the dashboard.
- `--release` builds the Release configuration, which is what the numbers in the docs were measured with.
- The first launch downloads the models (about 285 MB). Then tap **Try the sample conversation** to analyze a bundled 55-second clip, or **Record a conversation** to use the microphone.

## Project structure

```
src/
  app/            screens
  components/     shared UI
  features/
    models/       model registry and downloads
    pipeline/     the recap pipeline and its 1.0 and 1.1 policies
    recap/        leaderboard and recap prompt
  monitoring/     Measure wrapper and error boundary
  storage/        saved recaps
Modules/
  AirtimeML/      Nitro module: audio, models, sherpa-onnx, llama.cpp
  MeasureBridge/  Nitro module: Measure iOS SDK
ios/              Xcode project
scripts/          native runtime build and sample audio
tests/            unit tests
docs/             architecture and Measure scenarios
```

## Tests

```sh
bun test
bun run typecheck
```

## License

The code is MIT licensed. Each model keeps its own license, listed in [On-device models](#on-device-models).
