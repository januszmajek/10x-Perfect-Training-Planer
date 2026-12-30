# AI Proposals with Custom Exercises Implementation Plan

## Overview

The AI proposer can select custom exercises under the same recovery, preference, and size rules as presets. This plan
delivers roadmap slice S-11 (US-07, FR-022). It builds on the S-10 branch.

## Current State Analysis

- S-09 keeps custom exercises out of AI selection in two places: `recommendHistoryAwareWorkout`
  (`src/lib/ai-workout-recommender.ts`) and `presetExercises` (`src/lib/ai-workouts.ts`). They already count for
  recovery, familiarity, and kept exercises.
- S-10 keeps deleted exercises out with a separate rule.
- `movement_pattern` is an enum with `push` and `pull`. Null means isolation or lower body for presets. It is always
  null for custom exercises.
- The database functions for AI proposals already accept the caller's own exercises.

## Desired End State

- The create and the edit form ask for push, pull, or neither when a primary muscle is in the upper body.
- First proposal, "Mark all", and partial re-roll can select custom exercises, with and without history.
- A liked custom exercise gets its boost. An exercise with "Don't recommend" and a deleted exercise are never selected.

### Key Discoveries:

- **Null cannot mean both "neither" and "not chosen yet".** S-09 exercises have null, and the edit form must ask for a
  real choice. A new enum value `neither` keeps the two apart, and `coverageOf` needs no change for it.
- **`structuredSimilarity` gives points for an equal movement pattern.** Two exercises with `neither` must not get them.
- **Cold start does not read preferences.** `startAiGenerationReads` already loads them for the history flow in the same
  round trip, so cold start needs no new request.
- **The prompt limit is 64 KB, and the 58 presets use a large part.** A user can have an unlimited number of custom
  exercises, so a cold start with all of them would always fail with `catalogue_context_too_large`.
- **A new enum value cannot be used in the transaction that adds it.** The value needs its own migration file.

## What We're NOT Doing

- A calculated push/pull value, by user decision.
- `neither` for presets. They keep null.
- "Don't recommend" for presets in cold start. They keep the current behavior.
- Changes to the recommender weights, the exploration limit (FR-017), or the proposal size.
- A new model, provider, or prompt design.

## Implementation Approach

First store the value, then open the AI selection, then show the choice in the form. The two old `isCustom` filters go
away, and candidates become "not deleted".

## Critical Implementation Details

- **Release order**: After the migration, the old Worker still calls the functions without the new argument. The new
  argument therefore has the default null, and the request parser enforces the choice.
- **Local database**: Apply the new migrations with `pnpm exec supabase migration up --local`. Never reset the database.

## Phase 1: Push/pull value

### Overview

The database and both write routes store the choice.

### Changes Required:

#### 1. Migrations

**Files**: `supabase/migrations/20261230140000_add_neither_movement_pattern.sql`,
`supabase/migrations/20261230140100_store_custom_exercise_movement_pattern.sql`

**Intent**: Store push, pull, or neither for a custom exercise.

**Contract**:

- The first file only adds `neither` to `public.exercise_movement_pattern`.
- The second file replaces `create_custom_exercise` and `update_custom_exercise` (public and private) with versions that
  have a last argument `p_movement_pattern public.exercise_movement_pattern default null`. Drop the old signatures, so
  that no overload remains, and restore the grants.
- A value without a primary upper-body muscle raises `CE003`. Null is always accepted, for the old Worker.
- A check allows `neither` only for custom exercises.
- An edit stores exactly the value that it gets. The retry rule of the create function does not change.

#### 2. Request, service, and routes

**Files**: `src/lib/custom-exercises.ts`, `src/pages/api/exercises/custom.ts`

**Intent**: Accept and require the choice.

**Contract**: The create and the edit body get the key `movementPattern`: `"push"`, `"pull"`, `"neither"`, or null. The
request version becomes 2, because the exact-key check rejects the old form. The parser cannot know the muscle category
from its input alone, so put the upper-body rule in one shared function that the form and the server use. The server
rejects null for an upper-body exercise and a value for all others with `validation_failed`. Take the category from the
database or from one shared constant that a test compares with the seed.

#### 3. Tests and types

**Files**: `supabase/tests/database/custom_exercises.test.sql`, `src/lib/custom-exercises.test.ts`,
`src/types/database.types.ts`

**Intent**: Prove the rules for each value.

**Contract**: Cover each value in create and edit, the call without the argument, a value without an upper-body muscle, a
preset with `neither`, and an edit that removes the last upper-body muscle.

### Success Criteria:

#### Automated Verification:

- Migrations apply to the current local data
- Schema lint, database tests, and the three concurrency scripts pass
- Generated types match the schema
- Node tests pass
- Lint and build pass

---

## Phase 2: AI selection

### Overview

Custom exercises become candidates in all four AI flows.

### Changes Required:

#### 1. With history

**File**: `src/lib/ai-workout-recommender.ts`

**Intent**: Use the same rules for custom and preset exercises.

