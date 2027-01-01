---
project: Perfect Training Planner
version: 7
status: active
created: 2026-06-13
updated: 2027-01-01
prd_version: 3
main_goal: quality
top_blocker: none
milestone_id: custom-exercises
milestone_seq: 2
milestone_status: open
---

# Roadmap: Perfect Training Planner

> Derived from `context/foundation/prd.md` (v3) and the codebase baseline.
> Edit in place; archive only when fully superseded.
> Slices below are listed in dependency order. The "At a glance" table is the index.
> Slice IDs continue from M-01, because other documents still refer to S-01 through S-08.

## Milestone

**M-02: Custom exercises** — Status: open

- **Intent:** A user can add the exercises that the preset catalogue does not have, and plan with them the same way as
  with preset exercises. Manual planning comes first, and AI proposals follow.
- **Source materials:** `context/foundation/prd.md` (v3).
- **Done when:** every S-09 through S-11 item below is `done`.
- **Scope anchors:** US-05 through US-07 and FR-019 through FR-022. M-01 delivered US-01 through US-04 and its share of
  FR-001 through FR-018; FR-013 and FR-014 stay parked.

## Vision recap

Recreational solo lifters need a faster way to decide their next workout without remembering recent muscle-group load.
The preset catalogue limits that promise: when a user does an exercise that is not in it, the app cannot plan it, record
it, or count its recovery. Custom exercises close that gap.

## North star

Here, **north star** means the smallest end-to-end slice whose delivery proves the central promise of this milestone.

**S-09: User can create a private custom exercise and use it in manual workouts, recovery, and history** — this slice
proves that a custom exercise works through the full planning loop and stays private to its owner.

## At a glance

| ID   | Change ID                          | Outcome (user can ...)                                                                | Prerequisites | PRD refs                                        | Status |
| ---- | ---------------------------------- | ------------------------------------------------------------------------------------- | ------------- | ----------------------------------------------- | ------ |
| S-09 | custom-exercise-create-and-use     | create a private custom exercise and use it in manual workouts, recovery, and history | —             | US-05, FR-019, FR-020, Privacy, Data durability | done   |
| S-10 | custom-exercise-edit-and-delete    | edit and delete a custom exercise without losing workouts that contain it             | S-09          | US-06, FR-021, Privacy, Data durability         | done   |
| S-11 | ai-proposals-with-custom-exercises | get AI proposals that can include their custom exercises                              | S-09, S-10    | US-07, FR-022, Privacy                          | done   |

## Baseline

What's already in place in the codebase as of `2026-12-29` (checked in the repository). The slices below do not
re-scaffold these capabilities.

- **Frontend:** present — the workout builder, planned-workout editor, history, dashboard, and account screens.
- **Backend / API:** present — handlers for authentication, the AI key, manual and planned workouts, history, and AI
  proposals.
- **Data:** present — the preset catalogue and the private workout lifecycle. Exercises have no owner, and every
  signed-in user can read all of them.
- **Auth:** present — Supabase email/password auth, persistent sessions, and protected routes.
- **Deploy / infra:** present — Cloudflare Worker configuration, CI verification, and a manual deployment path.
- **Observability:** present — platform observability and sanitized application diagnostics.

## Foundations

None. Every layer is present, and S-09 introduces exercise ownership together with its first user-visible use.

## Slices

### S-09: Create and use a custom exercise

- **Outcome:** User can create a private custom exercise and use it in manual workouts, recovery, and history.
- **Change ID:** custom-exercise-create-and-use
- **PRD refs:** US-05, FR-019, FR-020, Privacy, Data durability
- **Prerequisites:** —
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Exercises are readable by every signed-in user today. This slice must make custom exercises private on each
  read and each save path. AI proposals share the same catalogue, so this slice must also keep custom exercises out of
  new AI selections until S-11.
- **Status:** done

### S-10: Edit and delete a custom exercise

- **Outcome:** User can edit and delete a custom exercise without losing workouts that contain it.
- **Change ID:** custom-exercise-edit-and-delete
- **PRD refs:** US-06, FR-021, Privacy, Data durability
- **Prerequisites:** S-09
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:** — (decided: completed workouts show the new values after an edit)
- **Risk:** This slice follows S-09 because deletion must be safe for real planned and completed workouts that contain
  the exercise.
- **Status:** done

### S-11: AI proposals with custom exercises

