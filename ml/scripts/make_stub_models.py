"""Generate stub TFLite models with random weights so the mobile app has something to load.

These models accept YAMNet embeddings (1024-dim) and output class probabilities.
The Stage 1 head outputs 6 classes; the Stage 2 head outputs 5 classes.

The mobile app's inference layer will compute YAMNet embeddings on-device, then
feed them to these heads. With random weights, outputs are noise — but the loader,
input/output plumbing, and UI all work end-to-end.

Replace these files with real trained models from training/ + export/ when ready.

Run: python scripts/make_stub_models.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import tensorflow as tf

ASSETS_DIR = Path(__file__).resolve().parents[2] / "mobile" / "app" / "assets" / "models"

STAGE1_CLASSES = ["cry", "fuss", "coo_babble", "laugh", "cough_sneeze", "other"]
STAGE2_CLASSES = ["hungry", "tired", "discomfort", "pain", "needs_burping"]


def build_head(n_classes: int, embed_dim: int = 1024, hidden: int = 256) -> tf.keras.Model:
    inp = tf.keras.Input(shape=(embed_dim,), name="embedding")
    x = tf.keras.layers.Dense(hidden, activation="relu")(inp)
    x = tf.keras.layers.Dropout(0.3)(x)
    out = tf.keras.layers.Dense(n_classes, activation="softmax", name="probs")(x)
    return tf.keras.Model(inp, out, name=f"stub_head_{n_classes}")


def to_tflite(model: tf.keras.Model) -> bytes:
    converter = tf.lite.TFLiteConverter.from_keras_model(model)
    converter.optimizations = [tf.lite.Optimize.DEFAULT]
    converter.target_spec.supported_types = [tf.float16]
    return converter.convert()


def main() -> int:
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    np.random.seed(1337)
    tf.random.set_seed(1337)

    stage1 = build_head(n_classes=len(STAGE1_CLASSES))
    stage2 = build_head(n_classes=len(STAGE2_CLASSES))

    stage1_path = ASSETS_DIR / "cry_detector.tflite"
    stage2_path = ASSETS_DIR / "cry_reason.tflite"

    stage1_path.write_bytes(to_tflite(stage1))
    stage2_path.write_bytes(to_tflite(stage2))

    manifest = {
        "stub": True,
        "warning": "These are RANDOM-WEIGHT stubs. Replace with real trained models before shipping.",
        "model_version": "stub-0.0.0",
        "input": {
            "name": "embedding",
            "shape": [1, 1024],
            "dtype": "float32",
            "description": "YAMNet 1024-dim embedding (mean-pooled across frames)",
        },
        "stage1": {
            "file": "cry_detector.tflite",
            "classes": STAGE1_CLASSES,
            "output_name": "probs",
        },
        "stage2": {
            "file": "cry_reason.tflite",
            "classes": STAGE2_CLASSES,
            "output_name": "probs",
            "unsure_threshold": 0.55,
        },
    }
    (ASSETS_DIR / "models.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    print(f"Wrote stub models to {ASSETS_DIR}")
    print(f"  {stage1_path.name}  ({stage1_path.stat().st_size / 1024:.1f} KB)")
    print(f"  {stage2_path.name}  ({stage2_path.stat().st_size / 1024:.1f} KB)")
    print(f"  models.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())
