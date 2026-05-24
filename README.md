# Baby Sound Recognition

A push-to-record Android app that classifies a baby's vocalizations on-device. The parent taps **Record**, the app captures audio, and on Stop it returns a sound type (cry / fuss / coo / laugh / cough-sneeze / other) and — when it's a cry — a likely reason (hungry / tired / discomfort / pain / needs-burping / unsure).

**Audio never leaves the device.** No backend. No accounts. No telemetry.

See [docs/README.md](docs/README.md) for the full design. The canonical v1 build plan is [docs/IMPLEMENTATION_GUIDE.md](docs/IMPLEMENTATION_GUIDE.md).

---

## Repository layout

```
baby-sound-recognization/
├── docs/                  Design & implementation docs (start here)
├── ml/                    Python training pipeline (developer machine only)
│   ├── data/              gitignored: large audio datasets live here
│   ├── pipelines/         data ingestion, manifest, embedding extraction
│   ├── training/          Stage 1 + Stage 2 head training
│   ├── eval/              eval scripts + golden test sets + reports
│   ├── export/            TFLite export + parity checks
│   └── scripts/           one-off sanity + helper scripts
├── mobile/
│   ├── app/               Expo / React Native app source
│   └── DEVICE_NOTES.md    OEM-specific gotchas as we find them
└── scripts/               cross-cutting operational scripts
```

## Quick start

### Mobile app (push-to-record, stub model)

The app ships with a **stub inference layer** that returns plausible mock results, so you can build and use the UI end-to-end before any real model is trained.

```powershell
cd mobile\app
npm install
npx expo start
```

Scan the QR with Expo Go on an Android device, or press `a` to launch on a connected emulator.

### ML pipeline (Python)

```powershell
cd ml
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python scripts\sanity_yamnet.py
```

Then follow [ml/README.md](ml/README.md) to ingest datasets, train, evaluate, and export.

### Generating stub TFLite files (so the app can load *something*)

```powershell
cd ml
python scripts\make_stub_models.py
```

This produces `cry_detector.tflite` and `cry_reason.tflite` with random weights in `mobile/app/assets/models/`. The app will load and run them — outputs are noise, but the loader, plumbing, and UI all work. Replace with real models when training finishes.

---

## Status

v1 = push-to-record. v1.5 = continuous background listening (foreground service). See [docs/IMPLEMENTATION_GUIDE.md](docs/IMPLEMENTATION_GUIDE.md).
