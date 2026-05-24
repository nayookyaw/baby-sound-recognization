# Full Implementation Guide

This is the step-by-step build plan for the mobile-only v1. It is meant to be executed top-to-bottom over **~5–6 weeks** by a small team (1 ML engineer + 1 mobile engineer, or one full-stack engineer wearing both hats with extra time). Each milestone has a **goal**, **deliverables**, and an **exit criterion** — you do not move to the next milestone until the exit criterion is met.

It assumes the architecture and tech choices in [ARCHITECTURE.md](ARCHITECTURE.md) and [TECH_STACK.md](TECH_STACK.md) are settled. If you want to revisit those, do it before milestone 0, not in the middle.

---

## v1 product shape: push-to-record (not continuous listening)

**v1 is a push-to-record translator, not a background journal.** The parent opens the app, taps **Record** when the baby is vocalizing, taps **Stop** (or lets it auto-stop on silence), and the app shows the classification result. Each recording is saved to a local history.

This is a deliberate simplification of the continuous-listening design described elsewhere in the docs. The reasons:

1. **Ships in ~5 weeks instead of 8.** No foreground service, no OEM battery-saver workarounds, no heartbeat/uptime tracking, no boot-restart logic.
2. **Cleaner privacy posture.** The mic only turns on when the user explicitly taps record.
3. **Validates the model first.** If the cry-reason classifier turns out to be unreliable in the wild, no amount of background-service engineering saves the product. Better to find out with a manual record button.
4. **Forward-compatible.** The SQLite schema, the TFLite models, the result UI, and the history screens are all reusable when we add continuous capture in v1.5.

Continuous background listening, foreground services, and the always-on "journal" experience are **deferred to v1.5 / v2**. See the "What v2 looks like" section at the end of this file.

The other docs in this folder (ARCHITECTURE.md, features/01-dashboard.md, features/02-mobile-app.md, features/03-sound-recognition.md) currently describe the continuous-listening design. They will be updated to match Option B in a follow-up pass. Where they conflict with this guide, **this guide wins for v1**.

---

## Repository layout (target)

```
baby-sound-recognization/
├── docs/                          ← you are here
├── ml/                            (developer machine only — not shipped)
│   ├── data/                      (.gitignored: large audio)
│   ├── notebooks/                 (exploration only)
│   ├── pipelines/                 (data prep, embedding extraction)
│   ├── training/                  (head training scripts)
│   ├── eval/                      (eval scripts + golden test sets + reports)
│   └── export/                    (TFLite export + parity checks)
├── mobile/
│   ├── app/
│   │   ├── assets/
│   │   │   └── models/            (TFLite files + models.json)
│   │   ├── src/                   (React Native source)
│   │   └── ...
│   ├── modules/                   (custom config plugins, native modules)
│   └── tests/
├── scripts/                       (one-off operational scripts)
└── README.md
```

Two top-level projects: the ML training pipeline (developer machine) and the mobile app (what users install). The ML side produces TFLite files that get committed under `mobile/app/assets/models/`. The two halves never talk at runtime.

---

## Milestone 0 — Foundations (Week 1)

**Goal:** The repo exists, both halves boot, and the longest-lead-time external dependency is requested.

**Tasks:**
- Set up the monorepo with the layout above. Git, README, license.
- Set up the mobile project: `npx create-expo-app`, get it running on a real Android device in Expo Go.
- Set up the ML project: Python 3.11 venv, `pip install` the basics (tensorflow, librosa, numpy, pandas, scikit-learn, soundfile), confirm YAMNet loads.
- CI (GitHub Actions): on push, run mobile lint + typecheck, run ML lint + a tiny smoke test.
- Apply for **Baby Chillanto** access via INAOE — start the email thread on day 1; this has weeks of lead time.
- Create the Google Play Console developer account (one-time $25 fee). Set up the app entry.

**Exit criteria:**
- The Expo app shows "Hello world" on a real Android phone.
- `python ml/scripts/sanity_yamnet.py` loads YAMNet and produces an embedding from a sample WAV.
- CI is green.

---

## Milestone 1 — ML data pipeline and Stage 1 prototype (Week 2)

**Goal:** Have a working cry-vs-non-cry classifier we can be honest about. Not necessarily good — but measurable.