**Contract**: Candidates are all exercises that are not deleted and not marked "Don't recommend". Ready counts, the
reduced size, coverage, and the exploration limit therefore include custom exercises. `neither` gives no similarity
points. The confirmation fingerprint must still change when the candidates change.

#### 2. Without history

**Files**: `src/lib/ai-workouts.ts`, `src/lib/ai-workout-generation-reads.ts`

**Intent**: Offer custom exercises in the first workout, in "Mark all", and in a partial re-roll.

**Contract**: Candidates are all presets, plus the custom exercises that are not deleted and not marked "Don't
recommend". When the context is larger than the prompt limit, custom exercises go out until it fits. Presets always stay.
The order is liked first and then ID, so the result is stable. The prompt, the allowed IDs, and the answer check use the
same final list. A failed read of the preferences fails the generation, the same as in the history flow.

#### 3. Prompt safety

**File**: `src/lib/ai-workout-prompt.ts`

**Intent**: Custom names are user text in all three prompts now.

**Contract**: Each system prompt says that exercise names are data and not instructions. Names stay inside the JSON. The
allowed-ID check of the answer does not change.

#### 4. Tests

**Files**: Node tests next to the changed modules

**Intent**: Replace the S-09 tests for "never a candidate" with the new rules.

**Contract**: For each flow, cover: a custom exercise that is selected, liked, marked "Don't recommend", recovering, and
deleted. Also cover a history with only custom exercises, a custom push or pull that alone fills its coverage, a custom
exercise without a choice that does not, 500 custom exercises with long names in cold start and in a partial re-roll, and
a name that looks like an instruction or contains JSON.

### Success Criteria:

#### Automated Verification:

- Node tests pass with the new AI cases
- UI tests pass
- Lint and build pass

---

## Phase 3: Form, browser checks, and documents

### Overview

The user makes the choice in the form, and the complete AI flow works with a custom exercise.

### Changes Required:

#### 1. Movement choice

**File**: `src/components/workouts/CustomExerciseDialog.tsx`

**Intent**: Ask for the value only when it has a meaning.

**Contract**: A required group "Movement" with the radio buttons "Push", "Pull", and "Neither", and one short help text
with an example for each. It shows only while a primary upper-body muscle is selected. It starts without a choice in the
create form. In the edit form it shows the stored value, or no choice when the value is null. Save without a choice shows
an error in the current style. A change of the muscles keeps the choice while the group is hidden, but the request sends
null then. The choice is part of the values that decide the attempt ID. Touch targets are at least 44 px high.

#### 2. AI texts

**Files**: `src/components/workouts/` and `docs/reference/contract-surfaces.md`

**Intent**: Remove statements that AI proposals use only presets.

**Contract**: Search the source, the documents, and the PRD text for such statements, and correct those that are now
wrong. The document gets the new argument, the version 2 body, `neither`, and the candidate rules.

#### 3. Tests

**Files**: UI tests next to the components, `e2e/custom-exercises.spec.ts`

**Intent**: Protect the choice and the complete flow.

**Contract**: The browser tests cover the choice in create and edit, and an AI proposal that contains a custom exercise,
is saved, and is marked done. Use the provider stub of the current AI browser tests. When none exists on the server side,
stub the generation answer in the browser and say so in the report.

### Success Criteria:

#### Automated Verification:

- UI tests pass with the new form cases
- Node tests pass
- Browser tests pass
- Lint and build pass

#### Manual Verification:

- With a real key, a proposal can contain a custom exercise, and a re-roll respects "Don't recommend"
- The movement choice is easy to understand and to use at 360x720 and 1280x720

**Implementation Note**: Use the "Browser checks by agents" steps in `AGENTS.md` before handoff.

---

## Migration Notes

Deploy both migrations before the Worker. The old Worker works with the new schema and stores null. After a Worker
rollback, the old code cannot select custom exercises, and it ignores `neither`.

## References

- S-09 plan: `context/changes/custom-exercise-create-and-use/plan.md`
- S-10 plan: `context/changes/custom-exercise-edit-and-delete/plan.md`
- Requirements: `context/foundation/prd.md` (US-07, FR-022, FR-017)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Push/pull value

#### Automated

- [x] 1.1 Migrations apply to the current local data — dd864b5
- [x] 1.2 Schema lint, database tests, and the three concurrency scripts pass — dd864b5
- [x] 1.3 Generated types match the schema — dd864b5
- [x] 1.4 Node tests pass — dd864b5
- [x] 1.5 Lint and build pass — dd864b5

### Phase 2: AI selection

#### Automated

- [x] 2.1 Node tests pass with the new AI cases — 07894b4
- [x] 2.2 UI tests pass — 07894b4
- [x] 2.3 Lint and build pass — 07894b4

### Phase 3: Form, browser checks, and documents

#### Automated

- [x] 3.1 UI tests pass with the new form cases — beeded4
- [x] 3.2 Node tests pass — beeded4
- [x] 3.3 Browser tests pass — beeded4
- [x] 3.4 Lint and build pass — beeded4

#### Manual

- [ ] 3.5 With a real key, a proposal can contain a custom exercise, and a re-roll respects "Don't recommend"
- [ ] 3.6 The movement choice is easy to understand and to use on both sizes
