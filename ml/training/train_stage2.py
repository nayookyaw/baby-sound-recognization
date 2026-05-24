"""Train the Stage 2 (cry reason, 5-class) head over precomputed YAMNet embeddings.

Filters the manifest to cry clips with a non-empty label_stage2. Uses mean+max
pooling over frames (-> 2048-dim) per docs/ML_AND_DATASETS.md §2.

Run: python training/train_stage2.py [--epochs 50] [--batch-size 128] [--seed 1337]
"""
from __future__ import annotations

import json
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path

import click
import numpy as np
import pandas as pd
import tensorflow as tf

from .models import stage2_head, pool_stage2

ROOT = Path(__file__).resolve().parents[1]
EMBED_DIR = ROOT / "data" / "embeddings"
CKPT_DIR = ROOT / "training" / "checkpoints" / "stage2"

STAGE2_CLASSES = ["hungry", "tired", "discomfort", "pain", "needs_burping"]


def load_split(df: pd.DataFrame, split: str) -> tuple[np.ndarray, np.ndarray]:
    rows = df[(df["split"] == split) & (df["label_stage1"] == "cry") &
              (df["label_stage2"].isin(STAGE2_CLASSES))]
    X, y = [], []
    for r in rows.itertuples():
        emb_path = EMBED_DIR / f"{r.clip_id}.npy"
        if not emb_path.exists():
            continue
        frames = np.load(emb_path)
        X.append(pool_stage2(frames))
        y.append(STAGE2_CLASSES.index(r.label_stage2))
    return np.stack(X), np.array(y, dtype=np.int64)


def class_weights_inverse(y: np.ndarray, n_classes: int, cap: float = 8.0) -> dict[int, float]:
    counts = Counter(int(v) for v in y)
    total = len(y)
    weights = {}
    for c in range(n_classes):
        n = counts.get(c, 0)
        if n == 0:
            weights[c] = 1.0
        else:
            w = total / (n_classes * n)
            weights[c] = float(min(w, cap))
    return weights


@click.command()
@click.option("--epochs", default=50, show_default=True)
@click.option("--batch-size", default=128, show_default=True)
@click.option("--lr", default=3e-4, show_default=True)
@click.option("--seed", default=1337, show_default=True)
def main(epochs: int, batch_size: int, lr: float, seed: int) -> int:
    np.random.seed(seed)
    tf.random.set_seed(seed)
    CKPT_DIR.mkdir(parents=True, exist_ok=True)

    manifest_path = ROOT / "data" / "manifest.parquet"
    if not manifest_path.exists():
        print(f"Missing {manifest_path}.", file=sys.stderr)
        return 2
    df = pd.read_parquet(manifest_path)

    X_train, y_train = load_split(df, "train")
    X_val, y_val = load_split(df, "val")
    print(f"  train: {X_train.shape}, val: {X_val.shape}")
    if len(X_train) == 0:
        print("No Stage 2 training data found. Did you ingest Donate-A-Cry / Baby Chillanto?",
              file=sys.stderr)
        return 2

    weights = class_weights_inverse(y_train, n_classes=len(STAGE2_CLASSES))
    print(f"  train class counts: {Counter(int(v) for v in y_train)}")
    print(f"  class weights: {weights}")

    model = stage2_head(n_classes=len(STAGE2_CLASSES))
    model.compile(
        optimizer=tf.keras.optimizers.AdamW(learning_rate=lr, weight_decay=1e-4),
        loss="sparse_categorical_crossentropy",
        metrics=[tf.keras.metrics.SparseCategoricalAccuracy(name="acc")],
    )

    cb = [
        tf.keras.callbacks.EarlyStopping(monitor="val_acc", patience=8, restore_best_weights=True),
        tf.keras.callbacks.ModelCheckpoint(
            filepath=str(CKPT_DIR / "best.keras"),
            monitor="val_acc", save_best_only=True,
        ),
    ]
    model.fit(
        X_train, y_train,
        validation_data=(X_val, y_val),
        epochs=epochs, batch_size=batch_size,
        class_weight=weights, callbacks=cb, verbose=2,
    )

    meta = {
        "stage": 2,
        "classes": STAGE2_CLASSES,
        "embed_dim": int(X_train.shape[1]),
        "trained_at": datetime.utcnow().isoformat() + "Z",
        "epochs": epochs, "batch_size": batch_size, "lr": lr, "seed": seed,
        "train_count": int(len(X_train)), "val_count": int(len(X_val)),
    }
    (CKPT_DIR / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"Best model -> {CKPT_DIR / 'best.keras'}")
    return 0


if __name__ == "__main__":
    sys.exit(main(standalone_mode=False) or 0)