**Tasks:**
1. Set up `ml/data/` (gitignored). Document the layout in `ml/data/README.md`.
2. Build the AudioSet ingestion pipeline:
   - Download the labels CSV.
   - Filter to relevant classes (`Baby cry`, `Babbling`, `Baby laughter`, `Cough`, `Sneeze`, `Hiccup`, plus a sampled selection of distractor classes).
   - yt-dlp + retries pipeline to fetch and trim 10-s segments. Expect ~10–20% of YouTube IDs to be dead — document and skip.
3. Clone Donate-A-Cry. Normalize every clip: 16 kHz mono WAV, peak-normalized to -3 dBFS.
4. Begin recording the **curated home-noise set**: TV with cartoons, white noise machine, dishwasher, dog, vacuum, sibling chatter, AC. ~30 minutes of each, at multiple distances. Use a consumer phone, not a studio mic — training data should match deployment hardware.
5. Build the unified manifest (`ml/data/manifest.parquet`): one row per clip with `{path, label, source, duration, license_class}`.
6. Precompute YAMNet embeddings for everything. Cache as `.npy`.
7. Train the Stage 1 head (6-class sound type) per [ML_AND_DATASETS.md](ML_AND_DATASETS.md) §4.
8. Run the full eval matrix: internal test, ESC-50 cry-vs-not, golden set (just team-recorded clips at this stage), adversarial negatives.
9. Write up results honestly in `ml/eval/REPORT_v0.md`.

**Exit criteria:**
- Stage 1 head exists and runs end-to-end on a held-out clip.
- An eval report exists with macro-F1, per-class metrics, and confusion matrix.
- A README in `ml/` explains how to reproduce the model from scratch.

