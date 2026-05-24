"""Sanity check: load YAMNet from TF Hub and produce an embedding from a sample WAV.

Run: python scripts/sanity_yamnet.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import soundfile as sf
import tensorflow as tf
import tensorflow_hub as hub

YAMNET_URL = "https://tfhub.dev/google/yamnet/1"
SAMPLE_RATE = 16000


def synth_sample_wav(duration_s: float = 2.0) -> np.ndarray:
    t = np.linspace(0, duration_s, int(duration_s * SAMPLE_RATE), endpoint=False)
    tone = 0.2 * np.sin(2 * np.pi * 440 * t).astype(np.float32)
    return tone


def main() -> int:
    print(f"Loading YAMNet from {YAMNET_URL} ...")
    model = hub.load(YAMNET_URL)

    wav = synth_sample_wav()
    print(f"Input waveform: shape={wav.shape}, sr={SAMPLE_RATE}, dtype={wav.dtype}")

    scores, embeddings, log_mel = model(wav)
    print(f"YAMNet loaded — embedding shape: {tuple(embeddings.shape)}")
    print(f"  scores shape:       {tuple(scores.shape)}")
    print(f"  log-mel shape:      {tuple(log_mel.shape)}")
    print(f"  TF version:         {tf.__version__}")

    out_dir = Path(__file__).resolve().parents[1] / "data" / "processed"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "_sanity_tone.wav"
    sf.write(out_path, wav, SAMPLE_RATE)
    print(f"Wrote test tone to {out_path}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
