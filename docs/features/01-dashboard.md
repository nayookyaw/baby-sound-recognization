# Feature: In-App Screens

> **v1 vs v1.5 note:** v1 is push-to-record. The screens described here are the v1 set: a Record button, an immediate Result screen, a list of saved recordings, plus Settings and Export. The "Today" / "History" timeline and 24-hour heatmap dashboard described in earlier drafts of this doc belong to the **v1.5** continuous-listening release.

The app's screens are all *inside* the Android app — no separate web dashboard and no second-device view. All data is read from the on-device SQLite store.

This file is the spec for those screens: what they show, where the data comes from, and the UX rules.

## Audience

- The parent (most common): baby is vocalizing or just was, parent opens the app and taps record.
- A second caregiver (partner, grandparent, daycare staff) who wants to know what a specific cry sounded like or browse past recordings.

## Screen list (v1)

```
[First-run setup]
        │
        ▼
[Record] (home)  ─┬─→ [Result]                (immediately after Stop)
                  ├─→ [History]
                  ├─→ [Event detail]          (from any history row, or from Result via "View later")
                  ├─→ [Labels review]         (optional in v1)
                  ├─→ [Settings]
                  └─→ [Export]
```

The Record screen is the app's home. The other screens are reachable via a bottom tab bar or hamburger.

## Screen 1 — Record (home)

The default screen after first-run setup. The single most important screen.

- A large circular **Record** button in the center.
- Tap once to start; tap again to stop.
- While recording:
  - Button turns red.
  - A live audio-level meter shows below it (purely visual, computed on-device — audio never leaves the phone).
  - A timer counts up ("00:07").
  - A small "Cancel" button discards the in-progress recording without analysis.
- Maximum length: **30 seconds** (default; configurable 15 / 30 / 60 s in Settings). At 25 s, the timer turns amber as a soft warning; at the limit it auto-stops.
- Auto-stop on silence (default on, configurable): if RMS stays below threshold for 2 s after at least 3 s of audio has been captured, the app stops automatically.
- A small status line above the button: "Last recording: 3:42 pm — cry, hungry (62%)" (tappable, opens Event detail).
- "View history" link in the corner.

This screen should be **calm and obvious** — sleep-deprived parents need a single visible action.

## Screen 2 — Result (immediately after Stop)

Pushed onto the navigation stack the moment recording stops and analysis finishes.

- **Top spinner** while analysis runs (target ≤ 2 s on a Pixel 6 for a 10 s clip). Show inference progress only if it takes longer than 1 s.
- **Headline label**: e.g. "Cry — hungry, 62%". For non-cry results, just the top class ("Coo / babble, 71%").
- **Audio player**: play / pause / scrub of the clip that was just recorded.
- **Full probability distribution** as a bar chart.
  - Stage 1 distribution always shown.
  - Stage 2 distribution shown *only* when the top Stage 1 class is `cry`.
- **Model version** that produced the labels (small footer text).
- **Was this wrong?** button → label correction modal (same as Event detail).
- **Save** and **Discard** buttons:
  - **Save**: writes the event row to SQLite, keeps the Opus clip, goes back to the Record screen with a "Saved" toast.
  - **Discard**: deletes the temp clip and event, goes back to the Record screen.
- **Record another** shortcut for back-to-back captures.

## Screen 3 — History

A reverse-chronological list of saved recordings.

- Each row: time/date, duration, label, confidence badge, small play button.
- Tap a row → opens Event detail.
- Filter chips at the top: All / Cry / Fuss / Coo-babble / Laugh / Cough-sneeze / Other.
- Date range picker (Today / Last 7 days / Last 30 days / All).
- Empty state on first install: "Your saved recordings will appear here. Tap the record button on the home screen to capture one."
- "Load older" at the bottom for paging.

History is read directly from the `events` table. No daily/weekly aggregates in v1 — those land in v1.5 when continuous capture creates enough volume to be worth aggregating.

## Screen 4 — Event detail

Reached by tapping any event in History, or from the Result screen via "View later."

- **Header**: timestamp, duration, headline label (e.g. "Cry — hungry, 62%").
- **Audio player**: native audio playback of the local Opus clip. Standard play / pause / scrub. Waveform is drawn on-the-fly from a downsampled energy envelope (computed when the clip is finalized, stored next to the clip as a tiny `.envelope` file).
- **Model output**: full Stage 1 distribution + Stage 2 distribution (when applicable) as bar charts.
- **Source**: shows the model version that produced the label.
- **Was this wrong?** button → opens the label correction modal. The parent picks the correct category, optionally adds a note. The correction is written to the `corrections` table and the displayed label updates immediately.
- **Delete this recording** button → removes the local Opus file *and* the event row.

## Screen 5 — Labels review queue (optional in v1)

