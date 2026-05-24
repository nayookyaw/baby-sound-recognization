"""Clone Donate-A-Cry and normalize every clip to 16 kHz mono WAV, peak-normalized.

Donate-A-Cry has 5 labels: `hungry`, `needs_burping`, `belly_pain`, `discomfort`, `tired`.
These map to our Stage 2 classes as follows:
    hungry        -> hungry
    needs_burping -> needs_burping
    belly_pain    -> pain
    discomfort    -> discomfort
    tired         -> tired

All clips are labeled `cry` at Stage 1.

Run: python pipelines/donateacry_ingest.py
"""
from __future__ import annotations

import csv
import shutil
import subprocess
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

REPO_URL = "https://github.com/gveres/donateacry-corpus.git"
RAW_DIR = DATA_RAW / "donateacry"

DONATEACRY_LABEL_MAP = {
    "hu": "hungry",
    "bu": "needs_burping",
    "bp": "pain",
    "dc": "discomfort",
    "ti": "tired",
    "lo": None,
    "ch": None,
    "sc": None,
    "dk": None,
}


def clone_if_needed() -> None:
    if RAW_DIR.exists():
        return
    RAW_DIR.parent.mkdir(parents=True, exist_ok=True)
    print(f"Cloning {REPO_URL} -> {RAW_DIR}")
    subprocess.run(["git", "clone", "--depth", "1", REPO_URL, str(RAW_DIR)], check=True)


def label_from_filename(name: str) -> str | None:
    parts = name.split("-")
    if len(parts) < 5:
        return None
    code = parts[-1].split(".")[0].lower()
    return DONATEACRY_LABEL_MAP.get(code)


@click.command()
@click.option("--dry-run", is_flag=True, help="Skip ingestion; just clone + summarize.")
def main(dry_run: bool) -> int:
    clone_if_needed()

    wav_paths = sorted([p for p in RAW_DIR.rglob("*.wav")])
    print(f"Found {len(wav_paths)} WAVs under {RAW_DIR}")

    if dry_run:
        return 0

    rows: list[dict] = []
    skipped = 0
    for src in tqdm(wav_paths, desc="donateacry"):
        reason = label_from_filename(src.name)
        if reason is None:
            skipped += 1
            continue
        try:
            wav = load_resample_mono(src)
            wav = peak_normalize(wav)
            cid = clip_id_from_path(src)
            out = save_processed(wav, cid, subfolder="donateacry")
            rows.append({
                "clip_id": cid,
                "path": str(out.relative_to(RAW_DIR.parents[1])).replace("\\", "/"),
                "label_stage1": "cry",
                "label_stage2": reason,
                "source": "donateacry",
                "duration_s": round(duration_seconds(wav), 3),
                "license_class": "commercial_ok",
            })
        except Exception as e:
            print(f"  skipping {src.name}: {e}", file=sys.stderr)
            skipped += 1

    manifest_csv = DATA_RAW / "donateacry_manifest.csv"
    with manifest_csv.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)

    print(f"Ingested {len(rows)} clips, skipped {skipped}.")
    print(f"Per-source manifest -> {manifest_csv}")
    return 0


if __name__ == "__main__":
    sys.exit(main(standalone_mode=False) or 0)
