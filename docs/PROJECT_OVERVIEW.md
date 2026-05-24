# Project Overview

## Problem

Parents and caregivers of infants under 1 year old constantly try to decode their baby's vocalizations. Is the baby crying because they are hungry? Tired? In discomfort? Is that sound a real cry, or just fussing that will pass on its own?

This is exhausting, especially at night, and especially for first-time parents. There is no objective record of "how much did the baby cry today, and when?" — which makes it hard to spot patterns or share context with a pediatrician.

## What this project does

A single Android app that the caregiver opens when the baby is vocalizing, that:

- Captures audio **on demand** — the parent taps a **Record** button, the app records, and the parent taps **Stop** (or it auto-stops on silence).
- Runs **on-device ML models** on the captured clip to detect what kind of vocalization it was.
- Classifies the recording as `cry`, `fuss`, `coo/babble`, `laugh`, `cough/sneeze`, or `other`.
- When the recording is a cry, attempts a finer classification: `hungry`, `tired`, `discomfort`, `pain`, `needs-burping` — with an explicit confidence score and an "unsure" outcome.
- Stores every saved recording locally in a SQLite database on the phone, together with the audio clip.
- Presents the result immediately on a Result screen, plus a list of past recordings through **in-app screens** — no separate dashboard, no website, no second device.
- Lets the caregiver **correct** a misclassification (updates the local UI; clips and corrections never leave the device).
- Optionally lets the user **export** recordings and clips to Google Drive or via the Android share sheet for backup or to show a doctor.

Everything happens on the phone. There is no backend. There is no cloud account. **Audio never leaves the device.**

### v1 is push-to-record, not continuous

The mic only turns on when the user explicitly taps record. **Continuous background listening with automatic cry detection is the v1.5 target** — see [IMPLEMENTATION_GUIDE.md](IMPLEMENTATION_GUIDE.md) for the canonical v1 spec. The rest of this overview describes v1 unless otherwise noted.

## Target user

- **Primary:** parents of infants aged 0–12 months.
- **Secondary:** night nannies, postpartum doulas, daycare staff for young infants.
- **Not in scope:** older children, multi-child rooms with simultaneous criers, NICU / clinical use.

## In scope (v1)

- **Push-to-record capture** — a Record button on the home screen, with tap-to-stop, auto-stop on silence, and a max-length cap.
- Baby cry vs. non-cry detection on the recorded clip.
- Cry type classification (5 categories) with explicit "unsure" outcome.
- In-app **Result screen** (immediately after each recording) and **History list** (saved recordings, reverse-chronological).
- Manual correction of labels (updates the local store).
- Manual export of recordings (JSON) and clips (ZIP) to Google Drive / Android share sheet.
- Single phone = single instance. The phone *is* the account.
- Clip retention controlled by the user (default: 30 days, then auto-delete from local storage).

## Out of scope (v1 — explicitly)

- **Continuous background listening / overnight journaling.** v1 only records when the parent taps the Record button. **Automatic cry detection while the app is in the background is the v1.5 target** — see [IMPLEMENTATION_GUIDE.md](IMPLEMENTATION_GUIDE.md).
- **24-hour timeline / weekly heatmap / daily aggregates.** Tied to continuous capture; deferred to v1.5.
- **Backend, cloud sync, web dashboard.** Deferred. Everything is on the phone.
- **iOS app.** Android only for v1.
- **Multi-device access.** A partner with a different phone cannot see the same data. The app is single-device by design.
- **Online model improvement from corrections.** User corrections fix the local UI but do not get uploaded for retraining. The developer ships a new model bundled in a new app release.
- **Multi-baby disambiguation.** If two babies cry at once, we tag the event as `cry` but do not attempt to identify *which* baby.
- **Medical advice.** The app never says "your baby is sick" or "go to the ER." It surfaces patterns; it does not diagnose.
- **Sleep coaching, feed scheduling, or other parenting recommendations.** We detect; we don't prescribe.
- **Push notifications.** We are not a baby monitor product competing with Nanit / Owlet — we are a *recognition* product. Notifications come back into scope alongside continuous listening in v1.5.

## What success looks like

- **Model:** ≥ 0.90 F1 for cry vs. non-cry on a held-out, parent-recorded test set. ≥ 0.70 macro-F1 for the 5-class cry-reason task. False-positive rate (TV / dog / sibling misclassified as baby cry) under 5% on a noise-heavy negative set.
- **Product:** A parent whose baby is crying can open the app, tap Record, capture a few seconds of the cry, and within ~2 seconds of pressing Stop see "Cry — hungry, 62%" with a playback of what they just recorded. Recording feels obvious enough that someone using it for the first time at 3am doesn't have to think.
- **Operational:** The app launches quickly, records and analyzes a 10-second clip in under 2 seconds on a mid-range Android, and never burns the user with a crash, a stuck spinner, or unexpected storage growth.

## Non-goals worth restating

- **We are not building a generic sound classifier.** We are specifically tuned for infant vocalizations and the noises commonly found in a nursery.
- **We are not a baby monitor.** We don't stream audio to a parent's other device. We don't have a remote view.
- **We are not chasing 99% accuracy on cry-reason.** The scientific evidence that cry *reason* is reliably distinguishable from acoustic features alone is mixed. We will be honest about confidence and surface "unsure" liberally rather than confidently guess.
- **We are not collecting any audio from users.** Not for analytics, not for model improvement, not for crash diagnostics. The promise is total.
