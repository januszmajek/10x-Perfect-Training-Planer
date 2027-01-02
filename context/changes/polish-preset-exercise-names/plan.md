# Polish Preset Exercise Names Implementation Plan

## Overview

Preset exercises get a Polish name in the database. Every screen shows and searches the name in the selected language
(S-13, US-09, FR-026). Custom exercise names do not change, and the AI provider still gets the English names.

## Current State Analysis

- `public.exercises.name` holds the English name of 58 presets and the user's own name of each custom exercise.
- Signed-in pages and two API routes read names: the catalogue, the planned workout, and the history.
- The middleware starts the page reads before the Auth server returns the user (`src/lib/page-reads.ts`). The account
  language is not known at that time.
- `filterCatalogue` searches only `exercise.name`. The database gives the catalogue in name order.
- The create and update functions for custom exercises reject the name of a preset, but they know only English names.

## Desired End State

A user with Polish sees only Polish preset names, in Polish alphabetical order. The search finds a preset by its Polish or
English name. A user with English sees the same names, order, and search results as today.

### Key Discoveries:

- `Astro.locals.locale` and `context.locals.locale` are final when a page or an API route runs, so the server can select the
  name there. The islands then get one `name`, as today.
- `src/lib/workout-history-client.ts` rejects a history exercise with an unknown key. The browser payload must keep its shape.
- `src/lib/ai-workout-prompt.ts` copies named fields from the catalogue, so a new field does not reach the AI provider.
- AI proposals return IDs. The builder gets each name from its catalogue, so a proposal needs no separate change.
- `addToCatalogue` in `src/components/hooks/useWorkoutCatalogue.ts` sorts with the browser language, not the app language.
- Two pgTAP files insert presets: `find_completed_workouts.test.sql` and `catalogue.test.sql`.

## What We're NOT Doing

- No translation of custom exercise names, and no Polish names in the AI prompt.
- No change to the URL, the saved workouts, the recovery rules, or the exercise IDs and slugs.
- No search by Polish names when the app language is English.
- No English name next to the Polish name on the screen.
- No rename of a custom exercise that already has the Polish name of a preset.
- No new screenshots on the landing page.

## Implementation Approach

The database stores `name_pl`. The server reads both names, and one module replaces the name after the language is known.
The browser gets the selected name. Only a Polish catalogue also carries the English name, for the search.

## Critical Implementation Details

- **Release order:** the new Worker reads `name_pl` and fails without it. Apply the migration to production before the new
  Worker is live. The old Worker works with the new schema.
- **State sequencing:** do not select the name inside the loaders. They can run before the language is known.

## Polish names

