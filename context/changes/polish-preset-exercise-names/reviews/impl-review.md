<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Polish Preset Exercise Names

- **Plan**: context/changes/polish-preset-exercise-names/plan.md
- **Scope**: Phases 1–3 of 3 (`origin/master` bfe3465 to dea691a)
- **Date**: 2027-01-02
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 1 observation (both fixed in 5917c4a, no open remarks)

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

### F1 — The Polish search field still gives an English exercise name as its example

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/i18n/messages/pl/workouts.ts:187
- **Detail**: `searchPlaceholder` is "np. squat". The text was correct while preset names were English. Now every squat
  in the Polish catalogue is a "Przysiad", so the example tells the user to search for a name that the page does not
  show. It is visible in the builder and the editor.
- **Fix**: Change the text to "np. przysiad".
- **Decision**: FIXED in 5917c4a — both Polish search fields show "np. przysiad".

### F2 — The replace message is a narrow column of 10 lines on desktop

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/workouts/WorkoutDraftPanel.tsx:64
- **Detail**: From the three-column layout up (measured at 1280, 1440, and 1920), the text has 85 px next to the button
  "Anuluj wymianę". With "Przenoszenie drążka wyciągu na prostych rękach" it takes 10 lines. Nothing is clipped. The
  layout is older than this change: the longest English name takes 9 lines in 89 px. The longer Polish names make it
  more frequent. At 360, 1023, and 1024 the message is good.
- **Fix**: Put the button under the text again in the three-column layout: add `xl:flex-col xl:items-stretch` to the
  container.
- **Decision**: FIXED in 5917c4a — at 1280 and 1920 the text has 244 px and 3 lines, with the button below it.

## Re-check of 5917c4a

No remarks. The commit changes only the two lines of F1 and F2. In Chromium, the replace message with the longest Polish
name fits at 360x720, 640x800, 1024x800, 1280x720, and 1920x1080 in the builder, and at 1280x720 in the editor. The
English message at 1280x720 also fits. There is no overflow and no console error. The reviewer did not repeat the test
suites for this commit.

## Evidence

The results below are for dea691a.

### Correctness

- The database has exactly the 58 slug, English name, and Polish name rows of the plan.
- The two replaced functions differ from the earlier migration only in the name check. Signatures, `security definer`,
  `search_path`, and grants are the same. The generated types match.
- Each reader of a preset name selects it with the request language: builder, editor, dashboard, history page, history
  API ("load more" and filters), and `GET /api/workouts/planned` in the conflict dialog. The API routes are protected,
  so they use the account language.
- Custom exercise create and edit answers have no new field. A Polish preset name gives 409 `name_taken` in both. A
  deleted custom exercise keeps its name in the plan and the editor.
- No page or API answer has `namePl`. The prompts have only English preset names (code and test).
- In English, the HTML of `/history` is the same as on `master`, and `/workouts/new` differs only in the remaining
  recovery milliseconds. One intended difference: the search in English also ignores diacritics in custom names.

### Commands (Node 22.14.0)

| Command            | Result                             |
| ------------------ | ---------------------------------- |
| `pnpm test:node`   | 299 passed                         |
| `pnpm test:ui`     | 166 passed                         |
| `pnpm lint`        | passed                             |
| `pnpm build`       | passed                             |
| `supabase test db` | 427 passed                         |
| `pnpm test:e2e`    | 67 passed                          |
| `pnpm astro check` | 23 errors, the same 23 as `master` |

### Performance (local preview, median of 60 requests, `master` → this change)

| Page             | Language | HTML gzip (B) | Browser JS gzip (B) | Calls | Time (ms)   |
| ---------------- | -------- | ------------- | ------------------- | ----- | ----------- |
| `/workouts/new`  | en       | 17916 → 17915 | 124773 → 124893     | 6 → 6 | 33.2 → 33.9 |
| `/workouts/new`  | pl       | 18247 → 19465 | 124773 → 124893     | 6 → 6 | 36.1 → 36.8 |
| `/dashboard`     | en       | 7400 → 7398   | 93904 → 93995       | 2 → 2 | 26.9 → 26.5 |
| `/dashboard`     | pl       | 7496 → 7578   | 93904 → 93995       | 2 → 2 | 26.5 → 26.9 |
| `/history`       | en       | 12207 → 12208 | 97661 → 97752       | 4 → 4 | 30.3 → 30.4 |
| `/history`       | pl       | 12524 → 12685 | 97661 → 97752       | 4 → 4 | 31.5 → 31.7 |
| `/workouts/edit` | en       | 16060 → 16060 | 122631 → 122752     | 4 → 4 | 32.2 → 32.1 |
| `/workouts/edit` | pl       | 16465 → 17699 | 122631 → 122752     | 4 → 4 | 32.6 → 33.7 |

Calls are requests to local Supabase, with the Auth call.

### Layout

Chromium at 360x720 and 1280x720, in Polish and English: dashboard, history with details, editor, builder, search,
draft, replace flow, AI draft, and save dialog. Conflict dialog in Polish at both sizes. "Load more" and the create
dialog in Polish at 360x720. No horizontal overflow, no clipped name, no English preset name in Polish, and no Polish
one in English. The only console errors were the 409 answers that the test caused.

### Not checked

- A real AI provider call. The AI draft used a mocked answer.
- The production migration and its order before the Worker release.
- Browsers other than Chromium.
