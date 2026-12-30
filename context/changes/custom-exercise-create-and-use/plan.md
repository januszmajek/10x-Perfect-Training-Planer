# Create and Use a Custom Exercise Implementation Plan

## Overview

A signed-in user can create a private exercise in the workout builder or in the plan editor. The exercise then works in
manual workouts, planned workouts, recovery, and history, the same as a preset exercise. This plan delivers roadmap slice
S-09 (US-05, FR-019, FR-020).

## Current State Analysis

- `public.exercises` has no owner. Every authenticated user can read every row, and nobody can write
  (`supabase/migrations/20260820090000_create_exercise_catalogue.sql:81`). `slug` and `name` are unique for all rows.
- One loader supplies the builder, the plan editor, and AI generation: `loadWorkoutCatalogue`
  (`src/lib/planned-workouts.ts:153`). It reads at most 200 rows.
- The builder and the plan editor share `WorkoutDraftEditor`, which owns filters, replace mode, and selection.
- Workout history joins exercises through `workout_exercises`, so a custom exercise needs no new history query.

## Desired End State

- A user opens "Create exercise" in the catalogue panel, enters a name, equipment, and muscle groups, and saves.
- The new exercise shows in the catalogue with a "Custom" label and goes into the current workout.
- The user can save, edit, and complete that workout. The exercise shows in history, and its primary muscles count
  toward recovery for manual planning and for AI proposals.
- No other user can read the exercise, or refer to its ID in a workout, a preference, or an AI proposal.
- AI proposals still select only preset exercises. A partial re-roll can keep a custom exercise.

### Key Discoveries:

- **Direct writes skip the exercise check.** `authenticated` can insert into `workout_exercises`, and its policies check
  only the parent workout (`20260820090200_create_workout_lifecycle.sql:112`). Foreign keys ignore RLS, so without a new
  condition a user can attach another user's exercise ID.
- **An existing check is always true.** `private.record_ai_workout_proposal_for_current_user` compares
  `exercises.id = id`. Inside the subquery, `id` means `exercises.id`. Only the foreign key rejects an unknown ID today,
  and it does not know about owners (`20260909130000_allow_ai_workout_proposal_lineage_rerolls.sql:23`).
- **`SECURITY DEFINER` functions skip RLS.** `private.set_ai_exercise_preference_for_current_user` and
  `private.append_ai_workout_proposal_event_for_current_user` (its replacement exercise) need an explicit owner check.
  The workout save functions are `SECURITY INVOKER`, so the new read policy protects them.
- **AI needs all exercises, but only as context.** The recommender gets recovery times from catalogue rows
  (`src/lib/ai-workout-recommender.ts`). If custom exercises are missing from its input, their completed sets do not
  count for recovery. The filter must therefore apply to candidates and not to the input.
- **The History muscle filter reads 100 of 159 tag rows** without an order (`src/lib/workout-history.ts:103`). It is
  complete today only by chance.
- **Account deletion works** with `on delete cascade` on the owner and on the exercise tags. A rolled-back local test
  covered an account with a planned and then a completed workout that contains a custom exercise.
- `zod` is not a dependency. Request parsers in `src/lib` are written by hand with exact-key checks. Follow that pattern.

## What We're NOT Doing

- Edit or delete of a custom exercise (S-10). The form does not explain this limit, by user decision.
- AI selection of custom exercises, and the push/pull value (S-11). `movement_pattern` stays null for custom exercises.
- A limit on the number of custom exercises, by user decision.
- New equipment values or new muscle groups.
- Sharing, import, images, or notes for exercises.
- A separate page to manage exercises.

## Implementation Approach

Keep one `exercises` table and add a nullable `owner_id`. Null means preset. All existing foreign keys, joins, and
filters then work without a second code path. The database enforces privacy with RLS and with owner checks in the
functions that skip RLS. Writes go through one RPC that follows the current pattern: a private `SECURITY DEFINER`
function and a public `SECURITY INVOKER` wrapper. The tables stay read-only for clients.

The privacy rules and AI limits land before the route and the form, so no phase leaves an open gap.

## Critical Implementation Details

