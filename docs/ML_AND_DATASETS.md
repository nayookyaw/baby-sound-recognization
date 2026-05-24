# ML and Datasets — The Accuracy Plan

This is the most consequential document in the project. If the model is mediocre, the rest of the system is just a journal of bad guesses.

**The training pipeline runs on the developer's machine, not on the user's phone.** The output of training is two TFLite files (Stage 1 + Stage 2). These files are bundled into the app's APK/AAB. When the developer trains a better model, they ship a new app version through the Play Store. There is no online learning, no server-side retraining, no telemetry that influences training.

This file covers: which datasets we use, why, how we combine them, what model architecture we pick, how we train, how we evaluate, and how we ship model updates.

---

## 1. Datasets

We need three categories of training data:

1. **Positive — baby cries**, ideally labeled by reason.
2. **Positive — non-cry baby vocalizations** (coos, laughs, babbles).
3. **Negative — non-baby sounds**, especially household noise that could be confused with crying (TV cries, dog whines, white noise, sibling voices).

No single public dataset covers all three. The accuracy of v1 lives or dies on how well we fuse multiple sources.

### Primary datasets (proposed)

#### A. Donate-A-Cry Corpus
- **What:** ~450 short cry clips contributed via a public Android app, labeled with one of 5 reasons (hungry, needs burping, belly pain, discomfort, tired).
- **License:** Apache 2.0 — usable in commercial products.
- **Why we use it:** Direct supervision on the cry-reason task. The labels come from parents in real homes, which is exactly our deployment environment.
- **Caveats:** Small (~450 clips, very imbalanced — hungry dominates). Labels are parent self-report, which is noisy. Recording quality varies.
- **Repo:** github.com/gveres/donateacry-corpus
- **Role in our pipeline:** Primary supervision for **Stage 2 cry-reason classifier**.

#### B. Baby Chillanto Database
- **What:** Recordings of cries from full-term and preterm babies, labeled across several categories: normal, hunger, pain, asphyxia, deafness.
- **License:** Restricted — requires a formal request to INAOE (Instituto Nacional de Astrofísica, Óptica y Electrónica, Mexico).
- **Why we use it:** Higher-quality recordings than Donate-A-Cry, with several categories overlapping ours (hunger, pain, normal=fuss/baseline). Heavily cited in cry-analysis research, which means we can benchmark against published results.
- **Caveats:** Access is gated, and clinical categories (asphyxia, deafness) are out of scope for us — we use only the relevant subset (normal, hunger, pain).
- **Role:** Augments Donate-A-Cry for hunger / pain classes, improves cry-vs-non-cry discrimination.

#### C. AudioSet (Google) — selected classes
- **What:** ~2 million 10-second YouTube clips, weakly labeled with 632 audio event categories. Relevant classes: `Baby cry / infant cry`, `Babbling`, `Baby laughter`, `Child speech`, `Sneeze`, `Cough`, `Hiccup`.
- **License:** CSV labels are CC-BY-SA. Audio itself must be downloaded from YouTube (subject to YouTube ToS).
- **Why we use it:** Massive scale, diverse acoustic environments. Even weakly labeled, it dramatically improves robustness.
- **Caveats:** Labels are *weak* (only "this class is somewhere in this clip") and *noisy*. Some YouTube videos become unavailable over time.
- **Role:** Pretraining / large-scale negatives + positives for **Stage 1 sound-type classifier**. Also the dataset YAMNet itself was trained on, which is convenient — we are fine-tuning on a familiar distribution.

#### D. ESC-50
- **What:** 2000 clips, 50 environmental sound classes, including `Crying baby`, `Dog`, `Vacuum cleaner`, `Clock alarm`, etc.
- **License:** CC-BY-NC. **Important:** non-commercial. For a commercial product, we use it only for *internal evaluation*, not in the training set we ship a model derived from.
- **Role:** Clean held-out test set for cry-vs-non-cry. Never in training data we ship.

#### E. UrbanSound8K
- **What:** 8732 4-second clips across 10 urban sound classes (siren, drilling, etc.). No baby class.
- **License:** CC-BY-NC. Same non-commercial caveat — use as evaluation only.
- **Role:** Negative evaluation set (we must not classify a siren or a drill as a baby cry).

