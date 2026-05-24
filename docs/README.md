# Baby Sound Recognition — Documentation

This folder contains the full design and implementation plan for the **Baby Sound Recognition** project. The system listens to a baby (under 1 year old) and classifies their sounds — primarily distinguishing **crying vs. non-crying** and, where the model is confident, the **type of cry / sound** (e.g. hunger, discomfort, tiredness, cooing, laughing).

**This is a mobile-only product.** The entire app runs on a single Android phone. There is no backend, no cloud database, no server-side inference, and no web dashboard. Audio never leaves the device.

The goal of this documentation is to be precise enough that an engineer can pick it up and build the system end-to-end without further design decisions.

---

## How to read these docs

Read them in order the first time. After that, jump to whichever file you need.

| # | File | What's in it |
|---|------|--------------|
| 1 | [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) | Problem statement, target user, scope, non-goals |
| 2 | [ARCHITECTURE.md](ARCHITECTURE.md) | On-device architecture, data flow, components |
| 3 | [TECH_STACK.md](TECH_STACK.md) | Concrete tech choices and *why* each was picked |
| 4 | [features/01-dashboard.md](features/01-dashboard.md) | In-app dashboard spec (screens, data, UX) |
| 5 | [features/02-mobile-app.md](features/02-mobile-app.md) | App spec (background recording, permissions, lifecycle) |
| 6 | [features/03-sound-recognition.md](features/03-sound-recognition.md) | Sound recognition feature spec (UX + behavior) |
| 7 | [ML_AND_DATASETS.md](ML_AND_DATASETS.md) | **The accuracy plan**: datasets, model, training, evaluation |
| 8 | [IMPLEMENTATION_GUIDE.md](IMPLEMENTATION_GUIDE.md) | Step-by-step build plan — milestones, tasks, exit criteria |

---

## TL;DR of the project

- **Mobile app** (Android, built with **Expo / React Native**). The parent taps a **Record** button when the baby is vocalizing, the app captures audio, and on Stop it runs **on-device TensorFlow Lite models** to classify the sound. Each recording is saved to a local history.
- **v1 is push-to-record**, not continuous background listening. The mic only runs when the user explicitly taps record. Continuous overnight capture is on the v1.5 roadmap. See [IMPLEMENTATION_GUIDE.md](IMPLEMENTATION_GUIDE.md) for the canonical v1 spec.
- **All inference is on-device.** No clip ever leaves the phone unless the user explicitly exports it.
- **The in-app screens** — Record, Result, History, Event detail, Settings, Export — are backed by a local SQLite database. No web app, no separate device required.
- **ML pipeline** is built around **YAMNet transfer learning** on a fused dataset (Donate-A-Cry + Baby Chillanto + AudioSet baby tags + curated negatives) with strong noise augmentation. We target **F1 ≥ 0.90 for cry-vs-non-cry** and **F1 ≥ 0.70 for fine-grained cry reasons** on a held-out parent-recorded set. Training happens **offline on the developer's machine**; the trained TFLite models are shipped inside each app release.
- **Model improvements** are delivered through Play Store / EAS updates. There is no online learning, no telemetry, no cloud training pipeline.

---

## Architecture at a glance (v1)

