# Feature: Baby Sound Recognition

> **v1 vs v1.5 note:** v1 is push-to-record — analysis runs on a clip the parent recorded by tapping the Record button. There is no automatic cry detection, no background listening, no real-time "cry started / cry ended" state machine. Those belong to **v1.5**. The classification logic, the two-stage cascade, and the model behavior are the same in both versions.

This is the *product* feature. The app surfaces it through the Record, Result, History, and Event detail screens.

This document is the **product spec** for the recognition feature — what it detects, how it presents results, and what guarantees it makes to the user. The **engineering plan for accuracy** lives in [../ML_AND_DATASETS.md](../ML_AND_DATASETS.md).

## What it detects

The classifier has two stages. Both run **entirely on-device** via TFLite. In v1, both run **once** per user-initiated recording (after Stop).

### Stage 1 — Sound type (always runs)

A 6-class classifier on the recorded clip:

| Class | What counts | Why we care |
|---|---|---|
| `cry` | Sustained, loud, harmonic vocalization with the typical cry contour | The main event |
| `fuss` | Short, low-intensity grumbles, whines, pre-cry "warm-ups" | Distinguishing from a real cry matters — fussing often resolves on its own |
| `coo_babble` | Vowel-like cooing, early consonant babbling ("ba-ba", "da-da") | Positive vocalization, useful developmentally |
| `laugh` | Laughter / squeals of delight | Positive vocalization, parents love seeing this in their history |
| `cough_sneeze` | Cough, sneeze, hiccup, sniffle | Lets us *not* mislabel these as cries; potentially useful health pattern |
| `other` | Anything else (TV, dog, sibling, adult voice, white noise, AC, traffic) | The "junk drawer" class — keeps us from forcing a label on non-baby audio |

### Stage 2 — Cry reason (only runs when Stage 1 = `cry`)

A 5-class classifier on the cry clip, plus an explicit *unsure* outcome:

| Class | What it tries to capture |
|---|---|
| `hungry` | Rhythmic, "neh"-like cry that builds up |
| `tired` | Whiny, congested, "owh"-like cry, often with eye-rubbing context |
| `discomfort` | Diaper, temperature, position — sharp onset, often short |
| `pain` | High-pitched, sudden, sustained — also includes colic / belly pain |
| `needs_burping` | "Eh"-like cry, often after feeding |

Plus a sixth runtime outcome: **`unsure`** — emitted when no class is above the confidence threshold. This is a feature, not a failure. It is far better to say "we don't know" than to confidently guess wrong.

## A note on cry-reason science

The Dunstan Baby Language taxonomy ("neh" = hungry, "owh" = tired, etc.) is *popular*, has *some* peer-reviewed support, but is **not** rigorously validated by large independent studies. Acoustic cry analysis as a research field exists (e.g. Baby Chillanto database studies for pathological cry detection), but generalizing "I am hungry" vs "I am tired" purely from audio in a noisy home is an unsolved problem.

We are honest about this in the UI:

- We always show confidence percentages, never just a label.
- We default the confidence threshold to **0.55** (anything below → `unsure`).
- The parent's correction is treated as ground truth and overrides the model's label in the UI immediately.

## What the feature does *not* do

