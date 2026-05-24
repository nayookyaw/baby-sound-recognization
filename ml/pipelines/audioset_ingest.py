"""Download AudioSet clips (via yt-dlp) for our target classes and normalize them.

AudioSet is a CSV of {YouTube video id, start_s, end_s, label_ids}. We:
  1. Download the labels + segment CSVs from research.google.com.
  2. Filter to our target class labels (mapped from MID to our class names).
  3. yt-dlp each remaining video, trim to [start_s, end_s], resample to 16 kHz mono.

Expect 10-20% of YouTube IDs to be dead — those are skipped with a warning.

Run: python pipelines/audioset_ingest.py --classes baby_cry babbling baby_laughter cough sneeze
"""
from __future__ import annotations

import csv
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import click
import requests
from tqdm import tqdm

from .common import (
    DATA_RAW,
    SAMPLE_RATE,
    clip_id_from_path,
    duration_seconds,
    load_resample_mono,
    peak_normalize,
    save_processed,
)

RAW_DIR = DATA_RAW / "audioset"
LABELS_URL = "http://storage.googleapis.com/us_audioset/youtube_corpus/v1/csv/class_labels_indices.csv"
SEGMENTS_BAL_URL = "http://storage.googleapis.com/us_audioset/youtube_corpus/v1/csv/balanced_train_segments.csv"
SEGMENTS_UNBAL_URL = "http://storage.googleapis.com/us_audioset/youtube_corpus/v1/csv/unbalanced_train_segments.csv"

CLASS_DISPLAY_MAP = {
    "baby_cry": ["Baby cry, infant cry"],
    "babbling": ["Babbling"],
    "baby_laughter": ["Baby laughter"],
    "cough": ["Cough"],
    "sneeze": ["Sneeze"],
    "hiccup": ["Hiccup, hiccough"],
    "other_speech": ["Speech", "Child speech, kid speaking"],
    "music": ["Music"],
    "dog": ["Dog"],
    "vacuum": ["Vacuum cleaner"],
    "white_noise": ["White noise", "Pink noise"],
}

STAGE1_FOR_CLASS = {
    "baby_cry": "cry",
    "babbling": "coo_babble",
    "baby_laughter": "laugh",
    "cough": "cough_sneeze",
    "sneeze": "cough_sneeze",
    "hiccup": "cough_sneeze",
    "other_speech": "other",
    "music": "other",
    "dog": "other",
    "vacuum": "other",
    "white_noise": "other",
}


def download(url: str, dest: Path) -> None:
    if dest.exists():
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"GET {url}")
    r = requests.get(url, stream=True, timeout=60)
    r.raise_for_status()
    with dest.open("wb") as f:
        for chunk in r.iter_content(chunk_size=1 << 16):
            f.write(chunk)


def load_label_csv(path: Path) -> dict[str, str]:
    out = {}
    with path.open("r", encoding="utf-8") as f:
        reader = csv.reader(f)
        next(reader)
        for row in reader:
            _, mid, display_name = row[0], row[1], row[2]
            out[mid] = display_name
    return out


def display_to_mid_map(label_csv: Path) -> dict[str, str]:
    mid_to_disp = load_label_csv(label_csv)
    return {disp: mid for mid, disp in mid_to_disp.items()}


def parse_segments(path: Path) -> list[dict]:
    rows: list[dict] = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = [p.strip().strip('"') for p in line.split(",", 3)]
            if len(parts) < 4:
                continue
            ytid, start_s, end_s, label_ids = parts
            rows.append({
                "ytid": ytid,
                "start_s": float(start_s),
                "end_s": float(end_s),
                "mids": [m.strip() for m in label_ids.strip('"').split(",") if m.strip()],
            })
    return rows