A list of events the model marked **`unsure`** or **low confidence (< 0.55)**. Parents who want to clean up their history can sit down and label a batch in one go.

- Each row: inline clip player + 6 buttons (cry-hungry, cry-tired, cry-discomfort, cry-pain, cry-burping, not-a-cry).
- Number key shortcuts when the keyboard is showing (1–6).
- "Skip" if even the parent can't tell.

This screen can be deferred to v1.1 — it's a nice-to-have, not a critical path for v1.

Note: Corrections only update the **local** UI label. They do **not** get uploaded for model retraining (there is no backend). The model improves when the developer ships a new app version trained on their own curated dataset.

If the user wants to contribute their corrected clips to model improvement, they can use the **Export** screen to manually share a clip with the developer's contact email — but this is an explicit, deliberate act, not an automatic upload.

## Screen 6 — Settings

### App preferences

- **Maximum recording length**: 15 s / 30 s / 60 s (default 30 s).
- **Auto-stop on silence**: on / off (default on). When on, recording stops after 2 s of silence following ≥ 3 s of audio.
- **Confidence threshold** for showing a cry-reason label (default 0.55). Below this, the reason is shown as `unsure`.
- **Retention period** for saved clips: 7 d / 30 d / 90 d / "keep until I delete" (default 30 d).

### Baby

- Baby's date of birth (used to weight model priors — a 1-month-old cries differently than an 11-month-old).
- Optional name and photo (UI only, never read by the model).

### Privacy & data

- **Export everything**: JSON of events + ZIP of clips → Android share sheet.
- **Delete all clips**: wipes every local Opus file. Keeps event metadata.
- **Reset app**: drops the SQLite database and the clips directory. Returns to first-run setup.

### Diagnostics (developer-facing, hidden behind long-press on version string)

- Inference latency histogram (Stage 1 + Stage 2 separately).
- Total recordings, total clips on disk, total storage used.
- "Share diagnostics" button — exports the above as JSON via the share sheet. No audio, no event content, no labels of specific clips.

## Screen 7 — Export

A dedicated screen for getting data off the phone, *only when the user wants it*.

- **Export today's recordings** (JSON).
- **Export all recordings + clips** (ZIP).
- **Export a single clip** (also reachable from the Event detail screen).
- Each export uses the Android share sheet — the user picks the destination (Google Drive, email, Bluetooth, etc.). The app never picks for them.

## Data sources for each screen

| Screen | Source |
|---|---|
| Record | nothing — purely a capture UI; reads `user_prefs` for recording length + auto-stop settings |
| Result | the just-captured clip + model output (transient until Save) |
| History | `events` table, filtered/sorted |
| Event detail | `events` row + clip file from app-private FS + `corrections` for this event |
| Labels review | `events WHERE confidence < threshold OR label = 'unsure'` |
| Settings | `user_prefs` |
| Export | full read of `events` + clips directory |

All queries are local. None of them ever touch the network.

## When does retention cleanup run?

- **On app launch**: a cheap check reads the retention setting and deletes any clip whose owning event is older than the configured period. Event rows are kept; only the audio is removed.
- **At most once per day** on subsequent foregrounds (tracked via a `last_retention_run` value in `user_prefs`).
- **On demand**: pulling-to-refresh on the History screen triggers a recompute.

## Visual / UX guidelines

- **Calm, monochrome by default.** This is a tool used by sleep-deprived people; aggressive color and density are stressful. Reds only for the active recording state and explicit "cry" markers in History.
- **Big legible button** on the Record screen — visible and tappable at arm's length on a kitchen counter, one-handed.
- **Honest confidence display.** Show the percentage. If we are 52% sure it was hunger, say so.
- **No streaks / gamification.** Babies cry. The app records; it doesn't judge.
- **Dark mode** available; auto-follow system theme.
- **Empty state** on first install explains where recordings will appear once captured.

## Out of scope for v1

- **Continuous background listening / automatic cry detection / 24-hour timeline / weekly heatmap** — v1.5.
- **Multi-baby support** (a household with twins) — designed for one baby per device.
- **Real-time cry feed / live waveform during background listening** — v1.5.
- **Sharing a link with the pediatrician** — use the Export feature instead — generates a file the parent can email or hand over.
- **Cross-device viewing** — by design.

## What changes in v1.5 (preview)

When continuous listening lands, this doc gains:

- A **Listening** home screen (status indicator, audio level meter, pause toggle) in front of the Record button (record stays as a quick manual option).
- A **Today** screen with hero stats, 24-hour timeline, and recent-events list.
- A **History** evolution into a 7-day heatmap + weekly summary card + patterns card.
- A `daily_stats` table powering the aggregates.

The v1 schema (`events`, `corrections`, `user_prefs`) is already shaped so v1.5 just adds tables — no destructive migration.