(Note: passing the ship criteria is NOT an exit criterion here — we're allowed to be bad. We just need to be *measurable*.)

---

## Milestone 2 — Push-to-record capture + Stage 1 on-device (Week 3)

**Goal:** An Android app where the parent taps **Record**, captures audio, taps **Stop**, and sees a Stage 1 classification result. End-to-end, on-device.

**Tasks:**

1. **First-run setup flow** (lightweight — no background service to explain):
   - Welcome screen: "Tap record when your baby vocalizes. The app tells you what kind of sound it was. Everything happens on this phone — nothing is uploaded."
   - Request `RECORD_AUDIO` permission with a plain-English rationale screen *before* the system prompt fires.
   - Ask the parent for the baby's date of birth (used as a model input prior). Optional but encouraged.
   - Done — straight to the Record screen.

2. **Record screen (home)**:
   - Big circular **Record** button in the center.
   - Tap once to start recording; tap again to stop. (Tap-to-toggle, not hold-to-record — easier with a baby in your arms.)
   - While recording: button turns red, live audio-level meter shows below it, a timer counts up ("00:07").
   - Maximum recording length: **30 seconds** (auto-stop with a soft warning at 25 s). Long enough to capture a clear vocalization; short enough to keep the UX snappy.
   - Optional auto-stop on silence: if RMS stays below threshold for 2 seconds after at least 3 seconds of audio has been captured, stop automatically. Configurable in Settings (default on).

3. **Audio capture** (no foreground service — recording happens only while the screen is on and the user is in the app):
   - `expo-av` (or `react-native-audio-recorder-player`) configured for **16 kHz mono PCM** capture into a temp file.
   - On stop, the temp file becomes the source clip for analysis.

4. **Analysis pipeline** (runs on Stop):
   - Show a "Analyzing..." spinner on the Record screen.
   - Load and run the Stage 1 TFLite (cry / fuss / coo / laugh / cough_sneeze / other) on the clip via `react-native-fast-tflite`.
   - On longer clips, run Stage 1 on overlapping 0.96-s windows and aggregate (mean pooling over frames).
   - Target latency: < 1 s total on a Pixel 6 for a 10-second clip.

5. **Result screen** (pushed onto the navigation stack after analysis):
   - Headline label (e.g. "Cry") + confidence percentage.
   - Full probability distribution as a small bar chart (cry 78%, fuss 12%, other 6%, …).
   - Audio player with play/pause/scrub for the just-captured clip.
   - **"Was this wrong?"** button → label correction modal.
   - **"Save"** and **"Discard"** buttons. "Save" writes the event row to SQLite and keeps the clip; "Discard" deletes both.
   - "Record again" returns to the Record screen.

6. **Local SQLite store** via `expo-sqlite`. Migrations live in `mobile/app/src/db/migrations/`. Create:
   - `events(id TEXT PK, recorded_at INTEGER, duration_ms INTEGER, label TEXT, confidence REAL, full_probs_json TEXT, clip_path TEXT, model_version TEXT, created_at INTEGER)`
   - `corrections(id INTEGER PK, event_id TEXT, original_label TEXT, corrected_label TEXT, note TEXT, corrected_at INTEGER)`
   - `user_prefs(key TEXT PK, value TEXT)`

7. **Clip storage**: encode the captured PCM to Opus (~32 kbps mono), write to `${FileSystem.documentDirectory}clips/clip-{event_id}.opus`. Delete the original temp PCM file.

8. **Real-device testing** on Pixel 6, Samsung A-series, Xiaomi mid-range, an Android 10 device. Verify mic capture works on each. Document any quirks in `mobile/DEVICE_NOTES.md`.

**Exit criteria:**
- A parent can record a clip on the home screen and see a label + confidence within 2 seconds of pressing Stop.
- "Save" persists the event and clip; the next app launch can find both.
- The flow works without crashing on at least 3 different physical devices.

---

## Milestone 3 — History, settings, export (Week 4, first half)

**Goal:** Saved recordings are browseable, correctable, exportable, and deletable.

**Tasks:**

1. **History screen** (reachable from a bottom tab or hamburger):
   - Reverse-chronological list of saved events: time/date, duration, label, confidence badge, small "play" button.
   - Tap a row → opens the Event detail screen.
   - Search/filter: by label (all, cry, fuss, …), by date range. Keep it simple — a single filter chip row at the top is enough.
   - Empty state on first install: "Your saved recordings will appear here. Tap the record button to capture one."

2. **Event detail screen** (same shape as the Result screen, with a few additions):
   - Header: timestamp, duration, headline label and confidence.
   - Audio player (`expo-av` playback of the local Opus clip).
   - Full probability distribution bar chart.
   - Model version that produced the label.
   - **"Was this wrong?"** modal — parent picks the correct class; writes to `corrections`; the displayed label updates immediately everywhere.
   - **"Delete this recording"** button → removes the Opus file and the SQLite row.

3. **Labels review queue** (optional v1 — can be deferred to v1.1):
   - A list of events the model marked **`unsure`** or **low confidence (< 0.55)**.
   - Each row: inline clip player + one-tap buttons for each class.
   - Lets motivated parents clean up their history in a batch.

4. **Settings screen**:
   - Confidence threshold for showing a cry-reason label (default 0.55) — affects Stage 2 once it's wired in M4.
   - Auto-stop on silence: on/off.
   - Maximum recording length: 15 s / 30 s / 60 s (default 30 s).
   - Retention period for saved clips: 7 d / 30 d / 90 d / "keep until I delete" (default 30 d).
   - Baby's date of birth (used as a model input prior, optional).
   - **Privacy & data**:
     - "Export everything" → produces JSON + ZIP, hands off to the Android share sheet.
     - "Delete all clips" → wipes every Opus file, keeps event metadata.
     - "Reset app" → drops the SQLite DB and the clips directory, returns to first-run setup.

5. **Export screen** (also reachable from Settings):
   - **Export today's recordings** (JSON).
   - **Export all recordings + clips** (ZIP).
   - **Export a single clip** (also reachable from Event detail).
   - Each export uses the Android share sheet — the user picks the destination (Google Drive, email, Bluetooth, etc.). The app never picks for them.

6. **Retention enforcement**: a simple check that runs on app launch (and once per app-foreground per day) — deletes any clip whose owning event is older than the retention setting. Events themselves are kept; only the audio is deleted.

**Exit criteria:**
- A teammate records 5 clips, kills the app, reopens it, and the History screen shows all 5 with correct timestamps and labels.
- "Was this wrong?" persists across app restarts.
- Export produces a valid JSON + ZIP that opens correctly in another app (Drive, email, desktop).
- After setting retention to 7 d and time-traveling the device clock forward by 8 d, clips older than 7 d are gone on next app launch.

---

## Milestone 4 — Stage 2 (cry reason) (Week 4, second half)

**Goal:** When Stage 1 says "cry," chain into the 5-class cry-reason classifier and show the result.

**Tasks:**

1. Apply for / chase Baby Chillanto access if not yet granted. If denied, proceed with Donate-A-Cry only and document the impact in `ml/eval/REPORT_v1.md`.
2. Train the Stage 2 head per [ML_AND_DATASETS.md](ML_AND_DATASETS.md) §2.
3. Run calibration (temperature scaling) — make sure a "70% confidence" really means 70% accuracy.
4. Run the full eval matrix and write `ml/eval/REPORT_v1.md`.
5. Export Stage 2 to TFLite; verify TF ↔ TFLite parity on a sanity batch.
6. Drop `cry_reason.tflite` into `mobile/app/assets/models/`. Update `models.json` with the new version and class label map.
7. Wire into the mobile app:
   - After Stage 1 finishes, if the top class is `cry` (above its own threshold), run Stage 2 on the same clip.
   - Apply the user's `cry_reason_confidence_threshold` setting — below threshold renders as `cry / unsure`.
   - For non-cry Stage 1 results, skip Stage 2 entirely.
8. Update the Result and Event detail screens:
   - When the result is a cry, show both the Stage 1 label ("Cry") *and* the Stage 2 reason ("Hungry, 62%") plus the full 5-class distribution.
   - When the result is non-cry, show only the Stage 1 result.
   - `unsure` events render with a neutral icon and the text "Cry — reason unclear" plus the probability distribution.

**Exit criteria:**
- Stage 2 acceptance criteria from [ML_AND_DATASETS.md](ML_AND_DATASETS.md) §5 are met on the golden set.
- A real recorded cry shows reason + confidence + distribution in the UI.
- `unsure` events render correctly with no broken layouts.
- Non-cry recordings do not invoke Stage 2 (verified in the inference latency log on the diagnostics screen).

---

## Milestone 5 — Privacy, polish, export hardening (Week 5)

**Goal:** Everything we promised the user about their data actually works, and the trust story is airtight.

**Tasks:**

1. **Retention enforcement**: confirm the launch-time job actually deletes old clips on schedule. Add automated tests with a mocked clock.
2. **Per-clip delete** from Event detail: works and is reflected in History immediately.
3. **Delete all clips** in Settings: wipes every Opus file but keeps event metadata.
4. **Reset app** in Settings: drops the SQLite DB and the clips directory, returns to first-run setup.
5. **Export hardening**:
   - JSON export of events (with corrections applied).
   - ZIP export of clips.
   - Combined export.
   - Manual test: each format opens correctly in Drive, email, and on a desktop after transfer.
6. **Diagnostics screen** (long-press version string in Settings):
   - Inference latency histogram (Stage 1 + Stage 2 separately).
   - Total recordings made, total clips on disk, total storage used.
   - "Share diagnostics" — exports the above as JSON (no audio, no event content, no labels of specific clips).
7. **App description / Play listing privacy statement**: write a one-paragraph plain-English summary of what the app does and doesn't do with audio. Verify against the actual code.
8. **`INTERNET` permission audit**: confirm the manifest does not request `INTERNET`. The app should genuinely be unable to make network requests.
9. **Manifest audit**: confirm `RECORD_AUDIO` is the only sensitive runtime permission. No `FOREGROUND_SERVICE`, no `FOREGROUND_SERVICE_MICROPHONE`, no `RECEIVE_BOOT_COMPLETED` in v1 — these are v1.5 additions.

**Exit criteria:**
- Each privacy action works end-to-end and is verified manually.
- The Play Store data-safety form is completed honestly: "No data collected, no data shared."
- A test phone running the app shows zero outbound network traffic in `adb`'s network monitor over a 1-hour active-use test.

---

## Milestone 6 — Beta, launch (Week 6)

**Goal:** Stable enough to put in front of real users and ship to Play Store.

**Tasks:**

1. **Final device matrix testing**: Pixel 4a / 6, Samsung A-series, Xiaomi, OPPO, an Android 10 device. Each must successfully record, analyze, save, and play back at least 5 clips.
2. **App size check**: total APK / AAB should be under 30 MB. If we're over, look at TFLite quantization and asset compression.
3. **Crash-free rate**: with the dev team and 5–10 friendlies running the app for a week, target zero hard crashes.
4. **Beta program**:
   - Closed beta track on Google Play.
   - Recruit 10–20 friendly users (friends, family with babies).
   - Publish a 2-page "what to expect" with explicit caveats about cry-reason accuracy *and* the fact that v1 is push-to-record only (no overnight journaling yet).
   - Provide a feedback channel (a simple shared form or email — *not* in-app analytics).
5. **Iterate on real feedback for ~1 week.** Fix the top 3 issues. Update the model if a recurring acoustic confusion is identified.
6. **Production release** on Google Play.
7. **Roadmap doc** maintained from this point forward in `docs/ROADMAP.md`, capturing the v1.5 / v2 wishlist (continuous background listening, iOS, optional cloud sync, partner sharing, server-side confirmation model).

**Exit criteria:**
- 10+ beta users have used the app for at least 1 week and made ≥ 5 recordings each.
- No P0/P1 bugs open for more than 48 hours.
- App available on the Play Store production track.
- A short post-launch retro is filed in `docs/RETROS/v1-launch.md`.

---

## Cross-cutting concerns (apply throughout)

These don't belong to any one milestone; they should be present from M0 onward.

### Code quality
- Linting (`ruff` + `mypy` for Python; `eslint` + `tsc --noEmit` for TypeScript).
- Pre-commit hooks for all formatters.
- CI runs all tests on every PR. No merging on red.

### Documentation discipline
- Every model retrain produces a written eval report in `ml/eval/REPORT_vN.md`. The reports are durable — never delete an old one.
- Decisions of consequence go in `docs/DECISIONS/`, one short ADR per decision. The first ADR to file is the v1 = push-to-record decision. The "why" doesn't survive in code; it survives in ADRs.
- The `DEVICE_NOTES.md` in `mobile/` is the canonical place for device-specific gotchas. Update it whenever a new device pattern is found.

### Privacy
- Never log audio. Never log raw PCM. Never log clip contents.
- The diagnostics export contains counters only — no event payloads, no labels of specific clips.
- The app never silently requests INTERNET. If we add it later (for an update-notification banner, say), the changelog says so explicitly.

### Cost watch
- This is a free or paid-once app with no backend. Operational costs are essentially zero post-launch.
- Play Store developer fee: one-time $25.
- ML training compute (GPU rental or local card) is a *developer* cost, not a per-user cost, and it's bounded.

### Ethics and trust
- The setup screen explicitly states: "this app records audio when you tap record." No mealy-mouthed wording.
- Cry-reason confidence is *always shown alongside the label*. We never strip uncertainty from the UI.

---

## Risk register (snapshot)

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Baby Chillanto access denied | Medium | Medium | Stage 2 ships with lower accuracy; honest in release notes |
| False positives erode trust before model improves | Medium | High | Adversarial negative training; heavy gating on ship criteria |
| Cry-reason accuracy plateaus below useful | Medium | Medium | `unsure` UI; honest confidence; v2 may pivot Stage 2 to "cry intensity over time" instead of categorical reason |
| Parents expect overnight journaling (the original pitch) | Medium | Medium | App store description and onboarding are explicit: v1 is push-to-record; continuous capture is v1.5 |
| Inability to monitor real-world model performance (no telemetry) | Inherent | Medium | Active beta program, in-app diagnostics export, periodic adversarial test set refresh |
| App size grows past Play Store warnings | Low | Low | TFLite is small; we're well under limits |

---

## What v1.5 / v2 looks like (so we don't paint ourselves into a corner)

Things we are *not* building in v1 but want to be possible later, without rewriting:

- **Continuous background listening (the original "journal" experience).** Foreground service, ring buffer, automatic cry detection, Today/History timelines, 24-hour heatmaps. The original [ARCHITECTURE.md](ARCHITECTURE.md) and [features/02-mobile-app.md](features/02-mobile-app.md) describe this design — it becomes the v1.5 spec.
- **iOS app.** Expo / RN gives us this almost for free.
- **Optional cloud sync** (opt-in only). Would require an account and a backend. The current SQLite schema is designed to be a clean source for sync — `id` is already a UUID, every row has a `created_at`, no PII is mixed in.
- **Partner / co-caregiver shared view.** Implies sync, which implies a backend. Same prerequisite as above.
- **Server-side "confirmation" model.** A larger PANNs CNN14 would lift accuracy ~3–5%. Would require opt-in cloud upload of clips. Explicit consent, separate dialog, off by default.
- **Active learning loop** (user corrections feed retraining). Requires a backend, requires consent.

None of these are blocked by v1's push-to-record architecture — they're additive. The data shapes, the on-device storage layout, and the model interface are all forward-compatible.

---

## Final note

Build this in the order above. The biggest unforced error would be to do all of the audio capture first, all of the ML second, all of the UI third. **Interleave the milestones** so you have a thin end-to-end path early — record → analyze → save → view in history — by the end of M2. That single end-to-end path teaches you more about the system than any one-component-at-a-time approach.

Especially: get the **first real-baby test** done as early as possible (end of M2, with Stage 1 only). Until a parent has actually tapped record on their crying baby and seen the result, every estimate in this doc is theoretical. Once they have, you will know the next three weeks of your life with much more accuracy than this document can give you.
