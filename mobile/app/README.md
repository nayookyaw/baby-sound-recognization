# Mobile app (Expo / React Native, Android-first)

Push-to-record baby sound classifier. v1 — see [../../docs/IMPLEMENTATION_GUIDE.md](../../docs/IMPLEMENTATION_GUIDE.md) for the canonical spec.

**Targets Expo SDK 54.** The audio recording + playback uses [`expo-audio`](https://docs.expo.dev/versions/latest/sdk/audio/) (replacing the deprecated `expo-av` from earlier SDKs).

## Quick start

```powershell
npm install
npx expo install --fix     # aligns any version drift to what SDK 54 expects
npx expo start
```

Then scan the QR with **Expo Go** on an Android device, or press `a` to launch an Android emulator.

If you ever see "incompatible with this version of Expo Go" again: your phone's Expo Go is newer than the SDK pinned here. Bump `expo` in `package.json` and re-run `npx expo install --fix`.

The app ships with a **stub inference layer** (see `src/ml/stub.ts`) that returns plausible mock results, so you can use the entire UI before any real model is trained or bundled.

## Building a development client (when you need TFLite)

`react-native-fast-tflite` is a native module, so Expo Go won't load it. To use real models you'll need a custom dev client:

```powershell
npx expo install expo-dev-client
npx eas build --profile development --platform android
```

Or build locally with `npx expo run:android` if you have the Android SDK set up.

## Folder layout

```
mobile/app/
├── assets/
│   └── models/                  bundled TFLite (cry_detector.tflite, cry_reason.tflite) + models.json
├── src/
│   ├── App.tsx                  app entry + boot (db + clips dir)
│   ├── audio/recorder.ts        expo-av wrapper for 16 kHz mono recording
│   ├── components/              reusable UI (RecordButton, AudioLevelMeter, ProbabilityBarChart, AudioPlayer, CorrectionModal)
│   ├── db/
│   │   ├── index.ts             open/close, migrations
│   │   ├── migrations.ts
│   │   ├── queries.ts           events / corrections / counts
│   │   └── types.ts             EventRow, CorrectionRow, label types
│   ├── export/exporter.ts       JSON export + Android share sheet
│   ├── ml/
│   │   ├── inference.ts         single runInference() entry point
│   │   ├── labels.ts            display strings + colors
│   │   └── stub.ts              deterministic mock results (used until real models bundled)
│   ├── navigation/              react-navigation stack + tabs
│   ├── retention/enforce.ts     once-per-day clip cleanup based on retention setting
│   ├── screens/                 FirstRun, Record, Result, History, EventDetail, LabelsReview, Settings, Export, Diagnostics
│   ├── storage/
│   │   ├── clips.ts             ./clips/*.m4a management
│   │   └── prefs.ts             read/write user_prefs row-store
│   ├── theme/index.ts           colors / spacing / type
│   └── util/                    id (UUID), time (formatters)
├── app.config.ts                Expo config — RECORD_AUDIO + INTERNET blocked
├── package.json
├── tsconfig.json
├── babel.config.js
└── eas.json
```

## Replacing the stub model with real models

1. Train on the developer machine: see [../../ml/README.md](../../ml/README.md).
2. Export: `python ../../ml/export/export_tflite.py --stage 1 --out assets/models/cry_detector.tflite`
3. Same for Stage 2.
4. `export_tflite.py` updates `assets/models/models.json` with `"stub": false`.
5. Rebuild the dev client (model files are native assets — `eas update` doesn't ship them).
6. The inference layer (`src/ml/inference.ts`) will auto-detect `stub: false` and switch path.

Note: the real TFLite path in `src/ml/inference.ts` is currently a fallback to stub. To finish wiring it: install `react-native-fast-tflite`, add a YAMNet TFLite asset (or precomputed embedding extraction), and implement the embedding pipeline before calling the head models. The interfaces are already in place; this is the last bit of work to ship a real model.

## Privacy & permissions

- **Only `RECORD_AUDIO` is requested.** Everything else is in `blockedPermissions` in `app.config.ts`.
- **No `INTERNET` permission.** The app cannot make network calls. Export uses the Android share sheet, which hands off to the destination app's own process.
- See `src/storage/clips.ts` — clips live in `${FileSystem.documentDirectory}clips/clip-{event_id}.m4a`. Retention enforcement deletes them based on `user_prefs.retentionDays` (default 30).

## Useful scripts

```powershell
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
```

## Limitations of v1 vs v1.5

- **No background listening.** Mic is off unless you're on the Record screen with the button pressed.
- **No foreground service.** App in the background = no recording.
- **No 24-hour timeline or weekly heatmap.** History is a flat list. Aggregates come with v1.5.

See [DEVICE_NOTES.md](../DEVICE_NOTES.md) for OEM-specific gotchas as we discover them.
