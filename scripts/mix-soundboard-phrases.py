#!/usr/bin/env python3
"""Mixage local des phrases d'animateur de la soundboard.

Entrée : un dossier contenant les voix brutes `phrase-*-raw.mp3`
générées par synthèse vocale. Sortie : `public/audio/soundboard/phrase-*.mp3`,
voix devant, ambiance de soirée originale en arrière-plan, aucun
échantillon externe.
"""
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/audio/soundboard"
RAW = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/piza-soundboard-phrases")

# phrase -> (effet d'ambiance, volume de l'ambiance, délai voix en ms)
MIXES = {
    "phrase-bravo": ("applause", 0.16, 120),
    "phrase-suspense": ("dramatic", 0.13, 80),
    "phrase-gagne": ("victory", 0.14, 100),
    "phrase-oh-non": ("sad", 0.11, 80),
    "phrase-applaudit": ("applause", 0.20, 80),
    "phrase-derniere-manche": ("drumroll", 0.11, 120),
    "phrase-a-vous": ("fanfare", 0.09, 80),
    "phrase-qui-va-gagner": ("dramatic", 0.10, 100),
}

for phrase, (bed, bed_volume, delay_ms) in MIXES.items():
    voice = RAW / f"{phrase}-raw.mp3"
    if not voice.exists():
        raise SystemExit(f"Voix brute manquante : {voice}")
    effect = OUT / f"{bed}.mp3"
    # Voix nettoyée et centrée, ambiance stéréo duckée, fondu de sortie,
    # limiteur doux : une seule piste finale par phrase.
    filt = (
        "[0:a]aresample=44100,pan=stereo|c0=c0|c1=c0,"
        "highpass=f=75,acompressor=threshold=-18dB:ratio=3:attack=5:release=120,"
        f"adelay={delay_ms}|{delay_ms},volume=1.12[voice];"
        f"[1:a]aresample=44100,volume={bed_volume},"
        "afade=t=in:st=0:d=0.08[bed];"
        "[voice][bed]amix=inputs=2:duration=longest:dropout_transition=0,"
        "alimiter=limit=0.92,afade=t=out:st=2.55:d=0.45[out]"
    )
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(voice), "-i", str(effect),
            "-filter_complex", filt, "-map", "[out]",
            "-t", "3.05", "-codec:a", "libmp3lame", "-b:a", "160k",
            str(OUT / f"{phrase}.mp3"),
        ],
        check=True,
    )
    print(phrase, "mixée avec", bed)
