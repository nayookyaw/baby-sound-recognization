# Tech Stack

> **v1 vs v1.5 note:** v1 is push-to-record (see [IMPLEMENTATION_GUIDE.md](IMPLEMENTATION_GUIDE.md)). Rows in the library table below tagged **v1.5** are for the continuous-listening / foreground-service architecture and are **not** installed in v1.

Every choice below is followed by *why this and not the obvious alternatives*. If you disagree with a choice, the "why" is where to push back.

This is a mobile-only app. There is no server-side stack to choose.

## Mobile: Expo (React Native), Android-first

**Choice:** Expo SDK 50+ with EAS Build, targeting Android. Bare RN is available if we need to drop down for a native module Expo doesn't expose.

**Why Expo over bare React Native:**
- The dev loop (OTA updates via EAS Update, EAS Build, expo-dev-client) is dramatically faster than maintaining a bare RN Android project for a small team.
- For everything we need — audio recording, foreground service, TFLite, notifications — there are either first-party Expo modules or community config plugins. We do not have to eject.
- If we later need a native module Expo doesn't have, we can add a **local Expo config plugin** without ejecting. So Expo is not a one-way door.

**Why React Native at all, and not native Kotlin / Jetpack Compose:**
- We will likely want iOS in v2. Building twice is a tax we don't need to pay.
- The audio + ML inference layer is the hard part, and that runs through native modules anyway — so the "React Native is slower than native" concern is mostly moot for our hot path.

**Why Android first:**
- Cheaper to test on. A used Pixel 4a or a $150 Android is a fine target device.
- Easier policy story for foreground services + microphone access (Apple's iOS background restrictions are stricter).
- Google Play's beta tracks are friendlier than TestFlight for a small team.

## Key libraries

| Library | Scope | Purpose | Why chosen |
|---|---|---|---|
| `expo-av` (or `react-native-audio-recorder-player`) | v1 | Raw PCM audio capture | Need raw PCM access, not the simpler MP3-only recorder |
| `react-native-fast-tflite` | v1 | On-device TensorFlow Lite inference | Actively maintained, supports NNAPI/GPU delegates, takes raw float arrays |
| `expo-sqlite` | v1 | Local event store | Battle-tested, syncs well with Expo lifecycle |
| `expo-file-system` | v1 | Local clip management | Native file IO for the clips directory |
| `react-native-mmkv` | v1 | Fast key-value store for prefs | Faster than AsyncStorage; good for hot-path reads |
| `expo-sharing` | v1 | Triggering the Android share sheet for export | Standard, no permissions needed |
| `expo-media-library` (optional) | v1 | Saving exports to the user's Downloads folder | Optional — only if "Save to phone" export is offered |
| `expo-secure-store` | v1.1 | Storing the user's local "lock" / PIN if we add app-lock in v1.1 | Hardware-backed where available |
| `expo-task-manager` + custom config plugin | **v1.5** | Android foreground service that survives screen-off | Standard pattern for long-lived background work in Expo. Only added when continuous listening lands. |
| `expo-notifications` | **v1.5** | Persistent listening notification + optional cry alerts | First-party, low friction. Tied to the foreground service. |

## ML toolchain (developer side, not shipped to users)

The training pipeline runs on the developer's machine. It produces TFLite files that are bundled with the app.

**Choice:** TensorFlow / Keras for training; TFLite for export. Python 3.11+.

- Training scripts live in `ml/training/`.
- Outputs are two TFLite files: `cry_detector.tflite` (Stage 1) and `cry_reason.tflite` (Stage 2).
- These files are checked into the app bundle under `mobile/app/assets/models/` (and tracked with Git LFS, since they're a few MB each).
- A model version string is also written into a JSON manifest next to the TFLite files; the app reads this and stamps it onto each event row.

**Why YAMNet as the base:**
- Trained on AudioSet, which includes a large set of baby and infant sound classes.
- Outputs 1024-dim embeddings per 0.96-second window — useful even before fine-tuning.
- Small (~3.7 MB), TFLite-friendly, well-documented for Android.

**Alternatives considered:**
- **PANNs (CNN14)**: more accurate, but ~80 MB. Too big to run on-device in a battery-friendly way. Not used.
- **AST (Audio Spectrogram Transformer)**: SOTA accuracy, very heavy. Not viable for mobile.
- **wav2vec2 / Whisper**: trained on adult speech, empirically poor on infant vocalizations. Skip.

See [ML_AND_DATASETS.md](ML_AND_DATASETS.md) for the full training plan.

## What is intentionally *not* in the stack

- **No backend.** No FastAPI, no Django, no Node, nothing. The entire system runs on the phone.
- **No database server.** SQLite on the phone is the only store.
- **No object storage.** Clips live in app-private storage. Lifecycle management is a local periodic job.
- **No analytics SDKs.** Not Mixpanel, not Amplitude, not Firebase Analytics. We don't measure user behavior; we don't need to.
- **No cloud crash reporting** (e.g. Sentry) by default. Crash logs are valuable, but a crash log from a baby-audio app uploaded to a third-party service is a privacy story we'd rather not have. If we add this in v1.1, it will be strictly opt-in with an explicit dialog and zero PII.
- **No web dashboard.** The dashboard is in-app.
- **No auth.** No accounts, no login. The phone is the account.
- **No realtime / WebSocket / streaming uploads.** Pure local operation.
- **No third-party ML APIs** (Google Cloud Speech, AWS Transcribe). They are for adult speech and would require uploading audio — the opposite of our privacy posture.

## Distribution

- **Google Play Console** for distribution. Internal testing → closed beta → production.
- **EAS Build** to produce signed AAB files for Play upload.
- **EAS Update** for JS-only bundle updates between native releases. *Model files are bundled as native assets; updating the model requires a new native release.* This is fine — we expect to ship a new app version when we have a new model anyway.

## Observability (local-only)

Since we don't have a backend, observability is local:

- A small in-app debug screen (accessible via a long-press on the version number in Settings) shows:
  - Last 50 inferences with latency.
  - VAD trigger rate.
  - Foreground service uptime and any detected gaps.
  - SQLite row counts and storage usage.
- The user can tap "Email me a diagnostics file" — this exports a small JSON of these counters (no audio, no event content) via the Android share sheet. The user chooses where it goes.

This gives the developer a way to debug user reports without ever exfiltrating data from the device.
