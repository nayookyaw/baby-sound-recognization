"""Ingest the Baby Chillanto database (gated — request access from INAOE first).

Expected directory layout under ml/data/raw/baby_chillanto/:
    normal/*.wav    -> Stage 1: cry,  Stage 2: <none>
    hunger/*.wav    -> Stage 1: cry,  Stage 2: hungry
    pain/*.wav      -> Stage 1: cry,  Stage 2: pain
    (asphyxia/, deafness/ are clinical — not used in v1)

Run: python pipelines/baby_chillanto_ingest.py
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

RAW_DIR = DATA_RAW / "baby_chillanto"

CATEGORY_MAP = {
    "normal": ("cry", ""),
    "hunger": ("cry", "hungry"),
    "pain": ("cry", "pain"),
}


@click.command()
def main() -> int:
    if not RAW_DIR.exists():
        print(f"Expected directory not found: {RAW_DIR}", file=sys.stderr)
        print("Request access from INAOE; place WAVs in normal/, hunger/, pain/ subfolders.",
              file=sys.stderr)
        return 2

    out_rows: list[dict] = []
    for cat, (stage1, stage2) in CATEGORY_MAP.items():
        cat_dir = RAW_DIR / cat
        if not cat_dir.exists():
            print(f"  (skipping missing category: {cat})")
            continue
        wavs = sorted(cat_dir.rglob("*.wav"))
        for src in tqdm(wavs, desc=f"chillanto/{cat}"):
            try:
                wav = load_resample_mono(src)
                wav = peak_normalize(wav)
                cid = clip_id_from_path(src)
                save_processed(wav, cid, subfolder=f"baby_chillanto/{cat}")
                out_rows.append({
                    "clip_id": cid,
                    "path": f"processed/baby_chillanto/{cat}/{cid}.wav",
                    "label_stage1": stage1,
                    "label_stage2": stage2,
                    "source": "baby_chillanto",
                    "duration_s": round(duration_seconds(wav), 3),
                    "license_class": "restricted",
                })
            except Exception as e:
                print(f"  skipping {src.name}: {e}", file=sys.stderr)

    csv_out = DATA_RAW / "baby_chillanto_manifest.csv"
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
