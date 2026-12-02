# Measure scenarios: Airtime 1.0 and 1.1

Airtime 1.0 was written the obvious way. It works on a simulator and on a new phone. The table lists each 1.0 choice, how it can fail on real devices, the Measure features that surface it (as described in [Measure's docs](https://measure.sh/docs)), and the 1.1 change. Observed results are in the last section. Both policies live in [`src/features/pipeline/policy.ts`](../src/features/pipeline/policy.ts).

| 1.0 choice | How it fails | What Measure records | 1.1 change |
| --- | --- | --- | --- |
| Diarize synchronously from JavaScript (`diarizeOnMainThread`) | NitroUI runs JS on the main thread, so the UI freezes for the whole diarization. When that lasts longer than Measure's hang threshold (2 seconds by default), it is reported as an app hang. | An **app hang** with how long the main thread was blocked and where, whether the app recovered, and a session replay leading to it (screen views, `recap_started`, the `diarize` span with `main_thread: true`). | Promise-based `diarize` on a background queue, with progress. |
| Load all three model groups at launch and keep them (`preloadModelsAtLaunch`, no unloading) | Memory stays high for the whole session. On phones with less RAM iOS ends the app for using too much memory. | Higher **memory** readings in the session replay and on the Memory page. On a physical device, a session is flagged for high memory when a reading reaches 75% of the app's estimated memory limit (available memory isn't recorded in the Simulator). Memory is sampled for 0.01% of sessions by default, so raise the rate in Adaptive Capture first. A `models_preload` span appears on every launch. | Load each model right before its stage and free it right after. |
| 32,768-token context for the language model | The KV cache is sized for the full context, which costs memory that a 2-minute recap never uses. | `summarize` span with `context_tokens: 32768` next to the memory readings for the same session. | 4,096 tokens, with the transcript capped at 1,800 words. |
| Home loads and parses every saved recap, full transcripts included, each time it appears | Fine with a few recaps. As the history grows, opening Home and coming back to it gets slower, on the main thread. Nothing to do with the models: an ordinary app bug. | The `history_load` span's duration rising with its `recap_count` attribute, in traces and in the session replay. | Not changed yet. 1.1 still loads every recap; storing a small summary per recap for the list is the planned fix. |
| Downloads restart from zero after a failure | A 219 MB download over a weak connection keeps failing near the end. | **HTTP events** for the download URLs (Measure tracks URLSession automatically) with status, duration and failure reason, failed `model_download` spans, and `recap_failed` events. | URLSession resume data is kept and the next attempt continues. |

## Reproduce

1. Set `ACTIVE_POLICY` in [`src/config.ts`](../src/config.ts) to `firstRelease`, set the app version to 1.0 in Xcode, and run the sample conversation a few times.
2. Switch to `productionReady`, set the version to 1.1, and repeat.
3. In Measure, compare the two versions: app hangs, the `recap` trace and its child spans, memory, and network events for `huggingface.co` and `github.com` (WeSpeaker comes from GitHub).

Measure's defaults sample handled errors at 0% and memory at 0.01% of sessions. Raise both in [Adaptive Capture](https://measure.sh/docs/adaptive-capture) before a test run, or `recap_failed` errors and memory readings won't show up.

For bad network conditions, use the Network Link Conditioner (Xcode → Additional Tools) with the "3G" or "Very Bad Network" profile while the models download.

## Results

Five runs of the bundled 55-second sample conversation per version, on 2 December 2026. Device: iPhone 17 Pro Simulator, iOS 27.2, Release build, models already downloaded, Measure iOS SDK 0.18.0. Each run was a fresh launch with `AIRTIME_DEMO=sample`. All numbers below are read from Measure.

| | 1.0 (`firstRelease`) | 1.1 (`productionReady`) |
| --- | --- | --- |
| App hangs | **5 in 5 recap sessions**, 6.26–6.62 s each, all on the main thread, all recovered | **0**. App-hang-free sessions: 100% |
| `diarize` span | 6.4 s, `main_thread: true` | 6.3 s, `main_thread: false` |
| `recap` trace (median) | 15.0 s (14.9–15.3) | 16.2 s (16.1–16.9) |
| `models_preload` span | 0.7–1.8 s on a plain launch; 6.5–6.9 s when a recap started at launch and competed with it | none |
| `summarize` span | `context_tokens: 32768`, 1.8 s to first token | `context_tokens: 4096`, 1.8 s to first token |
| Summary output | Same 168-word transcript, 569 prompt tokens, 3 next steps | Same |

What this shows:

- **The hang is real and Measure catches every one.** Each 1.0 hang lines up with the `diarize` span in the session timeline: `recap_started`, the Processing screen, then an app hang about 2 seconds in (Measure's default threshold), then the Recap screen once diarization ends. Session replay is available for all five. In 1.1 the same work takes the same 6.3 seconds, but on a background queue, and no hangs were recorded.
- **1.1 is about 1.2 seconds slower per recap**, and the trace shows why: the `transcribe` and `summarize` spans each have a `model_loaded` checkpoint 0.5–0.7 seconds after they start, because models load right before their stage instead of at launch. That's the trade for not holding every model in memory for the whole session, and the trace makes the cost visible instead of guessed.
- **1.0 loads every model on every launch** (`models_preload`): 0.7–1.8 seconds on a plain launch, even when the user only opens the app to read an old recap. In these demo runs the preload overlapped the recap the demo started, so those launches show 6.5–6.9 seconds.

What these runs don't show:

- **Memory.** Measure recorded no memory readings for these sessions. Memory is sampled for 0.01% of sessions by default, and the sampling rate wasn't raised for this round. The Simulator also doesn't report available memory, so high-memory flags can't fire there. The memory and 32K-context rows need a raised sampling rate and a physical device, ideally an older one.
- **History growth.** `history_load` stayed at 0 ms with about 30 saved recaps. The slowdown needs a much longer history to show.
- **Downloads.** Models were already on the Simulator, so no `model_download` spans or HTTP events ran in this round. Repeating it with the models deleted and the Network Link Conditioner on would cover that row.
- **Readable stack traces.** The hang stacks show NitroUI frames as raw addresses because no dSYM was uploaded, and small offset differences split the five hangs into four groups. Uploading dSYMs with the build would symbolicate them and group them as one issue.