#### F. Curated home-noise negatives (we collect this)
- **What:** ~10 hours of nursery / household audio recorded by the team and friendly users: white noise machines, TVs (including TVs playing kid shows with crying characters), dogs, vacuums, dishwashers, sibling chatter, AC units, adult voices.
- **Why:** Public datasets do not cover these acoustically-confusable, in-the-home negatives well. The single biggest cause of false-positive cry alerts in baby-monitor reviews is *non-baby* sounds.
- **License:** We own it.
- **Role:** Hard-negative mining set. Mixed into the training set with a heavy negative weight.

### How we fuse them

For **Stage 1 (sound type)**:
- Pretrain (or just embed-and-classify) on AudioSet — relevant classes upsampled.
- Add Donate-A-Cry positives.
- Add curated home-noise negatives heavily (weighted higher than AudioSet negatives — they are the hardest examples).
- Hold out ESC-50 and UrbanSound8K as clean evaluation.

For **Stage 2 (cry reason)**:
- Train on Donate-A-Cry + relevant Baby Chillanto subsets.
- Apply heavy augmentation (see §3) — the dataset is small.
- Hold out 15% of Donate-A-Cry stratified by class, plus a parent-recorded test set we collect ourselves (~50 cries with parent-confirmed labels).

### A note on dataset ethics

- We **never** ingest user-recorded clips from the app. The app has no upload path; there is no way for user data to enter the training set automatically.
- If a user explicitly contacts the developer and wants to share a clip + correction for inclusion in future training, that's a manual, opt-in act. The developer should treat each such contribution as a separate consent and document it.
- Donate-A-Cry contributors gave permission for research/commercial use under Apache 2.0. We respect that.

---

## 2. Model architecture

### Stage 1 — Sound type classifier (cry / fuss / coo / laugh / cough / other)

**Architecture: YAMNet + small classification head.**

- Frozen YAMNet backbone (MobileNet-V1 over log-mel spectrogram, outputs 1024-dim embedding per 0.96-second frame).
- Trainable head: Linear(1024 → 256) → ReLU → Dropout(0.3) → Linear(256 → 6) → Softmax.
- Input: 16 kHz mono audio, ≥ 0.96 s.
- Loss: weighted cross-entropy (weights inversely proportional to class frequency, capped to avoid pathological cases on `other`).

Why YAMNet + a head, not full fine-tuning:
- The head trains in minutes on a single GPU.
- YAMNet embeddings already encode cry-relevant features (AudioSet has the baby cry class).
- Full fine-tuning on a small dataset over MobileNet often *hurts* generalization.

### Stage 2 — Cry reason classifier

**Architecture: YAMNet embedding aggregator + classifier.**

- Same YAMNet backbone.
- A clip of N seconds produces N / 0.48 overlapping 0.96-s frames (with 50% hop).
- Aggregate by mean + max pooling across frames → 2048-dim clip representation.
- Head: Linear(2048 → 512) → ReLU → Dropout(0.4) → Linear(512 → 5) → Softmax.
- Loss: weighted cross-entropy. Plus an auxiliary contrastive loss on Donate-A-Cry embeddings to encourage same-class clips to cluster (helps with the small-data problem).

### Why one architecture instead of a bigger server-side companion

In a backend-equipped version of this product, we'd run a larger PANNs CNN14 server-side for a "confirmation" pass, lifting accuracy by ~3–5%. **We are not doing that.** The privacy guarantee — audio never leaves the device — is worth more to this product than that accuracy delta. We accept the slightly lower ceiling.

If we revisit this in v2 and want server-side confirmation, we will add it as an opt-in feature with a separate, very visible consent flow. Until then, the architecture is single-tier and on-device.

---

## 3. Audio preprocessing and augmentation

### Preprocessing (matches YAMNet)

- Resample to 16 kHz mono.
- Compute log-mel spectrogram: STFT with 25 ms window, 10 ms hop, 64 mel bins, log of magnitude squared. (YAMNet does this internally; we feed it raw waveform.)

### Training-time augmentation

Heavy augmentation matters far more than model architecture for a dataset this size.

