"""Export a trained Keras head to TFLite (float16 quantized).

Run: python export/export_tflite.py --stage 1 --out ..\\mobile\\app\\assets\\models\\cry_detector.tflite
     python export/export_tflite.py --stage 2 --out ..\\mobile\\app\\assets\\models\\cry_reason.tflite
"""
from __future__ import annotations

import json
import shutil
import sys
from datetime import datetime
from pathlib import Path

import click
import tensorflow as tf

ROOT = Path(__file__).resolve().parents[1]


def convert(model: tf.keras.Model) -> bytes:
    converter = tf.lite.TFLiteConverter.from_keras_model(model)
    converter.optimizations = [tf.lite.Optimize.DEFAULT]
    converter.target_spec.supported_types = [tf.float16]
    return converter.convert()


@click.command()
@click.option("--stage", type=click.IntRange(1, 2), required=True)
@click.option("--out", type=click.Path(path_type=Path), required=True)
def main(stage: int, out: Path) -> int:
    ckpt = ROOT / "training" / "checkpoints" / f"stage{stage}"
    model_path = ckpt / "best.keras"
    if not model_path.exists():
        print(f"No trained model at {model_path}", file=sys.stderr)
        return 2

    out.parent.mkdir(parents=True, exist_ok=True)
    model = tf.keras.models.load_model(model_path)
    tfl = convert(model)
    out.write_bytes(tfl)
    print(f"Wrote {out} ({len(tfl) / 1024:.1f} KB)")

    manifest_path = out.parent / "models.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    meta = json.loads((ckpt / "meta.json").read_text(encoding="utf-8")) if (ckpt / "meta.json").exists() else {}

    manifest.setdefault("model_version", datetime.utcnow().strftime("v%Y.%m.%d-%H%M"))
    manifest["stub"] = False
    key = f"stage{stage}"
    manifest[key] = {
        "file": out.name,
        "classes": meta.get("classes", []),
        "output_name": "probs",
        "embed_dim": meta.get("embed_dim"),
        "trained_at": meta.get("trained_at"),
        "temperature": meta.get("temperature", 1.0),
        **({"unsure_threshold": 0.55} if stage == 2 else {}),
    }
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Updated {manifest_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main(standalone_mode=False) or 0)