- **State sequencing**: The new exercise must enter the catalogue state in the same update as the draft change.
  Otherwise `validateDraftItems` finds an unknown ID and the Save button turns off.
- **Retry after a lost response**: The browser creates the exercise ID once for each set of form values and sends it
  again on a retry. The RPC returns the stored exercise for the same ID, owner, and name. Without this, a retry reports
  "name taken", and a page reload to find the exercise would delete the unsaved draft.
- **Connection limit**: `/workouts/new` already makes 6 calls at the same time (`src/lib/page-reads.ts`). Read further
  catalogue pages one after the other, never in parallel.

## Phase 1: Exercise ownership and privacy

### Overview

The database stores private exercises, hides them from other users, and offers one safe way to create them.

### Changes Required:

#### 1. Ownership migration

**File**: `supabase/migrations/20261230100000_add_custom_exercises.sql`

**Intent**: Add the owner, keep the preset rules, and make every read and write path respect the owner.

**Contract**:

- `exercises.owner_id uuid null` references `auth.users (id)` with `on delete cascade`, plus an index that supports it.
- `slug` becomes nullable. A check requires a slug for presets and no slug for custom exercises.
- Replace the unique constraint on `name` with two partial unique indexes on `lower(name)`: one for presets, and one for
  each owner. Custom names are stored with single spaces and no spaces at the ends. A check limits custom names to 1–80
  characters without control characters.
- `exercise_muscle_groups.exercise_id` changes to `on delete cascade`, because account deletion needs it.
  `workout_exercises` keeps `restrict`.
- Read policy on `exercises`: preset, or owned by `(select auth.uid())`. Read policy on `exercise_muscle_groups`: the
  exercise is visible to the user. Use an uncorrelated `in (select id from public.exercises)` form, so that Postgres
  evaluates the list once.
- Insert and update policies on `workout_exercises` also require a visible exercise. Policy names stay the same.
- Client grants on the catalogue tables stay `select` only.

#### 2. Create function

**File**: same migration

**Intent**: Create the exercise and its muscle tags in one transaction for the signed-in user.

**Contract**: `public.create_custom_exercise(p_exercise_id uuid, p_name text, p_equipment public.equipment_type,
p_primary_muscles text[], p_secondary_muscles text[]) returns uuid`. It calls a private `SECURITY DEFINER` function with
an empty `search_path`. Only `authenticated` can execute it.

- At least one primary muscle. Every code must exist. No code can occur twice or in both lists.
- `CE001` `name_taken`: the name equals a preset name or one of the user's own names, without regard to letter case and
  extra spaces. A unique violation from a parallel request maps to the same code.
- `CE003` `validation_failed`, and `CE004` `unauthenticated`.
- The same ID, owner, and name returns the stored ID and changes nothing. An ID that exists in any other form raises
  `CE003`.

#### 3. Owner checks in AI functions

**File**: same migration

**Intent**: Close the paths that skip RLS, and correct the check that is always true.

**Contract**: Redefine the preference, proposal-recording (two arguments), and proposal-event functions, so that every
exercise ID they receive must be a preset or belong to the caller. The failure is the current `AR003`. Drop the unused
one-argument `private.record_ai_workout_proposal_for_current_user(uuid[])`, which has the same bug and no caller.

#### 4. Database tests and types

**Files**: `supabase/tests/database/custom_exercises.test.sql` (new), `supabase/tests/database/catalogue.test.sql`,
`src/types/database.types.ts`

**Intent**: Prove privacy and the name rules, and keep the catalogue contract current.

**Contract**: The new test uses two users and covers:

- Create, the retry with the same ID, and each error code.
- `barbell  bench press` is rejected because the preset "Barbell Bench Press" exists. Two users can use the same name.
- User B cannot read user A's exercise or tags.
- User B cannot use user A's exercise ID in the manual, AI, or planned-workout save functions, a direct
  `workout_exercises` insert or update, a preference, a proposal, or a swap event.
- Account deletion removes the exercise, its tags, and its workouts, also when a workout is completed.
- History search finds a workout by the muscle and the equipment of a custom exercise.

Update `catalogue.test.sql` for the name indexes and the tag foreign key. Regenerate the types with the documented
commands.

### Success Criteria:

#### Automated Verification:

