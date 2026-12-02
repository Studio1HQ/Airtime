# Airtime

**Who talked the most?** Airtime records a conversation, figures out who spoke when, transcribes it, ranks everyone by talk time and writes a short recap. All of it runs on the phone, and no audio ever leaves the device.

Airtime is a complete app, not a model demo: recording, a history of saved recaps, navigation, settings, model downloads and storage, with on-device AI as one feature inside it. Measure monitors the whole app, from launch and screens to the AI steps.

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

[NitroUI](https://github.com/margelo/nitro-ui) by Margelo renders React components as real UIKit views and connects TypeScript to Swift through Nitro modules.

What Airtime uses:

- **Native views and layout.** Every screen is React and TypeScript, drawn with UIKit views and laid out by the Starlight layout engine.
- **Native navigation.** A UIKit navigation stack with native back gestures and titles.
- **Nitro modules.** Typed TypeScript specs generate the bindings to Swift. Airtime has two:
  - [`AirtimeML`](Modules/AirtimeML): microphone recording, model downloads, speaker diarization, transcription and the language model;
  - [`MeasureBridge`](Modules/MeasureBridge): monitoring from TypeScript.
- **Native gestures and animations.** Buttons use NitroUI's gesture recognizers and native view animations.
- **Local storage.** Saved recaps live in MMKV.

## On-device AI in production

Recent iPhones are good at running small models. Shipping one inside a real app is a different job: a grocery app that reads receipts, a messaging app that summarizes a group chat, or a meeting tool like Airtime. The model shares memory, CPU and the network with the rest of the app, and it has to work on older and cheaper iPhones and older iOS versions too, not only the latest ones.

The problems that come with this usually don't show up in the simulator or on a new iPhone:

- **Memory.** Speech models and a language model all need memory. On phones with less RAM, iOS ends apps that use too much.
- **Speed.** A step that takes a second on a recent phone can take many seconds on an older one, and the user sees a slow or frozen screen.
- **Main-thread work.** NitroUI runs JavaScript on the main thread so it can call UIKit synchronously. A long synchronous call from JavaScript freezes the UI.
- **Downloads.** About 285 MB of models has to arrive over whatever network the user has. Weak connections fail partway through.

Airtime is built to handle these:
- models load only for the step that needs them and are freed after;
- the heavy work runs off the main thread;
- the language model context is sized for the job;
- interrupted downloads resume.

Measure shows whether that holds up on real users' phones, by device, app version and session.

## Measure

[Measure](https://github.com/measure-sh/measure) is an open-source platform for monitoring mobile apps in production. Use [Measure Cloud](https://measure.sh) or [host it yourself](https://measure.sh/docs/hosting).

What it captures in Airtime, across the app and the AI inside it:

- **Crashes and app hangs**, each with a session replay: the screens, events, logs and network calls that led up to it.
- **Performance traces.** Every recap is one trace, with a span for each step: model download, speaker detection, transcription and recap writing. Spans carry details such as audio length, speaker count, time to first token and tokens per second.
- **Network monitoring.** Model downloads are recorded with their duration, status and failures.
- **Memory usage**, in each session replay and compared across app versions and devices.
- **Launch times.** Cold, warm and hot launches are tracked automatically. Measure starts in the app delegate, before any JavaScript runs.
- **Custom events, screen views and handled errors**, shown in order in each session replay: recordings started and stopped, microphone permission, recaps completed or failed.
- **App spans** such as `history_load`, which times loading the saved recaps on the Home screen.

The Measure iOS SDK is connected to TypeScript through the [`MeasureBridge`](Modules/MeasureBridge) Nitro module. App code uses it through a small wrapper in [`src/monitoring`](src/monitoring).

[docs/measure-scenarios.md](docs/measure-scenarios.md) walks through two versions of the pipeline, a first release and an improved one, and what Measure shows for each. In Simulator runs, 1.0 froze the UI on every recap (5 app hangs in 5 runs, 6.3–6.6 seconds each) and 1.1 on none.

## On-device models

The app downloads four models once, on first launch, about 285 MB in total. Each file is checked against its SHA-256 before use.

| Model | Job | Size | Model card | File | License |
| --- | --- | --- | --- | --- | --- |
| pyannote segmentation 3.0 | Finds when someone is speaking | 1.5 MB | [pyannote/segmentation-3.0](https://huggingface.co/pyannote/segmentation-3.0) | [int8 ONNX](https://huggingface.co/csukuangfj/sherpa-onnx-pyannote-segmentation-3-0) | MIT |
| WeSpeaker ResNet34 | Tells voices apart | 26.5 MB | [wenet-e2e/wespeaker](https://github.com/wenet-e2e/wespeaker) | [ONNX](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-recongition-models) | Apache-2.0 |
| NeMo Citrinet-512 | Speech to text (English) | 38 MB | [NVIDIA NGC](https://catalog.ngc.nvidia.com/orgs/nvidia/teams/nemo/models/stt_en_citrinet_512) | [int8 ONNX](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-ctc-en-citrinet-512) | Apache-2.0 |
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

You need an Apple Silicon Mac with Xcode 27 and an iOS Simulator, plus [Bun](https://bun.sh), CMake and wget.

```sh
bun install
scripts/setup-ios-vendor.sh
cp ios/MeasureConfig.example.plist ios/NitroUI/MeasureConfig.plist
bun run ios --device <simulator-UDID>
```

- `setup-ios-vendor.sh` builds sherpa-onnx and llama.cpp for iOS. You only run it once, and it takes about 20 minutes.
- In `MeasureConfig.plist`, add the API key and URL from the **Apps** section of your Measure dashboard.

Tap **Try the sample conversation** to analyze a 55-second clip bundled with the app, or **Record a conversation** to use the microphone.

## Project structure

```
src/
  app/            screens
  components/     shared UI
  features/
    models/       model registry and downloads
    pipeline/     the recap pipeline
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
