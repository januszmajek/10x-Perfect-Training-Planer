---
project: "Perfect Training Planner"
version: 4
status: locked
created: 2026-05-30
updated: 2027-01-01
context_type: greenfield
product_type: web_app
target_scale:
  users: small
  qps: low
  data_volume: small
timeline_budget:
  mvp_weeks: 3
  hard_deadline: true
  after_hours_only: true
---

## Vision & Problem Statement

Recreational solo lifters (training 3–5x/week, no coach) struggle to plan the next session well: they have to remember which muscle groups they hit and how long ago, and they default to the same handful of exercises out of habit so training stagnates. The decision happens the day after a session (or while opening a notes app/spreadsheet to log) and the cost is mental overhead plus suboptimal recovery splits plus boredom plus slower progress.

An AI proposer that reads the user's last session(s) plus simple muscle-recovery rules can produce a sensible next workout faster than the user can plan it manually — and can inject variety the user wouldn't pick on their own.

## User & Persona

**Primary persona**: a recreational solo lifter.

- Trains 3–5x/week in a gym (no coach, no structured program like PPL/5/3/1).
- Logs workouts informally today (notes app, spreadsheet, memory, or not at all).
- Comfortable with web apps; will plan tomorrow's session either the night before or that morning, on a phone or laptop.
- Motivated by progress and variety; frustrated by stagnation and by spending 10+ minutes planning each session.

## Success Criteria

### Primary

The end-to-end planning loop works:

1. User logs in.
2. User chooses **AI proposer** OR **manual builder**:
   - **AI proposer**: app reads the user's recent _completed_ history (or treats "no history" as a balanced-starter cold-start) and returns a proposed workout (exercises + sets/reps) that respects muscle-recovery windows vs the last session.
   - **Manual builder**: user browses the seeded exercise catalogue with a smart filter that hides muscle groups trained in the recent session(s), and composes a workout manually.
3. The result is saved as a **planned workout** (NOT yet history). User can edit it (swap an exercise for another, add an exercise, remove an exercise, change sets/reps).
4. When the user trains, they mark the planned workout **done** — it then moves into **history** and becomes input for the next AI proposal.

### Secondary

- ≥ 3 workouts/week generated per active user (planning frequency).
- ≥ 75% of generated workouts use the AI proposer (vs manual builder).
  > Measurement note (ai-partial-reroll): a partial re-roll on a manual draft saves the workout with
  > `origin = 'ai'` and makes the user-chosen kept exercises members of the AI proposal, so their retention and
  > later completion are attributed to the AI lineage and the workout counts toward the AI share.

### Guardrails

- **Privacy**: a user's workouts and history are never visible to any other user.
- **AI responsiveness**: the application does not impose an artificial generation deadline. Provider or runtime interruptions are surfaced as a retryable failure while preserving the user's current draft.
- **Data durability**: no completed workout is lost once saved.

## User Stories

### US-01: AI-proposed workout (primary flow)

- **Given** I am logged in and have at least one completed workout in history
- **When** I click "Propose workout"
- **Then** the app returns a workout that excludes exercises whose primary muscles are still recovering, uses my completion history and explicit exercise preferences to balance familiarity with relevant variety, and I can save it as planned, re-roll, edit it, like an exercise, or mark an exercise "Don't suggest"
- **And** when fewer than five but at least three recovery-compatible exercises are available, the app explains the reduced size before any AI-provider call and generates a 3–4 exercise proposal only after I explicitly confirm; reduced proposals are never offered when five or more recovery-compatible exercises are available

### US-02: AI proposer cold-start

- **Given** I am logged in and have NO completed workouts in history
- **When** I click "Propose workout"
- **Then** the app returns a balanced full-body starter workout, and I can save, re-roll, or edit it

### US-03: Manual build with smart filter

- **Given** I am logged in and completed a workout yesterday targeting chest and triceps
- **When** I open the manual builder
- **Then** exercises targeting chest and triceps are hidden (or visually demoted) by default because they fall within the 48h recovery window, and I can compose a workout from the remaining catalogue and save it as planned

### US-04: Mark done

- **Given** I have a planned workout for today
- **When** I click "Mark done"
- **Then** the workout moves out of "planned" into history, and the next AI proposal takes this session into account

### US-05: Create and use a custom exercise (post-MVP, M-02)

- **Given** I am logged in and an exercise that I do is not in the preset catalogue
- **When** I create a custom exercise with a name, equipment, and at least one primary muscle group
- **Then** only I can see it, and I can add it to a manually planned workout
- **And** after I mark that workout done, the exercise appears in my history and its muscle groups count toward recovery

