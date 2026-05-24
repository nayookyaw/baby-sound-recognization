# Feature: Mobile App (Android)

> **v1 vs v1.5 note:** v1 is push-to-record. The mic only runs while the user is on the Record screen and has tapped Record. There is no foreground service, no background capture, no OEM battery-saver workaround required. The continuous-listening design (foreground service, persistent notification, boot restart, heartbeat) is the **v1.5** target — see [ARCHITECTURE.md](../ARCHITECTURE.md) for that spec.

The mobile app is the entire product. The parent opens it when the baby is vocalizing, records, and gets a classification result. Everything about its design should optimize for: *being one-handed and obvious at 3am, while making the privacy story airtight.*

## Platform decision: Expo (React Native), Android-first

Already justified in [../TECH_STACK.md](../TECH_STACK.md). Short version: Expo gets us fast iteration; React Native gets us iOS later for free-ish; the heavy work (audio + TFLite) is in native modules either way.

## Why Android first

- Cheaper to test on. A used Pixel 4a is a fine target device.
- Google Play's beta tracks are friendlier than TestFlight for a small team.

iOS is on the v2 roadmap.

## App structure

```
[First-run setup]  →  [Record]   (the home screen)
                         │
                         ├──→ [Result]          (immediately after Stop)
                         ├──→ [History]
                         ├──→ [Event detail]
                         ├──→ [Labels review]   (optional v1)
                         ├──→ [Settings]
                         └──→ [Export]
```

There is no sign-in. There is no account. First-run setup is just permissions and the baby's date of birth.

## First-run setup (no account)

Shown only on first install (or after "Reset app" in Settings).

1. Welcome screen with a one-paragraph explanation: "This app records your baby's sounds when you tap record, and tells you what it heard. The mic only turns on when you tap record. Everything happens on this phone. Nothing is uploaded."
2. Request `RECORD_AUDIO` permission with a plain-English rationale screen *before* the system prompt fires.
3. Ask the parent for the baby's date of birth (used as a model input prior). Optional but encouraged.
4. Done — straight to the Record screen.

(Notably absent in v1: no notification-permission prompt, no battery-optimization explainer, no OEM-specific deep-links. None of those are needed when the mic only runs while the screen is on and the user is in the app.)

## Record (home screen)

The default screen after setup. The single most important screen.

- A large circular **Record** button in the center.
- Tap once to start; tap again to stop. Tap-to-toggle, not hold-to-record — easier with a baby in your arms.
- While recording: button turns red, live audio-level meter shows below it, a timer counts up.
- Maximum recording length: **30 seconds** by default (configurable). Auto-stop on silence is on by default.
- A "Last recording" card below the button — tap to open Event detail.

This screen should be **glance-able** — a parent picking up the phone at 3am should see a single obvious action.

## How the app actually works (under the hood)

### Audio capture

- Sample rate: **16 kHz mono PCM**. This is what YAMNet expects and is enough resolution for cry classification. Higher rates waste CPU and battery for no accuracy gain.
- Captured to a temp file via `expo-av` (or `react-native-audio-recorder-player`) while the Record button is in the "recording" state.
- Frame size: ~1024 samples (~64 ms at 16 kHz) for the live RMS-based audio-level meter and the optional silence auto-stop.

### No foreground service in v1

- Recording only happens while the user is on the Record screen with the app foregrounded.
- If the user backgrounds the app or locks the phone mid-recording, the OS will pause/cancel capture — we treat this as a normal "user stopped" and run analysis on whatever was captured (if ≥ 3 s) or discard (if shorter).
- This is the single biggest simplification vs. the v1.5 design: no service to keep alive, no OEM battery savers to fight, no manifest entries for `FOREGROUND_SERVICE*`, no boot-restart logic, no heartbeat.

### Analysis pipeline (on Stop)

1. Recording stops (user tap, auto-stop on silence, or max-length timeout).
2. Show "Analyzing..." spinner on the Result screen.
3. Load and run Stage 1 TFLite on the captured clip via `react-native-fast-tflite`. For clips longer than 0.96 s, run Stage 1 on overlapping windows (50% hop) and aggregate by mean pooling.
4. If the top Stage 1 class is `cry` (above its own threshold), run Stage 2 on the same clip.
5. Render the Result screen: headline label, audio playback, full distribution, "Was this wrong?" button, Save / Discard.
6. **Save** writes an `events` row to SQLite and encodes the captured PCM to Opus on disk. **Discard** deletes both.