- Migration applies to the current local data: `pnpm exec supabase migration up --local`
- Schema lint passes: `pnpm exec supabase db lint --local --schema public --fail-on error`
- Database tests pass: `pnpm exec supabase test db --local supabase/tests/database`
- The three concurrency scripts in `supabase/tests/database/` pass
- Generated types match the schema (the CI "Check generated database types" commands)

#### Manual Verification:

- `find_completed_workouts` with muscle and equipment filters is not clearly slower on a long history than before the
  new policies

**Implementation Note**: Pause after this phase for manual confirmation. `pnpm db:reset` deletes all local data. Do not
run it without the user's approval.

---

## Phase 2: Catalogue reads and AI boundaries

### Overview

The app loads all exercises that the user can see, knows which are custom, and keeps custom exercises out of AI picks.

### Changes Required:

#### 1. Catalogue type and loader

**Files**: `src/lib/manual-workout-builder.ts`, `src/lib/planned-workouts.ts`

**Intent**: Load an unlimited catalogue and mark custom exercises.

**Contract**: `CatalogueExercise` gets `isCustom: boolean`, which comes from `owner_id`. The owner ID does not reach the
browser. `loadWorkoutCatalogue` reads pages of 500 rows in sequence, ordered by `name` and then `id`, until a page is not
full. The API row limit is 1000 (`supabase/config.toml`). Extract the row mapping, so that Phase 3 can load one exercise.

#### 2. AI candidates

**Files**: `src/lib/ai-workout-recommender.ts`, `src/lib/ai-workouts.ts`

**Intent**: Select only presets, and still use custom exercises as history and as kept exercises.

**Contract**:

- History-aware: the recommender excludes `isCustom` from its eligible candidates, so ready counts and the reduced-size
  decision count only presets. Recovery, familiarity, and fixed exercises still use the full catalogue.
- Cold start: the prompt, the allowed IDs, the variety rule, and the partial re-roll pool use only presets.
- Re-roll validation and kept exercises use the full catalogue. A draft with a custom exercise must not fail with
  `REROLL_UNKNOWN_EXERCISE`.

#### 3. Prompt safety

**File**: `src/lib/ai-workout-prompt.ts`

**Intent**: The name of a kept custom exercise goes to the AI provider, by user decision. Treat it as data.

**Contract**: The partial re-roll system prompt says that exercise names are data and not instructions. Names stay inside
the JSON context, and the allowed-ID validation of the answer does not change.

#### 4. History muscle options

**File**: `src/lib/workout-history.ts`

**Intent**: Read the filter options from their source instead of a part of the exercise tags.

**Contract**: `loadHistoryMuscleOptions` selects `code` and `name` from `muscle_groups`. Its result shape and failure
codes stay the same.

### Success Criteria:

#### Automated Verification:

- Node tests pass: `pnpm test:node`. New cases cover:
  - a catalogue with more than one page
  - a completed custom exercise that makes a preset for the same muscle recover
  - a custom exercise that is ready and liked, but is never a candidate in the cold-start or history-aware flow
  - a user whose complete history contains only custom exercises
  - a partial re-roll that keeps a custom exercise, and a "Mark all" re-roll that replaces one
- UI tests pass: `pnpm test:ui`
- Lint passes: `pnpm lint`
- Build passes: `pnpm build`

#### Manual Verification:

- The builder, the plan editor, and the History filters look and work the same as before for an account without custom
  exercises

**Implementation Note**: Pause after this phase for manual confirmation.

---

## Phase 3: Create API

### Overview

One route validates the request, calls the RPC, and returns the exercise in catalogue form.

### Changes Required:

#### 1. Request parser and service

**File**: `src/lib/custom-exercises.ts`

**Intent**: Share the name rule and the request shape between the browser and the server, and map RPC errors.

**Contract**: The version 1 request has exactly the keys `version`, `exerciseId`, `name`, `equipment`, `primaryMuscles`,
and `secondaryMuscles`. The parser changes the name to Unicode NFC, reduces white space to single spaces, removes it at
the ends, and rejects control and invisible format characters. The service returns `CatalogueExercise`, loaded after the
RPC. `CE001` maps to `name_taken`. Put `name_taken` in a separate union. `WorkoutErrorCode` does not change, because
other screens have a message for each of its values.

