# Measure scenarios: Airtime 1.0 and 1.1

Airtime 1.0 was written the obvious way. It works on a simulator and on a new phone. The table lists each 1.0 choice, how it can fail on real devices, the Measure features that surface it (as described in [Measure's docs](https://measure.sh/docs)), and the 1.1 change. Observed results are in the last section. Both policies live in [`src/features/pipeline/policy.ts`](../src/features/pipeline/policy.ts).

| 1.0 choice | How it fails | What Measure records | 1.1 change |
| --- | --- | --- | --- |
| Diarize synchronously from JavaScript (`diarizeOnMainThread`) | NitroUI runs JS on the main thread, so the UI freezes for the whole diarization. When that lasts longer than Measure's hang threshold (2 seconds by default), it is reported as an app hang. | An **app hang** with how long the main thread was blocked and where, whether the app recovered, and a session replay leading to it (screen views, `recap_started`, the `diarize` span with `main_thread: true`). | Promise-based `diarize` on a background queue, with progress. |
| Load all three model groups at launch and keep them (`preloadModelsAtLaunch`, no unloading) | Memory stays high for the whole session. On phones with less RAM iOS ends the app for using too much memory. | Higher **memory** readings in the session replay and on the Memory page. On a physical device, a session is flagged for high memory when a reading reaches 75% of the app's estimated memory limit (available memory isn't recorded in the Simulator). A `models_preload` span appears on every launch. | Load each model right before its stage and free it right after. |
| 32,768-token context for the language model | The KV cache is sized for the full context, which costs memory that a 2-minute recap never uses. | `summarize` span with `context_tokens: 32768` next to the memory readings for the same session. | 4,096 tokens, with the transcript capped at 1,800 words. |
| Home loads and parses every saved recap, full transcripts included, each time it appears | Fine with a few recaps. As the history grows, opening Home and coming back to it gets slower, on the main thread. Nothing to do with the models: an ordinary app bug. | The `history_load` span's duration rising with its `recap_count` attribute, in traces and in the session replay. | Store a small summary per recap for the list. Load the full recap only when it's opened. |
| Downloads restart from zero after a failure | A 219 MB download over a weak connection keeps failing near the end. | **HTTP events** for the download URLs (Measure tracks URLSession automatically) with status, duration and failure reason, failed `model_download` spans, and `recap_failed` events. | URLSession resume data is kept and the next attempt continues. |

## Reproduce

1. Set `ACTIVE_POLICY` in [`src/config.ts`](../src/config.ts) to `firstRelease`, set the app version to 1.0 in Xcode, and run the sample conversation a few times.
2. Switch to `productionReady`, set the version to 1.1, and repeat.
3. In Measure, compare the two versions: app hangs, the `recap` trace and its child spans, memory, and network events for `huggingface.co`.

For bad network conditions, use the Network Link Conditioner (Xcode → Additional Tools) with the "3G" or "Very Bad Network" profile while the models download.

## Results

Filled in from real Simulator sessions once both versions have run.
