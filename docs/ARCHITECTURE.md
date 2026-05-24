# System Architecture

> **Status note (v1 vs v1.5):** This document describes the **continuous-listening architecture**, which is the **v1.5 / v2 target**. The shipping v1 is push-to-record only — no foreground service, no VAD, no ring buffer, no heartbeat. For v1, the canonical spec is [IMPLEMENTATION_GUIDE.md](IMPLEMENTATION_GUIDE.md). The data flow below describes how a single cry event will be detected automatically once continuous listening is added; in v1 the same flow runs only on a clip the user manually recorded.

The entire system runs on a single Android phone. There is no backend, no server, no cloud component. This document describes how the app is structured internally.

## High-level diagram

```
┌────────────────────────────────────────────────────────────────────────┐
│                  ANDROID PHONE (Expo / React Native app)               │
│                                                                        │
│   ┌────────────────────────────────────────────────────────────────┐   │
│   │                       NATIVE LAYER                             │   │
│   │  ┌──────────────────────────────────────────────────────────┐  │   │
│   │  │ Audio capture (foreground service)                       │  │   │
│   │  │   ↓ 16 kHz mono PCM, 1-second windows                    │  │   │
│   │  │ VAD / energy gate (RMS + ZCR) — skips silence            │  │   │
│   │  │   ↓                                                      │  │   │
│   │  │ 5-second ring buffer (in-memory)                         │  │   │
│   │  │   ↓                                                      │  │   │
│   │  │ TFLite Stage 1: cry vs. non-cry (~2 MB)                  │  │   │
│   │  │   ↓ if cry confirmed (3 consecutive windows)             │  │   │
│   │  │ Persist 10-second clip (5s pre-roll + 5s after detect)   │  │   │
│   │  │   ↓                                                      │  │   │
│   │  │ TFLite Stage 2: cry-reason 5-class (~5 MB)               │  │   │
│   │  └────────────────────┬─────────────────────────────────────┘  │   │
│   │                       │ event row + clip path                  │   │
│   └───────────────────────┼──────────────────────────────────────┬─┘   │
│                           ▼                                      │     │
│   ┌────────────────────────────────────────────────────────────┐ │     │
│   │                    LOCAL STORAGE                           │ │     │
│   │  ┌────────────────────┐    ┌─────────────────────────────┐ │ │     │
│   │  │ SQLite (events,    │    │ App-private file storage    │ │ │     │
│   │  │ corrections,       │    │ (Opus-compressed clips)     │ │ │     │
│   │  │ daily aggregates)  │    │                             │ │ │     │
│   │  └────────────────────┘    └─────────────────────────────┘ │ │     │
│   └────────────────────────────────────────────────────────────┘ │     │
│                           ▲                                      │     │
│                           │ queries                              │     │
│   ┌───────────────────────┴──────────────────────────────────────▼─┐   │
│   │                         JS / UI LAYER                          │   │
│   │   Listening (home)   Today    History    Event detail          │   │
│   │   Labels queue       Settings    Export                        │   │
│   └────────────────────────────────────────────────────────────────┘   │
│                                                                        │
└────────────────────────────────────────────────────────────────────────┘
                                  │
                                  │ (only on explicit user action)
                                  ▼
                       ┌─────────────────────────┐
                       │ Android share sheet /   │
                       │ Google Drive / email /  │
                       │ ... (user's choice)     │
                       └─────────────────────────┘
```

Everything inside the phone box is local. The arrow leaving the phone fires only when the user taps an explicit "Export" button — there is no automatic upload.

## Components

### 1. Audio capture (native, foreground service)

- Runs as an Android *foreground service* so the OS does not kill it when the screen is off.
- A persistent notification ("Listening for your baby") is shown — required by Android policy and the right thing to do for user trust.
- Service type declared as `microphone` (Android 14+ requirement).
- Sample rate: **16 kHz mono PCM**. This is what YAMNet expects and is enough resolution for cry classification.
- Frame size: 1024 samples (~64 ms) for the energy gate, aggregated into 1-second windows for inference.

### 2. VAD / energy gate (native)

- Cheap RMS + zero-crossing-rate filter. If the latest few windows fall below a tunable noise floor, ML inference is skipped.
- This is what makes the battery profile tolerable — the heavy model runs only when something is actually happening.
- Implemented in native code (Kotlin or a small C++ module) so the JS bridge is never crossed for silent frames.

### 3. Ring buffer (native)

- 5 seconds of recent audio held in memory. When a cry is detected, the buffered pre-roll plus the next 5 seconds form the clip we save.

### 4. On-device inference (TFLite, via `react-native-fast-tflite`)

Two models, both bundled in the APK / AAB:

- **Stage 1 — cry detector** (binary): runs on every non-silent 1-second window. Target latency: < 200 ms on a Pixel 4a.
- **Stage 2 — cry-reason classifier** (5-class): runs once per confirmed cry event, on a 10-second clip. Target latency: < 1 second.

