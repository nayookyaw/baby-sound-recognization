"""Training-time augmentation for waveforms.

Applied BEFORE YAMNet embedding extraction during training. For the cached-embeddings
training path we currently use, we apply waveform augmentation upstream and re-embed.

Strategies (matches docs/ML_AND_DATASETS.md §3):
  - SpecAugment (time + freq masking on log-mel)
  - Additive noise mixing at SNR uniform[5, 20] dB
  - Pitch shift +/- 2 semitones (p=0.3)
  - Time stretch 0.9-1.1x (p=0.3)
  - Random 5s crop
  - Volume jitter +/- 6 dB
"""
from __future__ import annotations

import random
from pathlib import Path

import numpy as np

try:
    import librosa
except ImportError:
    librosa = None  # type: ignore

from .common import SAMPLE_RATE


def random_crop(wav: np.ndarray, duration_s: float = 5.0) -> np.ndarray:
    target = int(duration_s * SAMPLE_RATE)
    if len(wav) <= target:
        pad = target - len(wav)
        return np.pad(wav, (0, pad))
    start = random.randint(0, len(wav) - target)
    return wav[start:start + target]


def volume_jitter(wav: np.ndarray, db_range: float = 6.0) -> np.ndarray:
    gain_db = random.uniform(-db_range, db_range)
    return wav * (10 ** (gain_db / 20.0))


def add_noise(wav: np.ndarray, noise: np.ndarray, snr_db: float) -> np.ndarray:
    if len(noise) < len(wav):
        reps = int(np.ceil(len(wav) / len(noise)))
        noise = np.tile(noise, reps)
    noise = noise[:len(wav)]

    sig_power = float(np.mean(wav ** 2) + 1e-12)
    noise_power = float(np.mean(noise ** 2) + 1e-12)
    target_noise_power = sig_power / (10 ** (snr_db / 10.0))
    scale = float(np.sqrt(target_noise_power / noise_power))
    return wav + scale * noise


def pitch_shift(wav: np.ndarray, semitones: float) -> np.ndarray:
    if librosa is None:
        return wav
    return librosa.effects.pitch_shift(wav, sr=SAMPLE_RATE, n_steps=semitones)


def time_stretch(wav: np.ndarray, rate: float) -> np.ndarray:
    if librosa is None:
        return wav
    return librosa.effects.time_stretch(wav, rate=rate)


def augment_waveform(wav: np.ndarray, noise_pool: list[np.ndarray] | None = None) -> np.ndarray:
    wav = random_crop(wav, duration_s=5.0)
    if random.random() < 0.3:
        wav = pitch_shift(wav, random.uniform(-2, 2))
    if random.random() < 0.3:
        wav = time_stretch(wav, random.uniform(0.9, 1.1))
    if noise_pool and random.random() < 0.7:
        noise = random.choice(noise_pool)
        wav = add_noise(wav, noise, snr_db=random.uniform(5, 20))
    wav = volume_jitter(wav, db_range=6.0)
    return wav.astype(np.float32)
