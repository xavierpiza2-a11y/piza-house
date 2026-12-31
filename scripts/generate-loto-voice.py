#!/usr/bin/env python3
import concurrent.futures
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = json.loads((ROOT / "scripts/loto-voices-spec.json").read_text())

UNITS = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf",
         "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept",
         "dix-huit", "dix-neuf"]
TENS = {20: "vingt", 30: "trente", 40: "quarante", 50: "cinquante", 60: "soixante"}

def number_fr(n: int) -> str:
    if n < 20:
        return UNITS[n]
    if n < 70:
        ten, unit = divmod(n, 10)
        base = TENS[ten * 10]
        if unit == 0:
            return base
        return f"{base} et un" if unit == 1 else f"{base}-{UNITS[unit]}"
    if n < 80:
        rest = n - 60
        return "soixante et onze" if rest == 11 else f"soixante-{UNITS[rest]}"
    if n == 80:
        return "quatre-vingts"
    rest = n - 80
    return f"quatre-vingt-{UNITS[rest]}"

def run(cmd, **kwargs):
    return subprocess.run(cmd, check=True, text=True, capture_output=True, **kwargs)

def duration(path: Path) -> float:
    out = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)]).stdout.strip()
    return float(out)

def valid(path: Path) -> bool:
    try:
        return path.exists() and path.stat().st_size > 3000 and 0.35 < duration(path) < 12
    except Exception:
        return False

def generate_one(job):
    voice_id, voice, rel, text = job
    out = ROOT / "public/audio/loto-voices" / voice_id / rel
    out.parent.mkdir(parents=True, exist_ok=True)
    if valid(out):
        return rel, duration(out), out.stat().st_size, "existing"
    last_error = None
    for attempt in range(3):
        with tempfile.TemporaryDirectory(prefix="loto-voice-") as td:
            raw = Path(td) / "raw.mp3"
            try:
                run([
                    "/opt/hatch/bin/tts", "speak",
                    "--voice", voice["ttsVoice"],
                    "--language", "fr",
                    "--speed", str(voice["speed"]),
                    "--output", str(raw),
                    "--text-stdin",
                ], input=text, timeout=180)
                # Trim only outer silence, normalize to the classic bank level,
                # then encode at the same practical size as the existing bank.
                run([
                    "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(raw),
                    "-af",
                    "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,"
                    "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse,"
                    "loudnorm=I=-17:TP=-1.9:LRA=11",
                    "-ar", "48000", "-ac", "1", "-codec:a", "libmp3lame", "-b:a", "64k",
                    str(out),
                ], timeout=120)
                if not valid(out):
                    raise RuntimeError(f"invalid generated file {out}")
                return rel, duration(out), out.stat().st_size, "generated"
            except Exception as exc:  # retry transient synthesis/encode failures
                last_error = exc
    raise RuntimeError(f"{voice_id} {rel}: {last_error}")

def main():
    if len(sys.argv) != 3:
        raise SystemExit("usage: generate-loto-voice.py VOICE_ID PREVIEW_SOURCE")
    voice_id, preview_source = sys.argv[1], Path(sys.argv[2])
    voice = SPEC["voices"][voice_id]
    jobs = []
    for n in range(1, 91):
        expr = SPEC["expressions"].get(str(n))
        text = f"{expr}, le {number_fr(n)} !" if expr else f"Le {number_fr(n)} !"
        jobs.append((voice_id, voice, f"numbers/{n}.mp3", text))
    for category in ("suspense", "quine", "double", "carton"):
        for i, text in enumerate(voice["phrases"][category], 1):
            jobs.append((voice_id, voice, f"events/{category}-{i}.mp3", text))
    for i, text in enumerate(voice["phrases"]["relance"], 1):
        jobs.append((voice_id, voice, f"events/relance-{i}.mp3", text))

    results = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        futures = [pool.submit(generate_one, job) for job in jobs]
        for future in concurrent.futures.as_completed(futures):
            result = future.result()
            results.append(result)
            print(result[0], round(result[1], 3), result[2], result[3], flush=True)

    preview = ROOT / "public/audio/loto-voices" / voice_id / "preview.mp3"
    preview.parent.mkdir(parents=True, exist_ok=True)
    run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(preview_source),
        "-af", "loudnorm=I=-17:TP=-1.9:LRA=11",
        "-ar", "48000", "-ac", "1", "-codec:a", "libmp3lame", "-b:a", "64k", str(preview),
    ])
    manifest = {
        "voice": voice_id,
        "files": len(results) + 1,
        "numbers": 90,
        "events": 28,
        "relances": 7,
        "previewDuration": duration(preview),
        "totalBytes": sum(r[2] for r in results) + preview.stat().st_size,
        "minDuration": min(r[1] for r in results),
        "maxDuration": max(r[1] for r in results),
    }
    (preview.parent / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps(manifest, indent=2))

if __name__ == "__main__":
    main()