| Slug                                  | English name                        | Polish name                                    |
| ------------------------------------- | ----------------------------------- | ---------------------------------------------- |
| `barbell-bench-press`                 | Barbell Bench Press                 | Wyciskanie sztangi na ławce poziomej           |
| `incline-dumbbell-press`              | Incline Dumbbell Press              | Wyciskanie hantli na ławce skośnej             |
| `cable-chest-fly`                     | Cable Chest Fly                     | Rozpiętki na wyciągu                           |
| `push-up`                             | Push-Up                             | Pompki                                         |
| `machine-chest-press`                 | Machine Chest Press                 | Wyciskanie na maszynie siedząc                 |
| `parallel-bar-dip`                    | Parallel Bar Dip                    | Pompki na poręczach                            |
| `pull-up`                             | Pull-Up                             | Podciąganie nachwytem                          |
| `lat-pulldown`                        | Lat Pulldown                        | Ściąganie drążka wyciągu górnego               |
| `one-arm-dumbbell-row`                | One-Arm Dumbbell Row                | Wiosłowanie hantlem jednorącz                  |
| `straight-arm-pulldown`               | Straight-Arm Pulldown               | Przenoszenie drążka wyciągu na prostych rękach |
| `seated-cable-row`                    | Seated Cable Row                    | Przyciąganie uchwytu wyciągu dolnego siedząc   |
| `chest-supported-dumbbell-row`        | Chest-Supported Dumbbell Row        | Wiosłowanie hantlami w podporze na ławce       |
| `barbell-bent-over-row`               | Barbell Bent-Over Row               | Wiosłowanie sztangą w opadzie                  |
| `inverted-row`                        | Inverted Row                        | Wiosłowanie odwrócone                          |
| `conventional-deadlift`               | Conventional Deadlift               | Martwy ciąg klasyczny                          |
| `romanian-deadlift`                   | Romanian Deadlift                   | Martwy ciąg rumuński                           |
| `back-extension`                      | Back Extension                      | Prostowanie tułowia na ławce rzymskiej         |
| `overhead-barbell-press`              | Overhead Barbell Press              | Wyciskanie sztangi nad głowę                   |
| `seated-dumbbell-shoulder-press`      | Seated Dumbbell Shoulder Press      | Wyciskanie hantli nad głowę siedząc            |
| `landmine-press`                      | Landmine Press                      | Wyciskanie półsztangi                          |
| `dumbbell-lateral-raise`              | Dumbbell Lateral Raise              | Unoszenie hantli bokiem                        |
| `cable-lateral-raise`                 | Cable Lateral Raise                 | Unoszenie ramienia bokiem na wyciągu           |
| `machine-lateral-raise`               | Machine Lateral Raise               | Unoszenie ramion bokiem na maszynie            |
| `reverse-pec-deck`                    | Reverse Pec Deck                    | Odwrotne rozpiętki na maszynie                 |
| `face-pull`                           | Face Pull                           | Przyciąganie liny wyciągu do twarzy            |
| `bent-over-dumbbell-reverse-fly`      | Bent-Over Dumbbell Reverse Fly      | Odwrotne rozpiętki z hantlami w opadzie        |
| `barbell-curl`                        | Barbell Curl                        | Uginanie ramion ze sztangą                     |
| `incline-dumbbell-curl`               | Incline Dumbbell Curl               | Uginanie ramion z hantlami na ławce skośnej    |
| `cable-curl`                          | Cable Curl                          | Uginanie ramion na wyciągu                     |
| `hammer-curl`                         | Hammer Curl                         | Uginanie ramion z hantlami chwytem młotkowym   |
| `cable-triceps-pushdown`              | Cable Triceps Pushdown              | Prostowanie ramion na wyciągu                  |
| `overhead-dumbbell-triceps-extension` | Overhead Dumbbell Triceps Extension | Wyciskanie francuskie hantla nad głową         |
| `close-grip-bench-press`              | Close-Grip Bench Press              | Wyciskanie sztangi wąskim chwytem              |
| `wrist-curl`                          | Wrist Curl                          | Uginanie nadgarstków                           |
| `reverse-wrist-curl`                  | Reverse Wrist Curl                  | Odwrotne uginanie nadgarstków                  |
| `farmers-carry`                       | Farmer's Carry                      | Spacer farmera                                 |
| `back-squat`                          | Back Squat                          | Przysiad ze sztangą na plecach                 |
| `front-squat`                         | Front Squat                         | Przysiad ze sztangą z przodu                   |
| `leg-press`                           | Leg Press                           | Wypychanie ciężaru na suwnicy                  |
| `leg-extension`                       | Leg Extension                       | Prostowanie nóg na maszynie                    |
| `bulgarian-split-squat`               | Bulgarian Split Squat               | Przysiad bułgarski                             |
| `lying-leg-curl`                      | Lying Leg Curl                      | Uginanie nóg leżąc                             |
| `seated-leg-curl`                     | Seated Leg Curl                     | Uginanie nóg siedząc                           |
| `barbell-hip-thrust`                  | Barbell Hip Thrust                  | Hip thrust ze sztangą                          |
| `cable-pull-through`                  | Cable Pull-Through                  | Przeciąganie liny wyciągu między nogami        |
| `standing-calf-raise`                 | Standing Calf Raise                 | Wspięcia na palce stojąc                       |
| `seated-calf-raise`                   | Seated Calf Raise                   | Wspięcia na palce siedząc                      |
| `leg-press-calf-raise`                | Leg Press Calf Raise                | Wspięcia na palce na suwnicy                   |
| `machine-hip-adduction`               | Machine Hip Adduction               | Przywodzenie nóg na maszynie                   |
| `copenhagen-plank`                    | Copenhagen Plank                    | Plank kopenhaski                               |
| `sumo-deadlift`                       | Sumo Deadlift                       | Martwy ciąg sumo                               |
| `plank`                               | Plank                               | Plank                                          |
| `dead-bug`                            | Dead Bug                            | Martwy robak                                   |
| `hanging-knee-raise`                  | Hanging Knee Raise                  | Unoszenie kolan w zwisie                       |
| `ab-wheel-rollout`                    | Ab Wheel Rollout                    | Wyjazdy z kółkiem                              |
| `cable-crunch`                        | Cable Crunch                        | Spięcia brzucha na wyciągu                     |
| `kettlebell-swing`                    | Kettlebell Swing                    | Wymachy z kettlebell                           |
| `resistance-band-pull-apart`          | Resistance Band Pull-Apart          | Rozciąganie gumy na boki                       |

