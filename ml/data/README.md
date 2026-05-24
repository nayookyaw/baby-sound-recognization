# ml/data

This directory holds large audio datasets. **Nothing here is committed to git** (except this README and `.gitignore`).

## Layout

```
ml/data/
├── raw/                          original, immutable downloads
│   ├── audioset/                 *.wav extracted from YouTube
│   ├── donateacry/               cloned from github.com/gveres/donateacry-corpus
│   ├── baby_chillanto/           gated, request from INAOE
│   ├── esc50/                    eval only (CC-BY-NC)
│   ├── urbansound8k/             eval only (CC-BY-NC)
│   └── home_noise/               your own recordings — TVs, dogs, vacuums, etc.
├── processed/                    normalized 16 kHz mono WAVs
├── embeddings/                   *.npy YAMNet embedding caches, one per clip
└── manifest.parquet              unified index built by pipelines/build_manifest.py
```

## Manifest schema

`manifest.parquet` is the single source of truth for what data exists.

| Column | Type | Notes |
|---|---|---|
| `clip_id` | string | UUID, also the embedding filename stem |
| `path` | string | Path under `processed/` |
| `label_stage1` | string | One of: cry, fuss, coo_babble, laugh, cough_sneeze, other |
| `label_stage2` | string \| null | One of: hungry, tired, discomfort, pain, needs_burping (null if not a cry or no reason label) |
| `source` | string | audioset / donateacry / baby_chillanto / esc50 / urbansound8k / home_noise |
| `duration_s` | float | Clip duration in seconds |
| `license_class` | string | One of: commercial_ok, non_commercial, owned, restricted |
| `split` | string | train / val / test |
| `notes` | string | Free-form |

## License rules — enforced by build_manifest.py

- Anything with `license_class = non_commercial` (ESC-50, UrbanSound8K) MUST have `split = test`. The build script refuses to put non-commercial data in train/val splits.
- `restricted` (Baby Chillanto) requires per-clip provenance documented in `pipelines/baby_chillanto_ingest.py`.
