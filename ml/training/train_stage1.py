"""Train the Stage 1 (sound type, 6-class) head over precomputed YAMNet embeddings.

Assumes:
  - ml/data/manifest.parquet exists (run pipelines/build_manifest.py)
  - ml/data/embeddings/{clip_id}.npy exists for every row (run pipelines/extract_embeddings.py)

Run: python training/train_stage1.py [--epochs 50] [--batch-size 256] [--seed 1337]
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

from .models import stage1_head, pool_stage1

ROOT = Path(__file__).resolve().parents[1]
EMBED_DIR = ROOT / "data" / "embeddings"
CKPT_DIR = ROOT / "training" / "checkpoints" / "stage1"

STAGE1_CLASSES = ["cry", "fuss", "coo_babble", "laugh", "cough_sneeze", "other"]


def load_split(df: pd.DataFrame, split: str) -> tuple[np.ndarray, np.ndarray, list[str]]:
    rows = df[df["split"] == split]
    rows = rows[rows["label_stage1"].isin(STAGE1_CLASSES)]
    X, y, ids = [], [], []
    for r in rows.itertuples():
        emb_path = EMBED_DIR / f"{r.clip_id}.npy"
        if not emb_path.exists():
            continue
        frames = np.load(emb_path)
        X.append(pool_stage1(frames))
        y.append(STAGE1_CLASSES.index(r.label_stage1))
        ids.append(r.clip_id)
    return np.stack(X), np.array(y, dtype=np.int64), ids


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
@click.option("--batch-size", default=256, show_default=True)
@click.option("--lr", default=3e-4, show_default=True)
@click.option("--seed", default=1337, show_default=True)
def main(epochs: int, batch_size: int, lr: float, seed: int) -> int:
    np.random.seed(seed)
    tf.random.set_seed(seed)
    CKPT_DIR.mkdir(parents=True, exist_ok=True)

    manifest_path = ROOT / "data" / "manifest.parquet"
    if not manifest_path.exists():
        print(f"Missing {manifest_path}. Run pipelines/build_manifest.py first.", file=sys.stderr)
        return 2
    df = pd.read_parquet(manifest_path)

    print("Loading splits ...")
    X_train, y_train, _ = load_split(df, "train")
    X_val, y_val, _ = load_split(df, "val")
    print(f"  train: {X_train.shape}, val: {X_val.shape}")
    print(f"  train class counts: {Counter(int(v) for v in y_train)}")

    weights = class_weights_inverse(y_train, n_classes=len(STAGE1_CLASSES))
    print(f"  class weights: {weights}")

    model = stage1_head(n_classes=len(STAGE1_CLASSES))
    model.compile(
        optimizer=tf.keras.optimizers.AdamW(learning_rate=lr, weight_decay=1e-4),
        loss="sparse_categorical_crossentropy",
        metrics=[tf.keras.metrics.SparseCategoricalAccuracy(name="acc")],
    )

    cb = [
        tf.keras.callbacks.EarlyStopping(monitor="val_acc", patience=5, restore_best_weights=True),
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
        "stage": 1,
        "classes": STAGE1_CLASSES,
        "embed_dim": int(X_train.shape[1]),
        "trained_at": datetime.utcnow().isoformat() + "Z",
        "epochs": epochs, "batch_size": batch_size, "lr": lr, "seed": seed,
        "train_count": int(len(X_train)), "val_count": int(len(X_val)),
    }
    (CKPT_DIR / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"Best model -> {CKPT_DIR / 'best.keras'}")
    print(f"Meta       -> {CKPT_DIR / 'meta.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main(standalone_mode=False) or 0)