Target end-to-end latency from Stop tap to Result screen visible: **≤ 2 s** on a Pixel 6 for a 10 s clip.

### Local storage

- **SQLite** (`expo-sqlite`) tables:
  - `events(id TEXT PK, recorded_at INTEGER, duration_ms INTEGER, label TEXT, confidence REAL, full_probs_json TEXT, clip_path TEXT, model_version TEXT, created_at INTEGER)`
  - `corrections(id INTEGER PK, event_id TEXT, original_label TEXT, corrected_label TEXT, note TEXT, corrected_at INTEGER)`
  - `user_prefs(key TEXT PK, value TEXT)` — recording length, auto-stop on silence, confidence threshold, retention period, baby DOB, etc.
- **Clips on disk**: under app-private storage at `clips/clip-{event_id}.opus`. Compressed to Opus (~32 kbps mono) — small, decodable by Android's native media stack.

(v1.5 will add `daily_stats` and `service_heartbeat` tables. v1 ships without them.)

### Retention enforcement (local)

- On app launch (and at most once per day on subsequent foregrounds), a small task reads the retention setting and deletes any clip whose owning event is older than the configured period.
- Event rows are kept forever by default — only the audio is deleted. Users who want to clear event history can use "Reset app" or delete events one by one from Event detail.

## Permissions, exactly

Manifest entries:

- `RECORD_AUDIO` — runtime permission.

That's it for v1. **No `FOREGROUND_SERVICE`, no `FOREGROUND_SERVICE_MICROPHONE`, no `POST_NOTIFICATIONS`, no `RECEIVE_BOOT_COMPLETED`, no `INTERNET`.**

**No `INTERNET` permission requested by default.** This is deliberate — we want the app to *prove* it can't phone home. If the user uses Export → Google Drive, the share intent hands off to Google Drive's own process, which has its own internet permission. We don't need our own.

(Note: if we add an in-app changelog or an "update available" banner in v1.1, we'll need INTERNET. We'll be explicit in the changelog when we add it.)

## Edge cases the app must handle gracefully

- **Mic permission revoked mid-session.** Detect via the recorder library's error events, surface a red "Permission needed" banner on the Record screen, and disable the record button. The user is prompted to re-grant.
- **Storage full.** On Save, if writing the Opus file fails for ENOSPC, surface a banner ("Storage full — couldn't save this clip. Free up space and try again.") and keep the event in a transient state (or discard, depending on user choice).
- **Recording interrupted by a phone call.** The OS suspends mic capture. We treat this as "user stopped at the moment the call came in" — if we captured ≥ 3 s, run analysis on what we have; otherwise discard and toast "Recording was interrupted."
- **App backgrounded mid-recording.** Same handling as a phone call — analyze what we have if it's long enough, else discard.
- **Analysis crashes (e.g. TFLite bad input).** Show a red "Couldn't analyze this clip" message on the Result screen with a Retry button. Log to the local diagnostics screen. Never silently swallow.
- **App uninstalled.** All data goes with it. No cloud copy. This is the inherent trade-off of mobile-only.

## Test devices

Minimum tested set before v1 ships:

- Pixel 6 / 7 (stock Android, reference target).
- Samsung Galaxy A series (most common mid-range globally, custom skin).
- Xiaomi / Redmi mid-range.
- One older device (Android 10) to verify back-compat.

(OEM battery-saver matrix testing is *not* required in v1 — the app doesn't run in the background. It becomes relevant again in v1.5.)

## Distribution

- **Google Play Console**: internal testing → closed beta → production.
- **EAS Build** for signed AAB.
- **EAS Update** for JS-only patches between native releases. **Model files are bundled as native assets** — updating a model requires a new native release.

## What this app does *not* do (worth repeating)

- It does not have an account or sign-in.
- It does not communicate with any server we operate.
- It does not collect telemetry, analytics, or crash data automatically.
- It does not listen continuously or in the background. The mic is off unless the user is on the Record screen and has tapped Record. (Continuous listening is the v1.5 target.)
- It does not improve its model from your usage. The model updates only when the developer ships a new app version.
- It does not work without microphone permission — that's the one runtime permission it needs.