## Phase 1: Names in the database

### Overview

Each preset has a Polish name, and custom exercises cannot take it.

### Changes Required:

#### 1. Migration

**File**: `supabase/migrations/20270102100000_add_polish_preset_exercise_names.sql`

**Intent**: Store the names from the table above and keep them complete and unique.

**Contract**: Nullable `text` column `exercises.name_pl`, filled by slug. A check requires it for a preset and forbids it
for a custom exercise. A second check gives it the length and spacing rules of a custom name. A unique index covers
`lower(name_pl)`. The RLS policies and grants do not change.

#### 2. Name check of custom exercises

**File**: the same migration

**Intent**: Reject a new custom name that equals the Polish name of a preset, without regard to letter case.

**Contract**: Replace the two private functions `create_custom_exercise_for_current_user` and
`update_custom_exercise_for_current_user` with the same signatures, grants, and `CE001`. In the update function, the
Polish check applies only when the name changes, so the owner of an older exercise can still edit its muscles.

#### 3. Tests, types, and contract

**Files**: `supabase/tests/database/catalogue.test.sql`, `custom_exercises.test.sql`, `find_completed_workouts.test.sql`,
`src/types/database.types.ts`, `docs/reference/contract-surfaces.md`

**Intent**: Test the constraints and the name check, generate the types, and record the contract.

**Contract**: The tests cover: 58 presets with a name, uniqueness, a preset without a name, a custom exercise with a
`name_pl`, a create and a rename to a Polish preset name (also with Polish capital letters), and an edit that keeps an
older equal name.

### Success Criteria:

#### Automated Verification:

- `pnpm db:reset` applies all migrations
- Database tests pass: `pnpm exec supabase test db --local supabase/tests/database`
- The generated types match `src/types/database.types.ts`

#### Manual Verification:

- The user confirms that the 58 Polish names are the names that lifters use

---

## Phase 2: Names on the screen

### Overview

Pages, API routes, search, and order use the selected language.

### Changes Required:

#### 1. Selection of the name

**Files**: `src/lib/exercise-names.ts` (new) with a Node test, `src/lib/planned-workouts.ts`, `src/lib/workout-history.ts`

**Intent**: Read `name_pl` with `name`, and replace the name in one place for the catalogue, the plan, and the history.

**Contract**: Pure functions take a locale and the loaded data. For Polish, `name` becomes `name_pl` when it is not null.
The Polish catalogue is sorted with `localeCompare(…, "pl")`, then by ID, and each preset has `englishName`. For English,
the order does not change. The result has no Polish field for a user of English, and the plan and the history keep their
exact browser shape. The loaders keep the English `name`, because the AI path uses them.

#### 2. Pages and API routes

**Files**: `src/pages/dashboard.astro`, `history.astro`, `workouts/new.astro`, `workouts/edit.astro`,
`src/pages/api/workouts/history.ts`, `src/pages/api/workouts/planned.ts`, `src/lib/custom-exercises.ts`

**Intent**: Apply the selection after the language is known. The custom exercise answers keep their current fields.

