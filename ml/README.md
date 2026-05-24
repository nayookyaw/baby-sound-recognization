# ML Training Pipeline

This is the developer-machine training pipeline. It produces two TFLite files (`cry_detector.tflite` and `cry_reason.tflite`) that get bundled into the mobile app.

**Nothing here ships to users.** The mobile app only ever sees the exported TFLite files.

## Setup

```powershell
cd ml
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python scripts\sanity_yamnet.py
```

If the sanity script prints `YAMNet loaded — embedding shape: (N, 1024)`, you're good.

## End-to-end pipeline

```
1.  Ingest datasets      →  ml/data/raw/
2.  Build manifest        →  ml/data/manifest.parquet
3.  Extract embeddings    →  ml/data/embeddings/*.npy
4.  Train Stage 1 head    →  ml/training/checkpoints/stage1/
5.  Train Stage 2 head    →  ml/training/checkpoints/stage2/
6.  Evaluate              →  ml/eval/REPORT_vN.md
7.  Export to TFLite      →  mobile/app/assets/models/
8.  Parity check          →  (pass/fail before release)
```

### 1. Ingest datasets

```powershell
# Donate-A-Cry (small, fast, the supervision for Stage 2 cry-reason)
python pipelines\donateacry_ingest.py

# AudioSet (large, slow — needs yt-dlp; expect 10-20% dead YouTube IDs)
python pipelines\audioset_ingest.py --classes baby_cry babbling baby_laughter cough sneeze hiccup

# Curated home-noise (you record this yourself, then point the script at it)
python pipelines\home_noise_ingest.py --src "C:\path\to\your\recordings"
```

**Baby Chillanto** is gated — request access from INAOE separately, then drop the WAVs under `ml/data/raw/baby_chillanto/` with the manifest format described in `pipelines/baby_chillanto_ingest.py`.

### 2. Build the unified manifest

```powershell
python pipelines\build_manifest.py
```

Produces `ml/data/manifest.parquet` with one row per clip: `{path, label, source, duration_s, license_class, split}`.

### 3. Precompute YAMNet embeddings

```powershell
python pipelines\extract_embeddings.py
```

Caches every clip's YAMNet embedding to `ml/data/embeddings/{clip_id}.npy`. This is the one-time slow step; head training afterwards takes minutes.

### 4 + 5. Train heads

```powershell
python training\train_stage1.py
python training\train_stage2.py
```

Hyperparameters and architecture follow [../docs/ML_AND_DATASETS.md](../docs/ML_AND_DATASETS.md) §2 and §4.

### 6. Evaluate

```powershell
python eval\evaluate.py --stage 1
python eval\evaluate.py --stage 2
```

Outputs `ml/eval/REPORT_vN.md` with macro-F1, per-class metrics, confusion matrices, and calibration plots.

### 7. Export to TFLite

```powershell
python export\export_tflite.py --stage 1 --out ..\mobile\app\assets\models\cry_detector.tflite
python export\export_tflite.py --stage 2 --out ..\mobile\app\assets\models\cry_reason.tflite
```

### 8. Parity check

```powershell
python export\parity_check.py
```

Verifies TFLite output matches Keras output within 1e-4. **Do not ship without this passing.**

## Stub models for app development

If you're building the mobile app and don't have trained models yet:

```powershell
python scripts\make_stub_models.py
```

Produces TFLite files with random weights in `mobile/app/assets/models/`. The app will load and run them; outputs are meaningless but the UI/plumbing works.

## Layout

```
ml/
├── data/
│   ├── raw/           gitignored — original downloads + recordings
│   ├── processed/     gitignored — normalized 16 kHz mono WAVs
│   ├── embeddings/    gitignored — *.npy YAMNet caches
│   └── manifest.parquet
├── pipelines/
│   ├── audioset_ingest.py
│   ├── donateacry_ingest.py
│   ├── baby_chillanto_ingest.py
│   ├── home_noise_ingest.py
│   ├── build_manifest.py
│   ├── extract_embeddings.py
│   └── augment.py
├── training/
│   ├── models.py             Keras head definitions
│   ├── train_stage1.py
│   ├── train_stage2.py
│   ├── calibration.py        temperature scaling
│   └── checkpoints/          gitignored
├── eval/
│   ├── evaluate.py
│   ├── metrics.py
│   └── golden/               your parent-recorded test clips
├── export/
│   ├── export_tflite.py
│   └── parity_check.py
└── scripts/
    ├── sanity_yamnet.py
    └── make_stub_models.py
```

## Reproducibility

- All scripts pin a random seed via the `--seed` flag (default 1337).
- The manifest captures the dataset's git SHA / source URL.
- Eval reports under `ml/eval/REPORT_vN.md` are durable — never delete an old one.