### US-06: Edit or delete a custom exercise (post-MVP, M-02)

- **Given** I have a custom exercise that is part of a completed workout
- **When** I delete the custom exercise
- **Then** I can no longer pick it for a workout, and my history still shows it

### US-07: AI proposal with custom exercises (post-MVP, M-02)

- **Given** I am logged in and have a recovery-compatible custom exercise
- **When** I click "Propose workout"
- **Then** the AI proposer can select that exercise under the same recovery and preference rules as a preset exercise

### US-08: Use the app in Polish or English (post-MVP, planned for M-03)

- **Given** I am logged in and the app is in English
- **When** I select Polish in my account settings
- **Then** all interface text, messages, muscle group names, equipment names, dates, and numbers are in Polish
- **And** the app is also in Polish when I log in on another device

### US-09: See preset exercise names in my language (post-MVP, planned for M-03)

- **Given** I am logged in and my language is Polish
- **When** I browse or search the preset catalogue, or open a workout that contains preset exercises
- **Then** the preset exercises have Polish names, and my custom exercises keep the names that I gave them

## Functional Requirements

### Authentication

- FR-001: User can register an account with email + password. Priority: must-have
  > Socrates: stands as written. Email+password is the lowest-risk default;
  > OAuth and magic-link can be added post-MVP.
- FR-002: User can log in and log out. Session persists until the user explicitly logs out (no idle-timeout auto-logout). Priority: must-have
  > Socrates: refined — a gym app re-logging the user every 2 weeks is
  > friction. Sessions persist indefinitely until manual logout.

### Exercise catalogue

- FR-003: User can browse the seeded preset exercise catalogue with search and filter (multi-select muscle groups, equipment). Priority: must-have
  > Socrates: stands as written. Multi-select on muscle groups is required
  > because most compound lifts hit 2–3 groups.

### Custom exercises (post-MVP, M-02)

- FR-019: User can create a custom exercise with a name, equipment, and primary and optional secondary muscle groups. Only its owner can see it. Priority: must-have
- FR-020: User can use their custom exercises in the manual builder and in planned workouts. Search, filters, recovery windows, and history treat them the same as preset exercises. Priority: must-have
- FR-021: User can edit and delete their own custom exercises. A deleted exercise is no longer available for new selections, but workouts that already contain it stay complete. Preset exercises stay read-only. Priority: must-have
- FR-022: The AI proposer can select the user's custom exercises under the same recovery, preference, and size rules as preset exercises. Priority: must-have

### Language versions (post-MVP, planned for M-03)

- FR-023: User can select Polish or English as the app language in account settings. The choice is saved with the account and applies on every device. Priority: must-have
- FR-024: All interface text is available in Polish and English. This includes validation and error messages, notifications, accessibility labels, muscle group names, equipment names, and the format of dates and numbers. Priority: must-have
- FR-025: When no account choice is available, the app uses the language last selected on this device, then the browser language if it is Polish or English, and English otherwise. This applies to visitors who are not logged in and to users who have not selected a language. Priority: must-have
- FR-026: Preset exercise names are available in Polish and English in the catalogue, workouts, history, and AI proposals. Search finds a preset exercise by its name in the selected language. Custom exercise names are not translated. Until this requirement is delivered, preset exercise names stay in English. Priority: must-have

### Workout planning — AI proposer

- FR-004: User can request an AI-proposed workout. The proposer reads the user's recent completed history (or a cold-start signal if none) and returns a workout that (a) respects muscle-recovery windows vs the last session and (b) prefers muscle groups NOT trained in the last session. Priority: must-have
  > Socrates: stands as written. Set/rep/volume awareness is a v1.1
  > sophistication; MVP proves the muscle-group split insight first.