**Contract**: Every place that sends a preset name to the browser uses `locals.locale`.

#### 3. Search and order

**Files**: `src/lib/manual-workout-builder.ts`, `src/components/hooks/useWorkoutCatalogue.ts`, and its callers

**Intent**: Find a preset by both names in Polish, and put a new custom exercise in the correct place.

**Contract**: `filterCatalogue` also matches `englishName` when it exists. The search ignores Polish diacritics, so
"sciaganie" finds "Ściąganie". The letter "ł" needs its own rule, because Unicode does not split it. The insert uses the
app language.

#### 4. Tests

**Files**: Node tests, UI tests, `e2e/language.spec.ts`

**Intent**: Prove the behaviour in both languages.

**Contract**: The Polish journey checks the Polish name in the builder, dashboard, editor, history, and "load more" or
filtered history answer. It also searches by Polish name, Polish name without diacritics, and English name. A custom
exercise keeps its name. A test proves that the AI context has the English name and no Polish name.

### Success Criteria:

#### Automated Verification:

- Node tests pass: `pnpm test:node`
- UI tests pass: `pnpm test:ui`
- Browser tests pass: `pnpm test:e2e`
- Lint and build pass: `pnpm lint` and `pnpm build`
- `pnpm astro check` shows no more errors than `master`

#### Manual Verification:

- The longest Polish names fit in the builder, dialogs, dashboard, and history at 360x720 and 1280x720
- A Polish session shows no English preset name, and an English session shows no Polish one

---

## Phase 3: Documentation

### Overview

The rules for later presets are written down.

### Changes Required:

#### 1. Contributor rules

**Files**: `AGENTS.md`, `docs/reference/contract-surfaces.md`, `context/foundation/prd.md`

**Intent**: State that a new preset needs both names, where the name is selected, and that the AI gets English names.

**Contract**: The Languages section of `AGENTS.md`, the exercise section of the contract, and the temporary sentence in
FR-026 about English names.

### Success Criteria:

#### Automated Verification:

- No document says that preset names are only in English

---

## Testing Strategy

The database tests prove that the names are complete. The Node tests prove the selection, search, and order. One browser
journey proves the screens in Polish, and the current English tests prove that English does not change.

### Manual Testing Steps:

1. Select "Polski" on the account page and open the builder.
2. Search for "wyciskanie", "sciaganie", and "face pull".
3. Save a workout, mark it as done, and open the history.
4. Change to English and compare the same workout.

## Performance Considerations

The catalogue answer grows by about 2–3 KB before compression. No page makes a new database call. The sort of 58 names in
the Worker is small.

## Migration Notes

- The user must approve the production migration and release. The merge to `master` starts the Worker release by itself.
- Before the merge, find out how the migration reaches production and make sure that it goes first.
- A Worker rollback is safe. The old code does not read `name_pl`.

## References

- Interface languages: `context/archive/2027-01-01-polish-english-interface/plan.md`
- Name check of custom exercises: `supabase/migrations/20261230140100_store_custom_exercise_movement_pattern.sql`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Names in the database

#### Automated

- [x] 1.1 `pnpm db:reset` applies all migrations — b27dd77
- [x] 1.2 Database tests pass — b27dd77
- [x] 1.3 The generated types match `src/types/database.types.ts` — b27dd77

#### Manual

- [x] 1.4 The user confirms that the 58 Polish names are the names that lifters use — b27dd77

### Phase 2: Names on the screen

#### Automated

- [x] 2.1 Node tests pass — b0934ea
- [x] 2.2 UI tests pass — b0934ea
- [x] 2.3 Browser tests pass — b0934ea
- [x] 2.4 Lint and build pass — b0934ea
- [x] 2.5 `pnpm astro check` shows no more errors than `master` — b0934ea

#### Manual

- [ ] 2.6 The longest Polish names fit at 360x720 and 1280x720
- [ ] 2.7 A Polish session shows no English preset name, and an English session shows no Polish one

### Phase 3: Documentation

#### Automated

- [x] 3.1 No document says that preset names are only in English — 5d35470
