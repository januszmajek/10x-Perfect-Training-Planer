<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: AI Proposals with Custom Exercises Implementation Plan

- **Plan**: context/changes/ai-proposals-with-custom-exercises/plan.md
- **Scope**: All 3 phases (`git diff feat/custom-exercise-edit-and-delete...HEAD`)
- **Date**: 2026-12-30
- **Verdict**: APPROVED (round 2: no complaints)
- **Findings**: 0 critical, 1 warning (F1), 1 observation (F2), both fixed in 5f01395; 0 open

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Findings

### F1 — The catalogue database test fails when a local custom exercise has a movement choice

- **Severity**: WARNING (must)
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: supabase/tests/database/catalogue.test.sql:169 (test 18)
- **Detail**: The test collects all rows with a `movement_pattern`, because only presets had one before this change. Now
  custom exercises have one too. `pnpm exec supabase test db --local supabase/tests/database` fails on the current local
  database: 1 of 414 tests, with six extra `NULL` entries. They come from six custom exercises of earlier `e2e-...`
  accounts. The browser tests keep their accounts, so each run of `pnpm test:e2e` makes this test fail until the next
  database reset. On a fresh database all 414 tests pass, so CI does not show the problem.
- **Fix**: Add `and owner_id is null` to the `where` clause of test 18. With this change in a throwaway copy, the file
  passes on the same local data (27 of 27).
- **Decision**: FIXED (the proposed correction)

### F2 — The contract document says that each failed read of the preferences fails a cold start

- **Severity**: OBSERVATION (optional)
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: docs/reference/contract-surfaces.md:144-147; src/lib/ai-workouts.ts:238
- **Detail**: The document says "A failed read of the preferences fails the generation", and the plan says the same. The
  code returns before that read when the user has no custom exercise that is not deleted, so the failure has no effect
  for this user. The behavior is good, because these users keep the result of the base branch. Only the text is wrong.
- **Fix**: Write "In cold start, a failed read of the preferences fails the generation only when the user has a custom
  exercise."
- **Decision**: FIXED (the proposed correction)

## Checks

| Check                                              | Result                              |
| -------------------------------------------------- | ----------------------------------- |
| `pnpm lint`, then `pnpm build`                     | PASS                                |
| `pnpm test:node`                                   | PASS, 279 tests                     |
| `pnpm test:ui`                                     | PASS, 148 tests                     |
| `pnpm test:e2e` (alone)                            | PASS, 54 tests                      |
| Database lint, three concurrency scripts, types    | PASS                                |
| Database tests, local database (round 1)           | FAIL, 1 of 414 (F1)                 |
| Database tests, fresh separate database            | PASS, 414 tests                     |
| All 31 migrations in order on a fresh database     | PASS                                |
| `supabase db push` of both migrations on S-10 data | PASS, on a local throwaway database |

## What was tested without a finding

- **Migrations**: One signature for each function; security mode, empty `search_path`, and grants are the same as in S-10.
  A call without the new argument works. An edit by an old Worker sets a stored choice to null. This is the documented
  rule, and the edit form then asks again.
- **AI flows**: 16,000 random cases with the real presets, random custom exercises, preferences, history, and re-rolls.
  No case broke a rule: deleted, "Don't recommend", recovering, excluded, prompt list = allowed IDs, byte limit, and
  proposal size. Cases without custom exercises gave the same result as the base branch, except where the base crashed.
- **Crash fix**: Confirmed. The base branch throws `Cannot read properties of undefined (reading 'id')`, also with
  presets only (a random part of the catalogue). The new code does not.
- **Prompt limit**: 5,000 custom exercises need 1.4 ms, and the history recommender needs 67 ms.
- **Area lost through the limit**: Reproduced with a direct call. It needs more than about 200 custom exercises with
  usual names, and a partial re-roll that has removed all 9 push or all 8 pull presets. The result is a clear "not
  feasible" answer before the provider call, and "Like" keeps the exercise in the list. No correction is necessary.
- **Allowed IDs**: At most about 400 (398 measured with very short names, 268 with usual names). OpenAI documents 1,000
  enum values, and 15,000 characters for an enum with more than 250 values; the aliases `e1` to `e398` need about 1,500.
  Anthropic documents only an internal complexity limit, and no number for Google was found. Forum users report Gemini
  errors from about 100 values. No cap is necessary for the documented limits.
- **Names**: Quotes, JSON, instructions, UUIDs, and multi-byte names stay data. An answer outside the list is rejected.
- **Form** (Chromium, 360x720 and 1280x720): The error moves the focus to the visible group, arrow keys select, a hidden
  choice stays and is sent as null, equal values keep the attempt ID, a changed choice gets a new one, and an old exercise
  without a choice must get one. Targets are 44 px high.

## Not verified

- Behavior of a real model or provider with custom exercises or a long list of allowed IDs (plan item 3.5).
- The hosted Supabase project.
- The old Worker itself; only its database calls without the new argument were tested.

## Round 2

Scope: commit 5f01395. It changes one database test query, one sentence in the contract document, this report, and
the status in `change.md`. No product code changed, so the other checks were not repeated.

- **F1**: Fixed. All 414 database tests pass on the local database, which still has the six custom exercises with a
  movement choice that caused the failure.
- **F2**: Fixed. The sentence now agrees with `coldStartCandidates` in `src/lib/ai-workouts.ts`.
- **New findings**: None.
