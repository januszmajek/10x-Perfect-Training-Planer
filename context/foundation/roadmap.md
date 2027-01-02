---
project: Perfect Training Planner
version: 8
status: active
created: 2026-06-13
updated: 2027-01-02
prd_version: 4
main_goal: quality
top_blocker: none
milestone_id: polish-and-english
milestone_seq: 3
milestone_status: open
---

# Roadmap: Perfect Training Planner

> Derived from `context/foundation/prd.md` (v4) and the codebase baseline.
> Edit in place; archive only when fully superseded.
> Slices below are listed in dependency order. The "At a glance" table is the index.
> Slice IDs continue from M-02, because other documents still refer to S-01 through S-11.

## Milestone

**M-03: Polish and English versions** — Status: open

- **Intent:** A user can use the complete app in Polish or English. The interface comes first, and the names of preset
  exercises follow.
- **Source materials:** `context/foundation/prd.md` (v4).
- **Done when:** S-12 and S-13 below are `done`.
- **Scope anchors:** US-08, US-09, and FR-023 through FR-026. M-01 and M-02 delivered US-01 through US-07 and their share
  of FR-001 through FR-022; FR-013 and FR-014 stay parked.

## Vision recap

Recreational solo lifters need a faster way to decide their next workout without remembering recent muscle-group load.
The interface is in English, so a user who reads Polish more easily must translate while they plan. Two language versions
remove that effort.

## North star

Here, **north star** means the smallest end-to-end slice whose delivery proves the central promise of this milestone.

**S-12: User can use the full interface in Polish or English and save the choice to the account** — this slice proves
that one saved choice changes every screen and message, and that it follows the user to another device.

## At a glance

| ID   | Change ID                    | Outcome (user can ...)                                                         | Prerequisites | PRD refs                      | Status      |
| ---- | ---------------------------- | ------------------------------------------------------------------------------ | ------------- | ----------------------------- | ----------- |
| S-12 | polish-english-interface     | use the full interface in Polish or English and save the choice to the account | —             | US-08, FR-023, FR-024, FR-025 | done        |
| S-13 | polish-preset-exercise-names | see and search preset exercise names in the selected language                  | S-12          | US-09, FR-026                 | in-progress |

## Baseline

What's already in place in the codebase as of `2027-01-01` (checked in the repository). The slices below do not
re-scaffold these capabilities.

- **Frontend:** present — all screens have English text inside the components. There is no translation mechanism.
- **Backend / API:** present — some handlers return English messages to the interface.
- **Data:** present — the preset catalogue with English names, private custom exercises, and the workout lifecycle. There
  is no storage for general account settings.
- **Auth:** present — Supabase email/password auth, persistent sessions, and protected routes.
- **Deploy / infra:** present — Cloudflare Worker configuration, CI verification, and a manual deployment path. The
  landing page is a static file.
- **Observability:** present — platform observability and sanitized application diagnostics.

## Foundations

None. S-12 introduces the translation mechanism and the account setting together with their first user-visible use.

## Slices

### S-12: Use the interface in Polish or English

- **Outcome:** User can use the full interface in Polish or English and save the choice to the account.
- **Change ID:** polish-english-interface
- **PRD refs:** US-08, FR-023, FR-024, FR-025
- **Prerequisites:** —
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:** — (decided: the landing page gets a second static file for Polish)
- **Risk:** The text is in every screen, so a missed string gives a page with two languages. The slice must make a missing
  translation visible before release. It comes first because S-13 needs the selected language.
- **Status:** done

### S-13: See preset exercise names in the selected language

- **Outcome:** User can see and search preset exercise names in the selected language.
- **Change ID:** polish-preset-exercise-names
- **PRD refs:** US-09, FR-026
- **Prerequisites:** S-12
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:**
  - Who checks that the Polish names are the names that lifters use? — Owner: user. Block: no.
- **Risk:** Exercise names are also used for search, sort order, duplicate checks, and AI proposals. A change of the
  displayed name must not change these rules for the other language.
- **Status:** in-progress

## Backlog Handoff

| Roadmap ID | Change ID                    | Suggested issue title                            | Ready for `/10x-plan` | Notes                                    |
| ---------- | ---------------------------- | ------------------------------------------------ | --------------------- | ---------------------------------------- |
| S-12       | polish-english-interface     | Use the interface in Polish or English           | yes                   | Run `/10x-plan polish-english-interface` |
| S-13       | polish-preset-exercise-names | Show preset exercise names in Polish and English | no                    | Waits for S-12.                          |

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
- **Languages other than Polish and English** — Why parked: PRD Non-Goals; M-03 adds only these two.
- **Automatic translation of custom exercise names** — Why parked: PRD Non-Goals; the owner gives the name.

## Milestone History

- **M-01: MVP workout planning loop** (`mvp-workout-planning-loop`) — closed 2026-09-13. F-01 and S-01 through S-08
  are implemented and archived; production verification remains independently tracked in the deployment plan.
- **M-02: Custom exercises** (`custom-exercises`) — closed 2027-01-01. A user can create, edit, and delete private custom
  exercises and use them in manual workouts, recovery, history, and AI proposals (S-09 through S-11).

## Done

- **S-09: User can create a private custom exercise and use it in manual workouts, recovery, and history.** — Archived 2027-01-01 → `context/archive/2026-12-30-custom-exercise-create-and-use/`. Lesson: —.
- **S-10: User can edit and delete a custom exercise without losing workouts that contain it.** — Archived 2027-01-01 → `context/archive/2026-12-30-custom-exercise-edit-and-delete/`. Lesson: —.
- **S-11: User can get AI proposals that can include their custom exercises.** — Archived 2027-01-01 → `context/archive/2026-12-30-ai-proposals-with-custom-exercises/`. Lesson: —.
- **S-12: User can use the full interface in Polish or English and save the choice to the account.** — Archived 2027-01-02 → `context/archive/2027-01-01-polish-english-interface/`. Lesson: —.
