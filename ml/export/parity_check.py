"""Verify TFLite output matches Keras output within tolerance.

Loads the trained Keras head and the exported .tflite, runs both on a fixed batch
of random inputs (with seed), and compares outputs. Fails (exit 1) if max abs diff
exceeds the tolerance.

Run: python export/parity_check.py --stage 1
"""
from __future__ import annotations

import sys
from pathlib import Path

import click
import numpy as np
import tensorflow as tf

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT.parent / "mobile" / "app" / "assets" / "models"

TOLERANCE = 1e-3


@click.command()
@click.option("--stage", type=click.IntRange(1, 2), required=True)
@click.option("--n", default=32, show_default=True, help="Sanity batch size.")
def main(stage: int, n: int) -> int:
    ckpt = ROOT / "training" / "checkpoints" / f"stage{stage}"
    model = tf.keras.models.load_model(ckpt / "best.keras")

    tfl_path = ASSETS / ("cry_detector.tflite" if stage == 1 else "cry_reason.tflite")
    if not tfl_path.exists():
        print(f"Missing TFLite at {tfl_path}", file=sys.stderr)
        return 2

    embed_dim = int(model.input_shape[-1])
    rng = np.random.default_rng(1337)
    x = rng.standard_normal((n, embed_dim)).astype(np.float32)

    keras_out = model.predict(x, verbose=0)

    interpreter = tf.lite.Interpreter(model_path=str(tfl_path))
    interpreter.allocate_tensors()
    in_d = interpreter.get_input_details()[0]
    out_d = interpreter.get_output_details()[0]

    tflite_out = np.zeros_like(keras_out)
    interpreter.resize_tensor_input(in_d["index"], (1, embed_dim))
    interpreter.allocate_tensors()
    for i in range(n):
        interpreter.set_tensor(in_d["index"], x[i:i+1])
        interpreter.invoke()
        tflite_out[i] = interpreter.get_tensor(out_d["index"])[0]

    diff = float(np.max(np.abs(keras_out - tflite_out)))
    print(f"Stage {stage} parity: max |Δ| = {diff:.6e}  (tolerance {TOLERANCE})")
    if diff > TOLERANCE:
        print("FAIL", file=sys.stderr)
        return 1
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main(standalone_mode=False) or 0)