- **SpecAugment**: random time and frequency masking on the log-mel spectrogram. Two time masks (up to 20% of frames), two frequency masks (up to 20% of bins).
- **Additive noise mixing**: with probability 0.7, mix the clip with a random sample from the curated home-noise set at SNR uniform in [5, 20] dB. This is the single most important augmentation — it dramatically reduces false positives on noisy backgrounds in production.
- **Pitch shift**: ±2 semitones with probability 0.3.
- **Time stretch**: 0.9× to 1.1× with probability 0.3.
- **Random crop**: take a random 5-second window from longer clips. Helps the model not memorize the first second.
- **Volume jitter**: ±6 dB.

### Inference-time preprocessing (on phone)

- Audio is already 16 kHz mono (the foreground service captures at this rate), so resampling is a no-op.
- For Stage 1: feed the 0.96-s (or longer) clip directly into the bundled TFLite.
- For Stage 2: pad/truncate to 10 s, feed into the YAMNet embedding extractor + aggregation head.

No augmentation at inference time.

---

## 4. Training procedure (developer side)

### Pipeline

1. **Data prep**:
   - Download AudioSet relevant classes (~30–50 GB after filtering).
   - Apply for and ingest Baby Chillanto (after access granted).
   - Clone Donate-A-Cry.
   - Record and tag the curated home-noise set.
   - Build a unified manifest: `{path, label, source, duration, license_class}`.
2. **Train/val/test split**: stratified by class. Hold out 15% for val, 15% for test. **The test set is locked** — only touched for final reporting and on cadence-based regression runs.
3. **Embedding extraction**: precompute YAMNet embeddings for every clip (cached as `.npy`). This is a one-time cost and makes training the heads take minutes.
4. **Train Stage 1 head**:
   - Optimizer: AdamW, lr 3e-4, weight decay 1e-4.
   - Batch size 256.
   - Up to 50 epochs with early stopping on val macro-F1.
5. **Train Stage 2 head**:
   - Same hyperparameters.
   - Heavier dropout (0.4).
   - Class-balanced sampling.
6. **Export to TFLite**:
   - Float16 quantization for the head (the YAMNet backbone has a standard TFLite export).
   - Verify TFLite output matches TF output within 1e-4 on a sanity batch.
   - Final TFLite bundle (YAMNet + head) should be ≤ 10 MB per stage.
7. **Bundle into app**:
   - Copy `cry_detector.tflite` and `cry_reason.tflite` into `mobile/app/assets/models/`.
   - Update `models.json` with version strings, expected input shapes, class label maps.
   - Run the mobile app's automated inference parity test (a fixed batch of test clips → expected outputs) before tagging the release.

### Hardware budget

- A single A100 (or two RTX 3090s) is enough. Training embeddings once: a few hours. Head training: minutes. Total wall-clock for a fresh model from scratch: a long afternoon.
- Reproducibility: pin seeds, pin library versions, lock the dataset manifest's git SHA.

---

## 5. Evaluation

### Metrics

- **Primary headline metric:** macro-F1 on the held-out test set.
- **Per-class precision and recall** (`cry` precision must be high because false-positive cry alerts erode trust).
- **Confusion matrix** (especially for Stage 2 — knowing that `hungry` is confused with `needs-burping` more than with `pain` is useful product feedback).
- **Calibration plot** — does a "70% confidence" actually correspond to 70% accuracy? We use temperature scaling to recalibrate if not.

### Test sets

1. **Held-out 15%** of the fused training set. The "internal" test.
2. **ESC-50 baby cry vs. all other classes.** A clean, public benchmark for cry-vs-non-cry.
3. **Parent-recorded golden set.** ~50 clips collected from team members and friendly users, ground-truth-labeled. This is our **deployment-like** evaluation.
4. **Adversarial negative set.** White-noise machines, TV cries, dog whines, sibling cries. The hardest false-positive cases.

### Acceptance criteria for shipping a model

- Stage 1 macro-F1 ≥ 0.85 on internal test, ≥ 0.85 on golden set.
- Stage 2 macro-F1 ≥ 0.65 on internal test, ≥ 0.60 on golden set.
- **Cry vs. non-cry F1 ≥ 0.90** on golden set (the headline number).
- False-positive rate (non-cry classified as cry) ≤ 5% on the adversarial negative set.
- On-device latency ≤ 200 ms per window on a Pixel 4a (low-end target).