- **Outcome:** User can get AI proposals that can include their custom exercises.
- **Change ID:** ai-proposals-with-custom-exercises
- **PRD refs:** US-07, FR-022, Privacy
- **Prerequisites:** S-09, S-10
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:** — (decided: custom exercises are candidates from the first workout, and the user picks push, pull, or
  neither in the form)
- **Risk:** This slice is last because exercise names are user text that reaches an external AI provider, and because
  incorrect muscle groups cause poor proposals. It must also respect exercises that S-10 lets the user delete.
- **Status:** done

## Backlog Handoff

| Roadmap ID | Change ID                          | Suggested issue title                    | Ready for `/10x-plan` | Notes                                          |
| ---------- | ---------------------------------- | ---------------------------------------- | --------------------- | ---------------------------------------------- |
| S-09       | custom-exercise-create-and-use     | Create and use a private custom exercise | yes                   | Run `/10x-plan custom-exercise-create-and-use` |
| S-10       | custom-exercise-edit-and-delete    | Edit and delete custom exercises safely  | no                    | Waits for S-09.                                |
| S-11       | ai-proposals-with-custom-exercises | Include custom exercises in AI proposals | no                    | Waits for S-09, S-10.                          |

## Open Roadmap Questions

None blocks this milestone. These product decisions stay open for a later milestone:

1. **FR-013 (delete history entry) — include in a post-MVP milestone?** — Owner: user. Non-blocking; the completed MVP
   works without it.
2. **FR-014 (do again from history) — include in a post-MVP milestone?** — Owner: user. Non-blocking; the completed
   MVP works without it.
3. **Recovery window defaults — should they become user-tunable?** — Owner: user. Non-blocking; fixed defaults are
   sufficient for the completed MVP.

## Parked

- **Native mobile apps** — Why parked: PRD Non-Goals; web-only responsive MVP.
- **Fitness tracker and health-app integrations** — Why parked: PRD Non-Goals; workouts are entered in-app.
- **History import from external formats** — Why parked: PRD Non-Goals; history starts from app usage.
- **Workout sharing and social features** — Why parked: PRD Non-Goals; no sharing between users in MVP.
- **Analytics dashboards** — Why parked: PRD Non-Goals; history is a list, not progress analytics.
- **In-gym real-time substitution** — Why parked: PRD Non-Goals; this is a planning tool, not an in-session companion.
- **Hosted or paid AI** — Why parked: PRD Non-Goals; BYOK keeps inference cost outside the app.
- **Sharing custom exercises between users** — Why parked: PRD Non-Goals; custom exercises stay private.
- **Catalogue favorites** — Why parked: PRD Non-Goals; S-08's AI-specific Like preference does not add a general
  catalogue favorites workflow.
- **Online-learning recommender or contextual bandit** — Why parked: S-08 records feedback but applies it through a
  deterministic, explainable ranker until enough trustworthy reward data exists.
- **CSV export** — Why parked: PRD Non-Goals; deferred to v1.1.
- **FR-013 delete history entry** — Why parked: nice-to-have with data-quality risk for AI reasoning.
- **FR-014 do again from history** — Why parked: nice-to-have that may compete with the AI proposer success metric.
- **Polish and English versions** — Why parked: this is the selected source for the next milestone, M-03 (PRD v4: US-08,
  US-09, and FR-023 through FR-026). M-03 opens after M-02 closes, because only one milestone is open at a time. The
  selected order is:
  1. `polish-english-interface` — user can use the full interface in Polish or English and save the choice to the account
     (US-08, FR-023, FR-024, FR-025).
  2. `polish-preset-exercise-names` — user can see and search preset exercise names in the selected language (US-09,
     FR-026). It needs the first change.

## Milestone History

- **M-01: MVP workout planning loop** (`mvp-workout-planning-loop`) — closed 2026-09-13. F-01 and S-01 through S-08
  are implemented and archived; production verification remains independently tracked in the deployment plan.

## Done

- **S-09: User can create a private custom exercise and use it in manual workouts, recovery, and history.** — Archived 2027-01-01 → `context/archive/2026-12-30-custom-exercise-create-and-use/`. Lesson: —.
- **S-10: User can edit and delete a custom exercise without losing workouts that contain it.** — Archived 2027-01-01 → `context/archive/2026-12-30-custom-exercise-edit-and-delete/`. Lesson: —.
- **S-11: User can get AI proposals that can include their custom exercises.** — Archived 2027-01-01 → `context/archive/2026-12-30-ai-proposals-with-custom-exercises/`. Lesson: —.
