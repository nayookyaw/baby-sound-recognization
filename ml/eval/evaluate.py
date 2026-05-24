"""Run the eval matrix for Stage 1 or Stage 2 and write REPORT_vN.md.

Reads the trained Keras model from ml/training/checkpoints/stage{N}/best.keras
and evaluates on:
  1. The held-out test split from manifest.parquet
  2. Optionally, a parent-recorded golden set under ml/eval/golden/

Run: python eval/evaluate.py --stage 1
"""
from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path

import click
import numpy as np
import pandas as pd
import tensorflow as tf

from .metrics import compute, expected_calibration_error, reliability_bins

ROOT = Path(__file__).resolve().parents[1]
EMBED_DIR = ROOT / "data" / "embeddings"

STAGE1_CLASSES = ["cry", "fuss", "coo_babble", "laugh", "cough_sneeze", "other"]
STAGE2_CLASSES = ["hungry", "tired", "discomfort", "pain", "needs_burping"]


def load_test(df: pd.DataFrame, stage: int) -> tuple[np.ndarray, np.ndarray]:
    from ..training.models import pool_stage1, pool_stage2

    if stage == 1:
        rows = df[(df["split"] == "test") & (df["label_stage1"].isin(STAGE1_CLASSES))]
        classes = STAGE1_CLASSES
        pool = pool_stage1
        label_col = "label_stage1"
    else:
        rows = df[(df["split"] == "test") & (df["label_stage1"] == "cry") &
                  (df["label_stage2"].isin(STAGE2_CLASSES))]
        classes = STAGE2_CLASSES
        pool = pool_stage2
        label_col = "label_stage2"

    X, y = [], []
    for r in rows.itertuples():
        emb = EMBED_DIR / f"{r.clip_id}.npy"
        if not emb.exists():
            continue
        frames = np.load(emb)
        X.append(pool(frames))
        y.append(classes.index(getattr(r, label_col)))
    return np.stack(X) if X else np.zeros((0, 0)), np.array(y, dtype=np.int64)


def render_report(stage: int, metrics, ece: float, n_test: int) -> str:
    lines = [
        f"# Eval report — Stage {stage}",
        "",
        f"_Generated: {datetime.utcnow().isoformat()}Z_",
        "",
        f"- Test set size: **{n_test}**",
        f"- Macro-F1: **{metrics.macro_f1:.4f}**",
        f"- Accuracy: **{metrics.accuracy:.4f}**",
        f"- Expected calibration error: **{ece:.4f}**",
        "",
        "## Per-class",
        "",
        "| class | precision | recall | f1 |",
        "|---|---|---|---|",
    ]
    for c, m in metrics.per_class.items():
        lines.append(f"| {c} | {m['precision']:.3f} | {m['recall']:.3f} | {m['f1']:.3f} |")

    lines += ["", "## Confusion matrix (rows = truth)", "", "```"]
    header = "        " + "  ".join(f"{c[:6]:>6}" for c in metrics.confusion_labels)
    lines.append(header)
    for i, label in enumerate(metrics.confusion_labels):
        row = "  ".join(f"{int(v):>6}" for v in metrics.confusion[i])
        lines.append(f"{label[:6]:>6}  {row}")
    lines.append("```")
    return "\n".join(lines) + "\n"


@click.command()
@click.option("--stage", type=click.IntRange(1, 2), required=True)
@click.option("--dump-logits", is_flag=True, help="Also dump val logits (for calibration).")
def main(stage: int, dump_logits: bool) -> int:
    ckpt = ROOT / "training" / "checkpoints" / f"stage{stage}"
    model_path = ckpt / "best.keras"
    if not model_path.exists():
        print(f"No checkpoint at {model_path}", file=sys.stderr)
        return 2
    model = tf.keras.models.load_model(model_path)

    manifest = ROOT / "data" / "manifest.parquet"
    df = pd.read_parquet(manifest)

    X_test, y_test = load_test(df, stage)
    if len(X_test) == 0:
        print("No test data found for this stage.", file=sys.stderr)
        return 2

    probs = model.predict(X_test, verbose=0)
    y_pred = np.argmax(probs, axis=1)
    classes = STAGE1_CLASSES if stage == 1 else STAGE2_CLASSES

    metrics = compute(y_test, y_pred, classes)
    probs_top = probs[np.arange(len(probs)), y_pred]
    correct = (y_pred == y_test).astype(np.int32)
    ece = expected_calibration_error(probs_top, correct)

    report = render_report(stage, metrics, ece, n_test=len(X_test))
    eval_dir = ROOT / "eval"
    eval_dir.mkdir(exist_ok=True)
    existing = sorted(eval_dir.glob(f"REPORT_stage{stage}_v*.md"))
    next_v = len(existing)
    out_path = eval_dir / f"REPORT_stage{stage}_v{next_v}.md"
    out_path.write_text(report, encoding="utf-8")
    print(f"Eval report -> {out_path}")
    print(f"Macro-F1: {metrics.macro_f1:.4f}  Accuracy: {metrics.accuracy:.4f}  ECE: {ece:.4f}")

    if dump_logits:
        np.save(ckpt / "val_logits.npy", probs)
        np.save(ckpt / "val_labels.npy", y_test)
        print("Dumped val logits + labels for calibration step.")
    return 0


if __name__ == "__main__":
    sys.exit(main(standalone_mode=False) or 0)