def download_segment(ytid: str, start_s: float, end_s: float, out_wav: Path) -> bool:
    url = f"https://www.youtube.com/watch?v={ytid}"
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td) / f"{ytid}.m4a"
        cmd = [
            "yt-dlp",
            "-f", "bestaudio",
            "-o", str(tmp),
            "--quiet", "--no-warnings",
            "--download-sections", f"*{start_s}-{end_s}",
            url,
        ]
        try:
            subprocess.run(cmd, check=True, timeout=120)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            return False
        if not tmp.exists():
            return False
        wav = load_resample_mono(tmp)
        wav = peak_normalize(wav)
        import soundfile as sf
        sf.write(out_wav, wav, SAMPLE_RATE, subtype="PCM_16")
        return True


@click.command()
@click.option("--classes", multiple=True, required=True,
              help="One or more of: " + ", ".join(CLASS_DISPLAY_MAP.keys()))
@click.option("--max-per-class", default=200, show_default=True,
              help="Cap downloads per class (AudioSet is huge).")
@click.option("--use-unbalanced", is_flag=True,
              help="Also pull from the unbalanced segments file (much larger).")
def main(classes: tuple[str, ...], max_per_class: int, use_unbalanced: bool) -> int:
    RAW_DIR.mkdir(parents=True, exist_ok=True)

    label_csv = RAW_DIR / "class_labels_indices.csv"
    bal_csv = RAW_DIR / "balanced_train_segments.csv"
    download(LABELS_URL, label_csv)
    download(SEGMENTS_BAL_URL, bal_csv)

    segments = parse_segments(bal_csv)
    if use_unbalanced:
        unbal_csv = RAW_DIR / "unbalanced_train_segments.csv"
        download(SEGMENTS_UNBAL_URL, unbal_csv)
        segments += parse_segments(unbal_csv)

    disp_to_mid = display_to_mid_map(label_csv)

    target_mids: dict[str, str] = {}
    for our_name in classes:
        if our_name not in CLASS_DISPLAY_MAP:
            print(f"Unknown class: {our_name}", file=sys.stderr)
            return 2
        for disp in CLASS_DISPLAY_MAP[our_name]:
            mid = disp_to_mid.get(disp)
            if mid is None:
                print(f"  (no MID found for AudioSet display='{disp}')", file=sys.stderr)
                continue
            target_mids[mid] = our_name

    matched: dict[str, list[dict]] = {c: [] for c in classes}
    for seg in segments:
        for mid in seg["mids"]:
            our = target_mids.get(mid)
            if our is not None and len(matched[our]) < max_per_class:
                matched[our].append(seg)
                break

    total = sum(len(v) for v in matched.values())
    print(f"Selected {total} segments to download (capped at {max_per_class}/class)")

    out_rows: list[dict] = []
    failures = 0
    for our_name, segs in matched.items():
        sub_out = RAW_DIR / our_name
        sub_out.mkdir(parents=True, exist_ok=True)
        stage1 = STAGE1_FOR_CLASS[our_name]
        for seg in tqdm(segs, desc=our_name):
            out_wav = sub_out / f"{seg['ytid']}_{int(seg['start_s'])}.wav"
            if out_wav.exists():
                ok = True
            else:
                ok = download_segment(seg["ytid"], seg["start_s"], seg["end_s"], out_wav)
            if not ok:
                failures += 1
                continue
            wav = load_resample_mono(out_wav)
            cid = clip_id_from_path(out_wav)
            save_processed(wav, cid, subfolder=f"audioset/{our_name}")
            out_rows.append({
                "clip_id": cid,
                "path": f"processed/audioset/{our_name}/{cid}.wav",
                "label_stage1": stage1,
                "label_stage2": "" if stage1 != "cry" else "",
                "source": "audioset",
                "duration_s": round(duration_seconds(wav), 3),
                "license_class": "commercial_ok",
            })

    csv_out = DATA_RAW / "audioset_manifest.csv"
    with csv_out.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(out_rows[0].keys()) if out_rows else
                                ["clip_id", "path", "label_stage1", "label_stage2",
                                 "source", "duration_s", "license_class"])
        writer.writeheader()
        writer.writerows(out_rows)

    print(f"Ingested {len(out_rows)} clips. {failures} downloads failed.")
    print(f"Per-source manifest -> {csv_out}")
    return 0


if __name__ == "__main__":
    sys.exit(main(standalone_mode=False) or 0)
