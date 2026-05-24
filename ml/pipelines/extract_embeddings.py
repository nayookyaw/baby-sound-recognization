"""Precompute YAMNet embeddings for every clip in manifest.parquet.

Stores one .npy per clip under ml/data/embeddings/{clip_id}.npy.
The .npy is shape (n_frames, 1024) — average-pool over frames at training time.

Run: python pipelines/extract_embeddings.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import soundfile as sf
import tensorflow as tf
import tensorflow_hub as hub
from tqdm import tqdm

from .common import DATA_EMBEDDINGS, ROOT, SAMPLE_RATE

YAMNET_URL = "https://tfhub.dev/google/yamnet/1"


def main() -> int:
    manifest_path = ROOT / "data" / "manifest.parquet"
    if not manifest_path.exists():
        print(f"Run pipelines/build_manifest.py first — missing {manifest_path}",
              file=sys.stderr)
        return 2

    df = pd.read_parquet(manifest_path)
    DATA_EMBEDDINGS.mkdir(parents=True, exist_ok=True)
    print(f"Loading YAMNet ...")
    yamnet = hub.load(YAMNET_URL)

    new = 0
    skipped_existing = 0
    failures = 0
    for row in tqdm(df.itertuples(), total=len(df), desc="embeddings"):
        out_path = DATA_EMBEDDINGS / f"{row.clip_id}.npy"
        if out_path.exists():
            skipped_existing += 1
            continue
        wav_path = ROOT / "data" / row.path
        try:
            wav, sr = sf.read(wav_path, dtype="float32")
            if wav.ndim > 1:
                wav = wav.mean(axis=1)
            if sr != SAMPLE_RATE:
                import librosa
                wav = librosa.resample(wav, orig_sr=sr, target_sr=SAMPLE_RATE)
            if len(wav) < int(0.96 * SAMPLE_RATE):
                pad = int(0.96 * SAMPLE_RATE) - len(wav)
                wav = np.pad(wav, (0, pad))
            _, embeddings, _ = yamnet(wav)
            np.save(out_path, embeddings.numpy().astype(np.float32))
            new += 1
        except Exception as e:
            print(f"  skipping {row.clip_id}: {e}", file=sys.stderr)
            failures += 1

    print(f"Wrote {new} new embeddings. Existed: {skipped_existing}. Failures: {failures}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