```
┌─────────────────────────────────────────────────────────────────────┐
│              ANDROID PHONE (Expo / React Native — v1)               │
│                                                                     │
│   ┌─────────────────────────────────────────────────────────────┐   │
│   │                     UI LAYER (React Native)                 │   │
│   │                                                             │   │
│   │     ┌────────┐  tap   ┌────────────┐  stop   ┌─────────┐    │   │
│   │     │ Record │ ─────▶ │ Recording  │ ──────▶ │ Result  │    │   │
│   │     │ (home) │        │  + meter   │         │ screen  │    │   │
│   │     └───┬────┘        └────────────┘         └────┬────┘    │   │
│   │         ▲                                         │ Save    │   │
│   │         │ "Record another"                        ▼         │   │
│   │     ┌───┴────┐                              ┌──────────┐    │   │
│   │     │History │ ◀───────── tap row ────────  │  Event   │    │   │
│   │     └────────┘                              │  detail  │    │   │
│   │                                             └──────────┘    │   │
│   │     [Settings]  [Export]  [Labels review]                   │   │
│   └──────────┬──────────────────────────────────┬───────────────┘   │
│              │ start / stop                     │ read / write      │
│              ▼                                  ▼                   │
│   ┌──────────────────────────┐   ┌─────────────────────────────┐    │
│   │  AUDIO + INFERENCE       │   │       LOCAL STORAGE         │    │
│   │  (native, on-device)     │   │                             │    │
│   │                          │   │  SQLite (expo-sqlite)       │    │
│   │  expo-av captures        │   │   • events                  │    │
│   │   16 kHz mono PCM        │   │   • corrections             │    │
│   │       │                  │   │   • user_prefs              │    │
│   │       ▼  on Stop         │   │                             │    │
│   │  TFLite Stage 1          │   │  App-private files          │    │
│   │   (6-class sound type)   │   │   • clips/clip-{id}.opus    │    │
│   │       │                  │   │                             │    │
│   │       ▼  if "cry"        │   │                             │    │
│   │  TFLite Stage 2          │   │                             │    │
│   │   (5-class cry reason    │   │                             │    │
│   │    + "unsure")           │   │                             │    │
│   │       │                  │   │                             │    │
│   │       ▼  result + probs ─┼──▶│  (on Save)                  │    │
│   └──────────────────────────┘   └─────────────────────────────┘    │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
                                │
                                │ Only on explicit user action:
                                │   Settings → Export, Event → Share
                                ▼
                     ┌────────────────────────────┐
                     │  Android share sheet →     │
                     │  Google Drive / email /    │
                     │  ... (user picks)          │
                     └────────────────────────────┘
```

**How to read it:** everything inside the phone box is local. The mic only turns on while the user is on the Recording screen — there is no background service, no foreground notification, no automatic capture. The arrow leaving the phone fires only when the user taps an explicit "Export" or "Share clip" button.

(The v1.5 architecture — continuous background listening with a foreground service, VAD gate, ring buffer, and automatic cry detection — is documented separately in [ARCHITECTURE.md](ARCHITECTURE.md).)

---

## Constraints we are designing around

1. **Audio is sensitive data.** Recording happens in someone's home, possibly continuously. The simplest possible privacy guarantee is: *audio never leaves the device*. That is the guarantee we are making.
2. **Babies are not adults.** Pre-trained adult-voice models (wav2vec2, Whisper, etc.) do not transfer well to <1 year old vocalizations. Dataset choice matters more than model architecture.
3. **Phones are noisy environments.** White noise machines, TV, siblings, AC units. The model must be trained against these — not in a clean lab.
4. **Battery and thermals.** On-device inference must be cheap enough to run on a phone left plugged in next to a crib for 8+ hours.
5. **Single-device, single-source-of-truth.** If the phone is lost or wiped, history is gone. The app offers a manual export to Google Drive / the Android share sheet for users who want a backup, but there is no automatic cloud sync.

These constraints are referenced repeatedly across the docs — when in doubt, the design favors **privacy, robustness, and battery life** over feature breadth.

---

## What was intentionally cut from this scope (and may be a v1.5 / v2)

- **Continuous background listening / overnight journaling.** v1 is push-to-record only. Continuous capture with a foreground service, automatic cry detection, and a 24-hour timeline is the **v1.5** target. [ARCHITECTURE.md](ARCHITECTURE.md) and [features/02-mobile-app.md](features/02-mobile-app.md) describe that future design.
- **Cloud sync / web dashboard.** A second device or laptop view requires a backend. Deferred.
- **Multi-caregiver access** (partner viewing the same data). Requires accounts and sync. Deferred.
- **Server-side "confirmation" model.** A larger model running on uploaded clips would lift accuracy by ~3–5%. Deferred — it would compromise the "audio never leaves the device" guarantee.
- **iOS app.** Android-only for v1.
- **Online model improvement from user corrections.** Without a backend, corrections only fix the *user's local UI*. They do not feed a central training pipeline. Each app release ships a model trained from the developer's own curated dataset.
