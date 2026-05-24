"""Fuse all per-source CSV manifests into a single manifest.parquet with train/val/test splits.

License rule: anything with license_class='non_commercial' is forced into split='test'.

Run: python pipelines/build_manifest.py [--seed 1337]
"""
from __future__ import annotations

import sys
from pathlib import Path

import click
import numpy as np
import pandas as pd

from .common import DATA_RAW, ROOT

VAL_FRAC = 0.15
TEST_FRAC = 0.15


def load_per_source_csvs() -> pd.DataFrame:
    csvs = sorted(DATA_RAW.glob("*_manifest.csv"))
    if not csvs:
        print(f"No *_manifest.csv files found in {DATA_RAW}", file=sys.stderr)
        sys.exit(2)
    dfs = []
    for c in csvs:
        df = pd.read_csv(c, dtype=str).fillna("")
        df["duration_s"] = df["duration_s"].astype(float)
        dfs.append(df)
        print(f"  + {c.name}: {len(df)} rows")
    return pd.concat(dfs, ignore_index=True)


def assign_splits(df: pd.DataFrame, seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    df = df.copy()
    df["split"] = ""

    non_commercial_mask = df["license_class"] == "non_commercial"
    df.loc[non_commercial_mask, "split"] = "test"

    remaining = df[~non_commercial_mask].copy()
    for label, group in remaining.groupby("label_stage1"):
        idx = group.index.to_numpy()
        rng.shuffle(idx)
        n_test = int(len(idx) * TEST_FRAC)
        n_val = int(len(idx) * VAL_FRAC)
        df.loc[idx[:n_test], "split"] = "test"
        df.loc[idx[n_test:n_test + n_val], "split"] = "val"
        df.loc[idx[n_test + n_val:], "split"] = "train"
    return df


@click.command()
@click.option("--seed", default=1337, show_default=True)
def main(seed: int) -> int:
    df = load_per_source_csvs()
    df = df.drop_duplicates(subset=["clip_id"])
    df = df[df["duration_s"] >= 0.5].reset_index(drop=True)
    df = assign_splits(df, seed=seed)

    out_path = ROOT / "data" / "manifest.parquet"
    df.to_parquet(out_path, index=False)
    print(f"Wrote {len(df)} rows -> {out_path}")

    counts = df.groupby(["split", "label_stage1"]).size().unstack(fill_value=0)
    print("\nClass counts by split:")
    print(counts.to_string())
    return 0


if __name__ == "__main__":
    sys.exit(main(standalone_mode=False) or 0)