- It does not transcribe speech (there's no speech to transcribe).
- It does not identify *which* baby is crying in a multi-baby room.
- It does not diagnose illness. A cough-detection event is logged; we never say "your baby has a cold."
- It does not detect non-vocal events: bottle drop, door slam, sleep-positioner alarm. Those are `other`.
- It does not run on a clip uploaded externally — recognition is real-time only on what the phone records via the Record button.
- It does not send anything to any server. Both stages run on-device.
- **It does not listen continuously in v1.** The mic only runs when the parent has tapped Record and is on the Record screen.

## User-facing behavior in detail

### A complete capture, end to end

1. Parent opens the app to the Record screen.
2. Parent taps the **Record** button. Mic turns on, live audio-level meter activates, timer starts.
3. Parent captures the baby's vocalization. Recording stops when:
   - The parent taps Record again, **or**
   - Auto-stop on silence fires (≥ 3 s of audio captured, then 2 s below RMS threshold), **or**
   - The max-length timeout fires (default 30 s).
4. App pushes the Result screen with an "Analyzing..." spinner.
5. Stage 1 runs. If the top class is `cry` (above its threshold), Stage 2 runs on the same clip. Target end-to-end: ≤ 2 s on a Pixel 6.
6. Result screen renders:
   - Headline label (`cry — hungry, 62%` or `coo_babble, 71%` or `cry — unsure, 41%`).
   - Audio playback of the just-captured clip.
   - Full Stage 1 distribution (always) + Stage 2 distribution (when applicable).
   - **Save** / **Discard** / **Was this wrong?** buttons.
7. On **Save**, an event row is written to SQLite: `{label, confidence, full_probs_json, clip_path: clips/clip-{uuid}.opus, model_version, recorded_at}`. The clip is Opus-encoded and persisted.
8. On **Discard**, the captured PCM is deleted and no event row is written.

### When the parent corrects a label

1. Parent taps "Was this wrong?" on the Result or Event detail screen.
2. They pick the correct class.
3. A row is written to `corrections`: `{event_id, original_label, corrected_label, note, corrected_at}`.
4. All screens immediately use the corrected label.
5. **The Stage 2 model itself is not changed.** It will not improve from this correction unless the user manually exports the clip and contributes it to the developer for the next training run.

## Confidence threshold UX

A single global `cry_reason_confidence_threshold` setting (default 0.55). Below this threshold, the cry's reason is rendered as `cry / unsure` regardless of the top class.

Why expose this:
- Some parents prefer "always tell me your best guess" (set to 0.0).
- Some prefer "only tell me when you're really sure" (set to 0.80).
- Default 0.55 is a reasonable middle — empirically, model accuracy on our held-out set above this threshold is materially better than below.

## Latency and timing

- **Stage 1 (sound type)**: < 1 s for a 10-second clip on a Pixel 6 (windowed inference + mean pooling). Smaller clips are proportionally faster.
- **Stage 2 (cry reason)**: < 1 second per clip. Runs once, only when Stage 1's top class is `cry`.
- **Result visible**: ≤ 2 s from Stop tap to fully rendered Result screen, on a Pixel 6.

## Failure modes we acknowledge to the user

- **A loud TV with a crying baby on screen.** Likely classified as cry. In practice this is rare; the parent can correct it.
- **A sibling crying.** A 2-year-old's cry is acoustically distinct from a < 1-year-old's, but the boundary blurs. We document this in the app description and recommend it for households with one infant.
- **White noise machine bleeds into the recording.** Real risk — handled in dataset selection by including heavy white-noise negatives in training. We benchmark on this specifically.
- **Pacifier sucking noises.** Currently `other`; sometimes confused with fussing. Acceptable.
- **Very short recordings (< 1 s).** Below YAMNet's window. The app shows a friendly "That was too short — try again with at least a couple of seconds of audio" instead of running inference.

## Metrics we will track (locally, for the diagnostics screen)

These are visible only on the developer-facing diagnostics screen (long-press version string) — they exist to help debug user reports without uploading any data:

- Recordings made, by class.
- Confidence distribution.
- Inference latency histogram (Stage 1 + Stage 2 separately).
- Storage usage breakdown.

The user can export these as a JSON file via the share sheet if they want to send them to the developer for support. We never collect them automatically.

## What changes in v1.5 (preview)

When continuous listening lands, this doc gains:

- A "cry started" / "cry ended" detection state machine that runs Stage 1 on rolling 1-second windows and auto-captures clips with a 5-second pre-roll buffer.
- Automatic event creation without any parent action.
- Optional long-cry notifications.

The classifier itself does not change between v1 and v1.5 — only the trigger does.
