"""Erzeugt die Stimmen in docs/audio/woche1 (MP3, 16 kHz, mono, 48 kbit/s; dazu je eine langsame Fassung).

Modell: facebook/mms-tts-zza (CC BY-NC 4.0) als ONNX aus
https://huggingface.co/willwade/mms-tts-multilingual-models-onnx, Ordner zza (model.onnx, tokens.txt).

    pip install sherpa-onnx numpy        # dazu ffmpeg
    python3 tools/stimmen.py <Ordner mit model.onnx und tokens.txt>
"""
import pathlib
import subprocess
import sys

import numpy as np
import sherpa_onnx

# Klein geschrieben, ı → i: So kennt das Modell die Zeichen. Reihenfolge wie in docs/pack.js.
SENTENCES = [
    "ma ve xêr di", "xêr be silamet", "namê to çiko", "namê mi heseno", "çituria",
    "ti wes be ez rindane", "ti koti rawa", "ez pilemoriye rawane", "ti koti nisena ro", "xatir be to",
]
OUT = pathlib.Path(__file__).resolve().parent.parent / "docs/audio/woche1"


def mp3(samples, rate, path, tempo=None):
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
         *(["-af", f"atempo={tempo}"] if tempo else []),
         "-ar", "16000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "48k", str(path)],
        input=np.asarray(samples, dtype="<f4").tobytes(), check=True)


def main(model):
    model = pathlib.Path(model)
    known = {line.rstrip("\n").rsplit(" ", 1)[0] for line in (model / "tokens.txt").open(encoding="utf-8")}
    missing = set("".join(SENTENCES)) - known
    if missing:
        sys.exit(f"Das Modell kennt diese Zeichen nicht: {sorted(missing)}")
    vits = sherpa_onnx.OfflineTtsVitsModelConfig(model=str(model / "model.onnx"), lexicon="", tokens=str(model / "tokens.txt"))
    tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(vits=vits, num_threads=2)))
    OUT.mkdir(parents=True, exist_ok=True)
    for i, text in enumerate(SENTENCES, 1):
        a = tts.generate(text, sid=0, speed=1.0)
        peak = float(np.max(np.abs(a.samples))) if len(a.samples) else 0
        if peak < 0.01:
            sys.exit(f"Kein Ton für: {text}")
        mp3(a.samples, a.sample_rate, OUT / f"{i:02}.mp3")
        mp3(a.samples, a.sample_rate, OUT / f"{i:02}-langsam.mp3", 0.75)
        print(f"{i:02} {text!r}: {len(a.samples) / a.sample_rate:.2f} s, Spitze {peak:.2f}")


if __name__ == "__main__":
    main(sys.argv[1])
