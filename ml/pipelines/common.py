"""Shared helpers for ingest pipelines."""
from __future__ import annotations

import hashlib
from pathlib import Path

import numpy as np
import soundfile as sf

SAMPLE_RATE = 16000
TARGET_PEAK_DBFS = -3.0

ROOT = Path(__file__).resolve().parents[1]
DATA_RAW = ROOT / "data" / "raw"
DATA_PROCESSED = ROOT / "data" / "processed"
DATA_EMBEDDINGS = ROOT / "data" / "embeddings"


def clip_id_from_path(path: Path) -> str:
    return hashlib.sha1(str(path).encode("utf-8")).hexdigest()[:16]


def peak_normalize(wav: np.ndarray, target_dbfs: float = TARGET_PEAK_DBFS) -> np.ndarray:
    peak = float(np.max(np.abs(wav)) + 1e-9)
    target_amp = 10 ** (target_dbfs / 20.0)
    return (wav / peak) * target_amp


def load_resample_mono(path: Path, target_sr: int = SAMPLE_RATE) -> np.ndarray:
    import librosa
    wav, _ = librosa.load(str(path), sr=target_sr, mono=True)
    return wav.astype(np.float32)


def save_processed(wav: np.ndarray, clip_id: str, subfolder: str) -> Path:
    out_dir = DATA_PROCESSED / subfolder
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"{clip_id}.wav"
    sf.write(out_path, wav, SAMPLE_RATE, subtype="PCM_16")
    return out_path


def duration_seconds(wav: np.ndarray, sr: int = SAMPLE_RATE) -> float:
    return float(len(wav)) / float(sr)
