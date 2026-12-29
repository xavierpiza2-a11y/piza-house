#!/usr/bin/env python3
"""Génère les sons du compte à rebours de départ Piza-House.

Aucun échantillon externe : synthèse déterministe, sons libres de
droits pour l'application. Sortie MP3 stéréo 44,1 kHz dans
public/audio/countdown/ : bip court à chaque chiffre (5 à 1),
accord montant au GO.
"""
from pathlib import Path
import subprocess, tempfile, wave
import numpy as np

SR = 44100
OUT = Path(__file__).resolve().parents[1] / "public/audio/countdown"


def tone(freq, dur, harmonics=((1, 1.0), (2, 0.35), (3, 0.12))):
    x = np.arange(int(SR * dur)) / SR
    y = np.zeros_like(x)
    for mult, amp in harmonics:
        y += amp * np.sin(2 * np.pi * freq * mult * x)
    # Enveloppe douce : attaque nette mais sans clic, queue fondue.
    env = np.ones_like(x)
    attack = int(0.008 * SR)
    release = int(min(0.09, dur * 0.45) * SR)
    env[:attack] = np.linspace(0, 1, attack) ** 1.5
    env[-release:] *= np.linspace(1, 0, release) ** 1.5
    return y * env


def stereo(x):
    return np.column_stack((x, x))


def save(name, x):
    x = np.asarray(x, float)
    x -= np.mean(x, axis=0)
    peak = np.max(np.abs(x)) or 1
    x = x / peak * 0.82
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav") as f:
        pcm = (np.clip(x, -1, 1) * 32767).astype("<i2")
        with wave.open(f.name, "wb") as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes(pcm.tobytes())
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", f.name,
             "-codec:a", "libmp3lame", "-b:a", "96k", str(OUT / f"{name}.mp3")],
            check=True,
        )
    print(name, round(len(x) / SR, 2), "s")


def beep():
    # Bip d'attente : la 880 Hz, court et clair, identique pour 5 à 1.
    return stereo(tone(880, 0.22))


def go():
    # GO : accord montant mi-sol-do aigu, plus long et plus joyeux.
    dur = 0.65
    buf = np.zeros(int(SR * dur))
    for start, freq in [(0.0, 659.25), (0.09, 783.99), (0.18, 1046.5)]:
        note = tone(freq, dur - start)
        i = int(start * SR)
        buf[i:i + len(note)] += note
    # Renfort de la note finale à l'octave.
    final = tone(2093, 0.4, harmonics=((1, 0.35), (2, 0.1)))
    i = int(0.18 * SR)
    buf[i:i + len(final)] += final
    return stereo(buf)


if __name__ == "__main__":
    save("beep", beep())
    save("go", go())