#### 2. Route

**Files**: `src/pages/api/exercises/custom.ts`, `src/lib/workout-api.ts`

**Intent**: Expose the service with the same protection as the other write routes.

**Contract**: `POST /api/exercises/custom` with `prerender = false`. It uses `requireSameOrigin`, `parseJsonBody`, and
`requireAuthenticatedLocals` in the current order. Success is 201 with `{ exercise }`. `name_taken` is 409. Add the
operation `create_custom_exercise`. Logs never contain the exercise name.

### Success Criteria:

#### Automated Verification:

- Node tests pass: `pnpm test:node`. New cases cover the parser limits, extra keys, a muscle in both lists, each RPC
  error, and logs without the name
- Lint passes: `pnpm lint`
- Build passes: `pnpm build`

#### Manual Verification:

- A request from a signed-in local session creates an exercise, and the same request sent again returns the same exercise

**Implementation Note**: Pause after this phase for manual confirmation.

---

## Phase 4: Form, browser checks, and documents

### Overview

The user can create an exercise in both screens and use it immediately.

### Changes Required:

#### 1. Create form

**File**: `src/components/workouts/CustomExerciseDialog.tsx`

**Intent**: Collect the name, equipment, and muscle groups without leaving the workout.

**Contract**: A native modal `<dialog>` that follows `ReducedWorkoutConfirmationDialog`. It has a name field, one
equipment choice, and checkbox groups for primary and secondary muscles. A primary muscle is not available as secondary.
Errors show next to the form with `role="alert"`, and the entered values stay. The dialog cannot close while a save runs.
Focus returns to the button that opened it. Touch targets are at least 44 px high, and the form scrolls at 360 px width.

#### 2. Catalogue state and selection

**Files**: `src/components/hooks/useWorkoutCatalogue.ts`, `src/components/workouts/WorkoutBuilder.tsx`,
`src/components/workouts/PlannedWorkoutEditor.tsx`, `src/components/workouts/WorkoutDraftEditor.tsx`,
`src/components/workouts/WorkoutCataloguePanel.tsx`

**Intent**: Add the new exercise to the list and to the workout in both screens.

**Contract**:

- The hook starts with the server catalogue and adds the new exercise in name order. It gives the exercise a recovery
  state from the recovering primary muscles that the catalogue already contains. No extra request is necessary.
- `WorkoutDraftEditor` calls the parent to add the exercise, and then uses its current `selectExercise` path. Replace
  mode and the AI swap event therefore work without new code.
- When the workout already has 20 exercises and replace mode is off, the exercise goes only into the list, and a message
  says so. `addDraftItem` has no limit of its own.
- The "Create exercise" button is in the catalogue panel, and also in the "No exercises match" state. There, the search
  text becomes the first value of the name field.

#### 3. Custom label

**File**: `src/components/workouts/WorkoutCatalogueExerciseCard.tsx`

**Intent**: Show which exercises belong to the user.

**Contract**: A "Custom" text label for `isCustom`. The Like and "Don't recommend" buttons stay on custom cards, by user
decision. The choice is stored and has no effect on AI proposals until S-11.

#### 4. Tests and documents

**Files**: UI tests next to the components, `src/test/ui/workout-fixtures.ts`, `e2e/custom-exercises.spec.ts`,
`docs/reference/contract-surfaces.md`

**Intent**: Protect the complete user flow and record the new database contract.

**Contract**: The document gets the new migration, the `owner_id` rules, the RPC with its `CE` codes, and the rule that
AI candidates are presets only. Correct its statements that authenticated users read all exercises and that all names are
unique. The browser test covers these flows:

- Create in the builder, save, mark done, and find the exercise in history by its muscle. The builder then shows that
  muscle as recovering.
- Create in the plan editor in replace mode.
- A second account does not see the exercise.
- The form works at 360x720.

### Success Criteria:

#### Automated Verification:

- UI tests pass: `pnpm test:ui`. New cases cover the add, replace, and 20-exercise cases, a taken name, and a retry that
  sends the same ID
