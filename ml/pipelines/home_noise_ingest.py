"""Ingest your own curated home-noise recordings.

You record the noise set yourself (TV with cartoons, white noise machine, dishwasher,
dog, vacuum, sibling chatter, AC) on a consumer phone. Drop the recordings into any
directory structure you like — this script walks it and normalizes everything.

Subfolder names become labels at Stage 1 (all map to `other` unless explicitly
remapped below).

Run: python pipelines/home_noise_ingest.py --src "C:\\path\\to\\your\\recordings"
"""
from __future__ import annotations

import csv
import sys
from pathlib import Path

import click
from tqdm import tqdm

from .common import (
    DATA_RAW,
    clip_id_from_path,
    duration_seconds,
    load_resample_mono,
    peak_normalize,
    save_processed,
)

EXTENSIONS = {".wav", ".m4a", ".mp3", ".aac", ".flac", ".ogg"}

DEFAULT_LABEL_MAP = {
    "sibling": "other",
    "tv": "other",
    "white_noise": "other",
    "dog": "other",
    "vacuum": "other",
    "dishwasher": "other",
    "ac": "other",
    "adult_voice": "other",
    "cough": "cough_sneeze",
    "sneeze": "cough_sneeze",
}


def label_from_folder(rel_path: Path) -> str:
    parts = [p.lower() for p in rel_path.parts]
    for p in parts:
        if p in DEFAULT_LABEL_MAP:
            return DEFAULT_LABEL_MAP[p]
    return "other"


@click.command()
@click.option("--src", type=click.Path(exists=True, path_type=Path), required=True,
              help="Folder of your home-noise recordings (recursively scanned).")
def main(src: Path) -> int:
    src = Path(src).resolve()
    print(f"Scanning {src} ...")

    audio_files = [p for p in src.rglob("*") if p.suffix.lower() in EXTENSIONS]
    print(f"Found {len(audio_files)} files")

    out_rows: list[dict] = []
    for f in tqdm(audio_files, desc="home_noise"):
        try:
            wav = load_resample_mono(f)
            wav = peak_normalize(wav)
            cid = clip_id_from_path(f)
            sub_label = label_from_folder(f.relative_to(src))
            save_processed(wav, cid, subfolder=f"home_noise/{sub_label}")
            out_rows.append({
                "clip_id": cid,
                "path": f"processed/home_noise/{sub_label}/{cid}.wav",
                "label_stage1": sub_label,
                "label_stage2": "",
                "source": "home_noise",
                "duration_s": round(duration_seconds(wav), 3),
                "license_class": "owned",
            })
        except Exception as e:
            print(f"  skipping {f}: {e}", file=sys.stderr)

    csv_out = DATA_RAW / "home_noise_manifest.csv"
    with csv_out.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(out_rows[0].keys()) if out_rows else
                                ["clip_id", "path", "label_stage1", "label_stage2",
                                 "source", "duration_s", "license_class"])
        writer.writeheader()
        writer.writerows(out_rows)

    print(f"Ingested {len(out_rows)} clips.")
    print(f"Per-source manifest -> {csv_out}")
    return 0


if __name__ == "__main__":
    sys.exit(main(standalone_mode=False) or 0)