Both use a frozen YAMNet backbone + a small trainable head. See [ML_AND_DATASETS.md](ML_AND_DATASETS.md).

### 5. Local storage

- **SQLite** (`expo-sqlite`) tables:
  - `events(id, started_at, ended_at, label, confidence, full_probs_json, clip_path, source_model_version, ...)`
  - `corrections(id, event_id, original_label, corrected_label, corrected_at, note)`
  - `daily_stats(date, total_cry_minutes, longest_stretch_seconds, dominant_label, ...)` — recomputed on the fly or cached
  - `user_prefs(key, value)` — retention period, confidence threshold, notification settings, etc.
- **App-private file storage** for clips. Named `clip-{event_id}.opus`.
  - Clips are **Opus-compressed** (~32 kbps mono). Excellent on voice, ~10× smaller than raw PCM, decodable by the standard Android media stack.
  - Storage budget is enforced: a background retention job deletes clips older than the user's setting.

### 6. UI layer (React Native)

Standard Expo / React Native app structure. The UI reads from SQLite and renders timeline, statistics, and clip playback. Nothing in the UI layer talks to the network.

## What runs where (summary)

| Concern | Native layer | JS / UI layer | Off-device |
|---|---|---|---|
| Audio capture | ✅ | | |
| VAD | ✅ | | |
| ML inference | ✅ | | |
| Event storage | (via SQLite) | (queries) | |
| Clip storage | (via FS) | (file URIs) | |
| UI screens | | ✅ | |
| Aggregate stats | | ✅ (computed from SQLite) | |
| Notifications | (foreground service notif) | (cry alerts) | |
| **Anything network** | | | **Only user-initiated export.** No automatic communication. |

## Data flow: a single cry event, end to end

1. Foreground service records a 1-second window of 16 kHz mono PCM.
2. VAD gate sees enough energy → window goes to the Stage 1 detector.
3. Detector returns `cry: 0.91`. The app marks "cry started" and continues sampling.
4. After 3 consecutive cry-positive windows, the app captures the buffered 5-second pre-roll and keeps recording.
5. After 3 consecutive cry-negative windows (cry ended), the clip is finalized: pre-roll + cry + 5-second tail. Encoded to Opus and written to app-private storage as `clip-{uuid}.opus`.
6. Stage 2 classifier runs on the clip. Returns `{hungry: 0.62, tired: 0.18, discomfort: 0.12, pain: 0.05, burping: 0.03}`.
7. App picks `hungry` (above the 0.55 threshold), otherwise emits `unsure`.
8. Event row written to SQLite: `{started_at, ended_at, label: "cry/hungry", confidence: 0.62, full_probs_json, clip_path}`.
9. The Listening home screen updates ("Last event: 3:42 am, cry — hungry, 62%"). Today and History tabs reflect the new event next time they're opened or refreshed.
10. If the user opens the event later and corrects the label, a row is written to `corrections` and the displayed label is updated. The Stage 2 model itself is not affected — model improvements come in the next app release.

## Failure modes and how we handle them

- **Mic permission revoked.** Detected via `AudioRecord` errors. The home screen flips to a red "Permission needed" banner. The foreground service stops cleanly. No silent half-broken state.
- **Storage full.** New clip writes pause; events continue to be recorded without clips. A banner explains. Retention cleanup is suggested.
- **App killed by OEM battery saver.** This is the highest-risk failure on Android. We mitigate with:
  - Per-OEM setup guidance in the onboarding wizard (Xiaomi, OPPO, Huawei flows).
  - Optional opt-in to `requestIgnoreBatteryOptimizations`.
  - **Heartbeat self-monitoring**: every minute the service writes a timestamp to SQLite. On next launch, gaps are surfaced honestly: "service was killed at 02:14 — no recording until 06:55." We do not lie about uptime.
- **Phone reboot.** The service auto-restarts on boot if the user opted in. Otherwise, the user must reopen the app.
- **Phone lost or wiped.** History is gone. This is documented up front. The "Export" feature is the user's only backup option.
- **Model disagreement vs. user perception.** The "Was this wrong?" button on each event is the relief valve. We never claim higher certainty than the model produced.

## What "no backend" means concretely

- No user accounts. The app launches straight into the home screen on first install (after permissions onboarding).
- No login, no password, no email verification.
- No analytics SDKs (no Mixpanel, no Amplitude, no Firebase Analytics).
- No automatic crash reporting that uploads device data. Crash reports — if enabled at all — are local only, or strictly opt-in with explicit "send a crash report this once" prompts (we'll likely just skip cloud crash reporting entirely for v1).
- No remote config. Anything that needs to change requires an app update.
- No A/B testing of models. Each app version ships exactly one Stage 1 and one Stage 2 TFLite bundle.
- No silent network calls. The only outbound network traffic the app produces is whatever the user explicitly triggers (e.g., the Android share sheet when they tap "Export to Google Drive").

This is the architectural commitment that underwrites the privacy claim. It is also what makes the app dramatically simpler to build.