- Node tests pass: `pnpm test:node`
- Browser tests pass: `pnpm test:e2e`
- Lint passes: `pnpm lint`
- Build passes: `pnpm build`

#### Manual Verification:

- The form is easy to use at 360x720 and 1280x720, with touch and with the keyboard only
- With a real key, a re-roll that keeps a custom exercise returns only preset replacements
- The browser console shows no errors in the complete flow

**Implementation Note**: Use the "Browser checks by agents" steps in `AGENTS.md` before handoff.

---

## Testing Strategy

### Unit Tests:

- Request parser, name rule, RPC error map, catalogue pages, and AI candidate rules (Node tests)
- Dialog, catalogue hook, and selection rules (Vitest)

### Integration Tests:

- Ownership, direct writes, functions that skip RLS, and account deletion (pgTAP)
- Create, save, complete, and history flow, and separation of two accounts (Playwright)

### Manual Testing Steps:

1. Open `/workouts/new`, search for a name that does not exist, and create it from the empty state.
2. Save the workout, mark it done, and open History. Filter by the muscle of the new exercise.
3. Open the builder again. Check that the muscle shows as recovering on preset and custom cards.
4. Create an exercise with the name `barbell  bench press`. Check that the form shows a clear error and keeps the values.

## Performance Considerations

Accounts with fewer than 500 visible exercises still use one catalogue request. The tag policy adds one list lookup to
each query, so compare the history search time in Phase 1. A very large list makes the builder page heavier, because the
page contains the full catalogue. This is accepted, because the user chose no limit.

## Migration Notes

- Deploy the database migration before the Worker. The new Worker reads `owner_id` and fails without it. The old Worker
  works with the new schema.
- A Worker rollback after the first custom exercise exists is possible, but the old code offers custom exercises to the
  AI as normal candidates. Privacy between users stays intact, because the database enforces it.
- The release is S-09 alone. It does not wait for S-10. An agent needs approval before a production deploy or migration.

## References

- Roadmap: `context/foundation/roadmap.md` (S-09)
- Requirements: `context/foundation/prd.md` (US-05, FR-019, FR-020, FR-022)
- Database contracts: `docs/reference/contract-surfaces.md`
- Similar RPC pattern: `supabase/migrations/20260907140000_secure_ai_recommendation_rpc_access.sql:23`
- Similar dialog: `src/components/workouts/ReducedWorkoutConfirmationDialog.tsx`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Exercise ownership and privacy

#### Automated

- [x] 1.1 Migration applies to the current local data — 2ce3f76
- [x] 1.2 Schema lint passes — 2ce3f76
- [x] 1.3 Database tests pass — 2ce3f76
- [x] 1.4 The three concurrency scripts pass — 2ce3f76
- [x] 1.5 Generated types match the schema — 2ce3f76

#### Manual

- [ ] 1.6 History search is not clearly slower with the new policies

### Phase 2: Catalogue reads and AI boundaries

#### Automated

- [x] 2.1 Node tests pass with the new catalogue and AI cases — 3c55bcb
- [x] 2.2 UI tests pass — 3c55bcb
- [x] 2.3 Lint passes — 3c55bcb
- [x] 2.4 Build passes — 3c55bcb

#### Manual

- [ ] 2.5 Existing screens work the same for an account without custom exercises

### Phase 3: Create API

#### Automated

- [x] 3.1 Node tests pass with the new parser and service cases — 8ad8a5c
- [x] 3.2 Lint passes — 8ad8a5c
- [x] 3.3 Build passes — 8ad8a5c

#### Manual

- [ ] 3.4 A repeated request returns the same exercise

### Phase 4: Form, browser checks, and documents

#### Automated

- [x] 4.1 UI tests pass with the new form and selection cases — e8b6fd1
- [x] 4.2 Node tests pass — e8b6fd1
- [x] 4.3 Browser tests pass — e8b6fd1
- [x] 4.4 Lint passes — e8b6fd1
- [x] 4.5 Build passes — e8b6fd1

#### Manual

- [ ] 4.6 The form is easy to use on both sizes, with touch and keyboard
- [ ] 4.7 A real re-roll with a kept custom exercise returns only preset replacements
- [ ] 4.8 The browser console shows no errors in the complete flow
