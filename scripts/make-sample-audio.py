#!/usr/bin/env python3
"""Builds the bundled demo conversation: two macOS system voices planning a release.

Writes ios/NitroUI/Sample/sample-conversation.wav (16 kHz, mono, 16-bit), the format the
diarizer and transcriber expect. Speaker 2 interrupts once, so the leaderboard has an
interruption to count. Needs macOS `say` and ffmpeg.

    python3 scripts/make-sample-audio.py
"""
import pathlib
import subprocess
import tempfile

VOICES = {"A": "Samantha", "B": "Daniel"}

# (speaker, text, gap before this line in seconds; negative = starts before the previous line ends)
SCRIPT = [
    ("A", "Okay, quick check before the release on Friday. The new recap screen is done, the leaderboard works, "
          "and I tested it on my phone this morning. I think we are in good shape.", 0.0),
    ("B", "Nice. What about older phones? Last time the model download took forever on cellular.", 0.6),
    ("A", "Right, so the download now resumes if it gets cut off, and we pick the smaller model when the phone "
          "has four gigabytes of memory or less. That should also stop the crashes we saw on older devices, "
          "because we free each model as soon as its step is done instead of keeping everything loaded and", 0.5),
    ("B", "Sorry, but did anyone actually check that on a real device?", -1.2),
    ("A", "Fair point. Not yet.", 0.4),
    ("B", "Then let's do that tomorrow. I'll borrow the old test phone from the office and run five recordings.", 0.5),
    ("A", "Deal. And I'll watch the traces in Measure to compare the first token time with the last version.", 0.5),
    ("B", "Perfect. If it looks good, we ship on Friday.", 0.5),
]

RATE = 16000


def main() -> None:
    root = pathlib.Path(__file__).resolve().parent.parent
    out = root / "ios" / "NitroUI" / "Sample" / "sample-conversation.wav"
    out.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as tmp:
        clips = []
        for index, (speaker, text, _gap) in enumerate(SCRIPT):
            aiff = pathlib.Path(tmp) / f"{index}.aiff"
            wav = pathlib.Path(tmp) / f"{index}.wav"
            subprocess.run(["say", "-v", VOICES[speaker], "-o", str(aiff), text], check=True)
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(aiff), "-ar", str(RATE), "-ac", "1", str(wav)], check=True)
            clips.append(wav)

        # Place each clip on a timeline, then mix, so the interruption overlaps the line before it.
        starts, cursor = [], 0.0
        for (speaker, _text, gap), clip in zip(SCRIPT, clips):
            start = max(cursor + gap, 0.0)
            starts.append(start)
            cursor = start + duration(clip)

        inputs, filters = [], []
        for index, (clip, start) in enumerate(zip(clips, starts)):
            inputs += ["-i", str(clip)]
            delay = int(start * 1000)
            filters.append(f"[{index}]adelay={delay}|{delay}[a{index}]")
        mix = "".join(f"[a{i}]" for i in range(len(clips)))
        filters.append(f"{mix}amix=inputs={len(clips)}:normalize=0,apad=pad_dur=0.8[out]")
        subprocess.run(
            ["ffmpeg", "-loglevel", "error", "-y", *inputs, "-filter_complex", ";".join(filters), "-map", "[out]",
             "-ar", str(RATE), "-ac", "1", "-sample_fmt", "s16", str(out)],
            check=True,
        )

    print(f"Wrote {out.relative_to(root)} ({duration(out):.1f} s)")
    for (speaker, text, _gap), start in zip(SCRIPT, starts):
        print(f"  {start:6.2f}s  {VOICES[speaker]:<8} {text[:60]}")


def duration(path: pathlib.Path) -> float:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        check=True, capture_output=True, text=True,
    )
    return float(result.stdout.strip())


if __name__ == "__main__":
    main()