- FR-017: For a history-aware AI request, the proposer uses completed in-app history as a weak familiarity signal, excludes exercises marked "Don't suggest", boosts exercises explicitly liked by the user, and may include up to two similarity-qualified exercises never completed in the app for users with 1–2 completed workouts or up to one for users with longer history. If five recovery-compatible exercises are unavailable but at least three remain, the app must obtain explicit confirmation before the provider call and may then return only the available 3–4 exercises; this reduced-size path must not be available when at least five ready exercises exist. Priority: must-have
- FR-018: The history-aware proposal flow records owner-scoped proposal exposure, re-roll, removal, swap, retention, save, and later completion events. Explicit Like and "Don't suggest" preferences remain until changed or the account is deleted; raw proposal events are retained for at most 90 days and are not used for online model training in the MVP. Priority: must-have
- FR-005: User can re-roll (re-request) the AI proposal if they don't like it. Priority: must-have
  > Socrates: stands as written. Cost-ceiling concern is real and is
  > captured under guardrails (NFR), not by limiting the UX.
  >
  > Note (ai-partial-reroll): On any non-empty draft the user marks the exercises to re-roll; 'Mark all'
  > re-rolls the whole workout (deterministically deprioritising the exercises shown). Marking some exercises
  > replaces only those: kept exercises and their sets/reps are preserved, exercises already replaced in the same
  > draft are not offered again, and the merged workout must satisfy FR-004 and FR-017 (a reduced 3–4 merged
  > workout is offered only when fewer than five ready exercises exist account-wide). On an empty draft the user
  > generates a new proposal.

### Workout planning — manual builder

- FR-006: User can manually compose a workout by picking exercises from the catalogue. Priority: must-have
  > Socrates: stands as written. Manual builder is the fallback when the
  > user disagrees with AI; cutting it removes user agency.
- FR-007: Manual builder smart filter hides (or visually demotes) exercises whose muscle groups are still within a per-muscle-group recovery window (default 48h; 72h for legs/back) based on the user's recent _completed_ history — not based on a single "last session". Priority: must-have
  > Socrates: refined — "most recent session" is too narrow; a fixed recovery
  > window per muscle group is the right primitive.

### Workout lifecycle

- FR-008: User can save any workout (AI-proposed or manual) as a planned workout. Priority: must-have
  > Socrates: stands as written. The planned/done split is what enables the
  > AI proposer to read REAL completed history (not aspirational). FR-014
  > covers reuse across sessions.
- FR-009: User can edit a planned workout: swap one exercise for another, add an exercise, remove an exercise, change sets/reps. Muscle-group tags are NOT editable (they are canonical properties of each exercise). Priority: must-have
  > Socrates: refined — editing muscle-group tags would desync from the
  > catalogue and corrupt AI proposer history reading. Dropped.
- FR-010: User can mark a planned workout as done, moving it into history. Priority: must-have
  > Socrates: stands as written. The "history is fiction" risk is real but
  > sets/reps/weights tracking is a v1.1 concern; MVP records WHAT was done,
  > v1.1 records HOW WELL.
- FR-011: User can delete a planned workout. Priority: must-have
  > Socrates: stands as written. Soft-delete is a UX refinement, not a
  > capability gap.

### History

- FR-012: User can view their workout history with filtering: by date range and by muscle group. List + per-entry detail. Priority: must-have
  > Socrates: refined — a flat list won't scale; date + muscle-group filters
  > are MVP, not nice-to-have.
- FR-013: User can delete a history entry. Priority: nice-to-have
  > Socrates: kept as nice-to-have. Risk noted — deleting history corrupts
  > AI reasoning. May be dropped if it doesn't fit; revisit during build.
- FR-014: User can "do again" a workout from history — clones a history entry into a new planned workout the user can edit before marking done. Priority: nice-to-have
  > Socrates: kept as nice-to-have. Risk noted — if heavily used, it competes
  > with the AI proposer and threatens the 75%-via-AI metric. Monitor
  > usage post-launch; may be dropped if it doesn't fit MVP timeline.

### BYOK (Bring Your Own Key)

- FR-015: User can add, view (masked), update, and remove their AI provider API key in account settings. Priority: must-have
- FR-016: When a user with no valid API key invokes the AI proposer, the app surfaces a clear "configure API key" prompt and falls back to the manual builder. Priority: must-have

## Non-Functional Requirements

- **Privacy**: a user's workouts, history, custom exercises, exercise preferences, proposal events, and API key are never visible to any other user. The API key is stored encrypted at rest. Explicit exercise preferences are removed with the account; raw proposal events are automatically deleted after at most 90 days.
- **AI responsiveness**: the application does not impose an artificial generation deadline. It records only sanitized elapsed duration for diagnostics; provider or runtime interruptions remain retryable and preserve the user's current draft.
- **Data durability**: once a workout is saved as planned or marked done, it is never silently lost.
- **Browser support**: works on the last 2 versions of Chrome, Firefox, Safari, and Edge.
- **Responsive layout**: usable on mobile viewports (≥ 360px wide), since users plan from a phone. Device installability (home screen) is optional, not required.
- **AI cost**: NOT a guardrail of this app (BYOK shifts cost to the user). The app does not enforce a per-user cost ceiling.

