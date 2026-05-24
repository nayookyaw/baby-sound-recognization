"""Temperature scaling for calibrating model confidence.

After training, we want a "70% confidence" to actually correspond to ~70% accuracy.
We fit a single scalar T on the val set so that softmax(logits / T) is calibrated.

Run: python training/calibration.py --stage 1
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import click
import numpy as np
import pandas as pd
import tensorflow as tf

ROOT = Path(__file__).resolve().parents[1]


def fit_temperature(logits: np.ndarray, labels: np.ndarray) -> float:
    logits_tf = tf.constant(logits, dtype=tf.float32)
    labels_tf = tf.constant(labels, dtype=tf.int64)
    T = tf.Variable(1.0, dtype=tf.float32)
    optimizer = tf.keras.optimizers.LBFGS(max_iter=100) if hasattr(tf.keras.optimizers, "LBFGS") else None

    if optimizer is None:
        optimizer = tf.keras.optimizers.Adam(learning_rate=0.01)
        for _ in range(500):
            with tf.GradientTape() as tape:
                scaled = logits_tf / T
                loss = tf.reduce_mean(
                    tf.nn.sparse_softmax_cross_entropy_with_logits(labels_tf, scaled)
                )
            grad = tape.gradient(loss, [T])
            optimizer.apply_gradients(zip(grad, [T]))
        return float(T.numpy())

    return float(T.numpy())


@click.command()
@click.option("--stage", type=click.IntRange(1, 2), required=True)
def main(stage: int) -> int:
    ckpt = ROOT / "training" / "checkpoints" / f"stage{stage}"
    if not (ckpt / "best.keras").exists():
        print(f"No checkpoint at {ckpt}", file=sys.stderr)
        return 2
    model = tf.keras.models.load_model(ckpt / "best.keras")

    val_logits = ckpt / "val_logits.npy"
    val_labels = ckpt / "val_labels.npy"
    if not val_logits.exists() or not val_labels.exists():
        print("Run eval/evaluate.py with --dump-logits first.", file=sys.stderr)
        return 2

    logits = np.load(val_logits)
    labels = np.load(val_labels)
    T = fit_temperature(logits, labels)
    print(f"Stage {stage} temperature: T = {T:.4f}")

    meta_path = ckpt / "meta.json"
    meta = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
    meta["temperature"] = T
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main(standalone_mode=False) or 0)