If we don't hit these, we don't ship the new model — the app stays on the prior version.

---

## 6. Shipping model updates

Because there is no backend, every model change reaches users via the Play Store. The release cadence and rules:

- **Model file is part of the native app bundle.** Updating it requires a new AAB upload.
- Each release has a `model_version` string. Every event row records the model version that produced its label. This way, when looking at older events, we know which model classified them.
- **EAS Update (JS-only) does *not* deliver a new model** — only JS / config changes. We could ship JS that fetches a TFLite from a CDN, but that's a slippery slope toward "I added a CDN, then a backend." We deliberately don't.
- **Beta cohort first**: Play Store's closed beta track gets the new model 1–2 weeks before production rollout. The developer reviews community feedback before promoting to production.

### Drift, without telemetry

We have no automatic way to detect that the deployed model has drifted on real users. Mitigations:

- The **adversarial negative set is updated periodically** by the developer as new common home noises emerge (e.g. a new viral toy with an unusual sound). When the test set grows, we re-evaluate the deployed model against it; if it regresses, we retrain.
- **Users can email the developer with corrected clips**. This is fully manual and opt-in. The developer reviews each contribution, decides whether it's representative, and adds it to the training set for the next release.
- **In-app diagnostics export** (see [features/02-mobile-app.md](features/02-mobile-app.md)) lets the user share a JSON of local counters when they file a bug report. The JSON contains no audio.

---

## 7. Risks, open questions, mitigation

| Risk | Mitigation |
|---|---|
| Donate-A-Cry labels are noisy and parent-self-reported | Treat them as weak labels; use heavy regularization |
| Baby Chillanto access denied | Stage 2 trains on Donate-A-Cry only; ships at lower accuracy; we document this honestly in the app description |
| Cry-reason classification is fundamentally an open research problem | Show confidence, default `unsure` liberally, never imply diagnostic certainty |
| Real-world false positives (TV, dog) | Heavily weighted hard-negative training, dedicated adversarial test set, gated ship criteria |
| Distribution shift over time (new noise machines, new toy sounds) | Periodically refresh the adversarial test set; release cadence aimed at every 2–3 months |
| Model bias across demographics (cry acoustics may vary with population) | Acknowledge in release notes; recruit diverse beta testers; rebalance training set when disparities surface |
| TFLite output diverges from TF output | Verify on a sanity batch as part of release CI; never ship a TFLite without passing this check |
| No way to monitor model performance in the wild (no telemetry) | This is a deliberate trade-off. Mitigated by an active beta program, by user-initiated diagnostics exports, and by a clear in-app "Was this wrong?" UI that surfaces problems to the user (and indirectly to us via support emails) |

---

## 8. Concrete next steps (for an engineer picking this up)

1. Apply for Baby Chillanto access via INAOE. This has the longest lead time — do it day 1.
2. Set up an audio data pipeline directory: `ml/data/raw/`, `ml/data/processed/`, `ml/data/manifest.parquet`.
3. Download AudioSet labels CSV and filter to our classes. Set up the YouTube download pipeline (yt-dlp + retries).
4. Clone Donate-A-Cry, normalize to 16 kHz mono WAV.
5. Build the home-noise capture protocol and start collecting (TV with cartoons, white noise machine, dishwasher, dog, vacuum, sibling chatter — record each at multiple volumes and distances on a phone, *not* on a studio mic).
6. Precompute YAMNet embeddings for everything. Cache.
7. Train Stage 1 head. Evaluate on all four test sets. Write `ml/eval/REPORT_v0.md`.
8. Train Stage 2 head. Evaluate.
9. Export both to TFLite. Verify parity.
10. Drop the TFLite files into `mobile/app/assets/models/`. Run the mobile app's inference parity test.
11. Wire to the mobile app, run a real overnight test in a real home. The point at which the engineer first hears the app say "cry detected at 3am — hungry, 71% confidence" matching what the parent actually saw is when this project becomes real.