## Business Logic

Given the user's recent completed-workout history, the app selects a set of exercises (via AI proposer or via the manual builder's smart filter) whose target muscle groups respect per-muscle-group recovery windows — default 48h, 72h for legs and back — and prefer groups NOT recently trained, producing a balanced next workout. History-aware AI selection treats completion as weak familiarity rather than proof of preference, applies explicit Like and "Don't suggest" choices deterministically, and admits never-completed exercises only when structured similarity clears the configured confidence threshold.

History-aware AI proposals normally contain 5–7 exercises. A reduced 3–4 exercise proposal is available only when fewer than five recovery-compatible exercises exist, never as a normal user-selected size. The server reports that condition before contacting the AI provider, and generation proceeds only after explicit confirmation. Fewer than three ready exercises produces no AI proposal and leaves manual planning available.

**Inputs the rule consumes (user-facing)**:

- The user's recent completed workouts (which exercises, when, which muscle groups they target).
- The preset exercise catalogue (with canonical muscle-group tags per exercise) and, from M-02, the user's own custom exercises (with muscle-group tags set by the user).
- The recovery-window policy (per-muscle-group hours; a default constant in MVP, may become user-tunable later).

**Output**: a candidate set of exercises (and sets/reps in the AI flow) the user can accept, edit, or reject before saving as a planned workout.

**Where the user encounters it**:

- AI proposer flow (FR-004) — applied automatically by the AI given the user's history.
- Manual builder flow (FR-007) — applied as a filter on the catalogue view so the user sees only "fresh" muscle-group exercises by default.

**BYOK (Bring Your Own Key) for AI**: the app does not host or pay for AI inference. The user provides their own API key from a supported inference provider and stores it in their account settings. The app uses that key for FR-004 / FR-005 calls.

## Access Control

- **Auth model**: email + password login. Persistent accounts so workout history and custom exercises persist across devices.
- **Role model**: flat — one user role. Every user sees only their own workouts, custom exercises, and favorites.
- **Preset exercise catalogue**: ships seeded with the app. Users can browse and favorite presets but cannot edit them. Users add/edit/delete only their _own_ custom exercises. (No admin role in MVP — the seed catalogue is curated outside the app, e.g., a data migration.)

## Non-Goals

- **No native mobile apps** (iOS / Android) — web-only MVP. The web app is responsive so users can plan from a phone browser.
- **No integrations with fitness trackers, smartwatches, smartphone health apps** (Garmin, Strava, Fitatu, Apple Health, Google Fit, etc.). Workouts are entered/edited in-app, not imported.
- **No history import from external formats** (PDF, PNG, JPG, DOC, CSV-in). History is built by using the app from day one.
- **No sharing of workouts between users**. No social/community features in MVP.
- **No analytics dashboards** (volume curves, PR tracking, progress trends). History is a list, not a chart.
- **No in-gym real-time exercise substitution** when equipment is busy. This is a _planning_ tool, not an in-session companion.
- **No hosted/paid AI** — BYOK only. The app does not pay for or proxy any AI inference.
- **No custom exercises in the MVP (M-01)** — the MVP used the seeded preset catalogue only. Milestone M-02 adds them through FR-019 to FR-022.
- **No sharing of custom exercises between users** — each custom exercise stays private to its owner.
- **No languages other than Polish and English** — M-03 adds only these two.
- **No automatic translation of custom exercise names** — a custom exercise keeps the name that its owner gave it.
- **No favorites in MVP** — deferred to v1.1.
- **No online-learning recommender or contextual bandit in MVP** — proposal events support evaluation and later learning, while current ranking remains deterministic and explainable.
- **No CSV export in MVP** — deferred to v1.1.

## Open Questions

### Post-MVP Product Decisions

These decisions are explicitly non-blocking for the completed MVP and belong to future milestone selection.

1. **FR-013 (delete history entry) — include in a post-MVP milestone?** — Deleting history can weaken future AI
   reasoning. Owner: user. The completed MVP works without it.
2. **FR-014 (do again from history) — include in a post-MVP milestone?** — Heavy use could compete with the AI
   proposer and its ≥ 75%-via-AI secondary metric. Owner: user. The completed MVP works without it.
3. **Recovery window defaults — should they become user-tunable?** — Defaults remain 48h generally and 72h for legs
   and back. Owner: user. Fixed defaults are sufficient for the completed MVP.
