# Polish and English Interface Implementation Plan

## Overview

The user can use the full interface in Polish or English. The account stores the choice. Visitors without a choice get
the browser language. This plan delivers roadmap slice S-12 (US-08, FR-023, FR-024, FR-025). Polish names for preset
exercises belong to S-13.

## Current State Analysis

- Text is inside the components. A test run of a lint rule on 2027-01-01 found 290 places in `src/components`,
  `src/pages`, and `src/layouts`: 202 JSX texts and 88 attribute texts. More text is in message tables and helper
  functions, for example `src/components/workouts/WorkoutBuilder.tsx:88` and `src/lib/toast-notifications.ts:14`.
- The workout, history, and exercise APIs return only a `code` and a `requestId` (`src/lib/workout-api.ts:55`). The
  components select the text. These APIs need no change.
- Sign-in and sign-up are different. They put the English Supabase message in the URL, and the page shows it
  (`src/pages/api/auth/signin.ts:17`, `src/pages/api/auth/signup.ts:18`).
- The middleware gets the user from the Auth server on each protected request (`src/middleware.ts:60`).
  `/workouts/new` already uses all 6 calls that can run at the same time (`src/lib/page-reads.ts:14`).
- `src/pages/index.astro` is a static file and is the same for every visitor.
- The configuration warning is in Polish only (`src/lib/config-status.ts:15`, `src/layouts/Layout.astro:36`).

## Desired End State

- A user selects Polish or English on the account page. All later pages, messages, dates, and labels use this language,
  also on another device.
- The sign-in and sign-up pages and the landing page follow the last choice on the device, and then the browser language.
- Preset exercise names stay in English until S-13. Custom exercise names never change.
- A new untranslated text in a component makes `pnpm lint` fail. A missing Polish entry makes `pnpm test:node` fail.

### Key Discoveries:

- The Supabase Auth user can hold the setting in `user_metadata`. A test on local Supabase confirmed that
  `auth.updateUser({ data: { language: "pl" } })` keeps the other metadata, keeps the session, and is visible to a
  second signed-in device and to a new sign-in. It needs no table, no migration, and no extra read on a page.
- Supabase Auth errors have a stable `code`: `invalid_credentials`, `user_already_exists`, `weak_password`, and
  `validation_failed` were seen on local Supabase.
- `pnpm lint` and `pnpm build` do not report ordinary TypeScript errors, and CI does not run `astro check`. So a type
  alone cannot prove that the Polish text is complete. A Node test must do it.
- `react/jsx-no-literals` from the installed `eslint-plugin-react` also works on `.astro` files. It has no option for
  attributes, so a `no-restricted-syntax` selector covers them.
- `src/lib/left-completion.tsx:16` identifies a notification by its English message. This fails with two languages.

## What We're NOT Doing

- No Polish names for preset exercises, no search by Polish exercise name, and no change to sort order or duplicate
  checks of exercises (S-13).
- No translation of custom exercise names, AI prompts, server logs, or documentation.
- No third language and no i18n library.
- No language prefix in the URL of signed-in pages. Only the static landing page gets `/pl/`.
- No new screenshots on the landing page. They would still show English exercise names before S-13.
- No language control on the sign-in and sign-up pages.
- No new table for account settings.

## Implementation Approach

Keep the text in typed TypeScript modules, one file per area and language. English defines the shape, and Polish must
match it. Text with a value is a function, so each language controls its word order and plural form. The server selects
the language once per request in the middleware and passes it to layouts and islands.

Order of the sources for a signed-in page: account setting, device cookie, `Accept-Language`, English. Pages without a
user start at the device cookie.

### Polish vocabulary

Use the informal second person ("Twój trening", "Zapisz"). Use these terms everywhere:

| English         | Polish           | English         | Polish               |
| --------------- | ---------------- | --------------- | -------------------- |
| workout         | trening          | planned workout | zaplanowany trening  |
| exercise        | ćwiczenie        | set / rep       | seria / powtórzenie  |
| workout builder | kreator treningu | draft           | szkic                |
| history         | historia         | mark done       | oznacz jako wykonany |
| replace         | wymień           | recovery        | regeneracja          |
| don't recommend | nie polecaj      | equipment       | sprzęt               |

| Muscle code   | Polish              | Muscle code  | Polish          |
| ------------- | ------------------- | ------------ | --------------- |
| `chest`       | Klatka piersiowa    | `triceps`    | Triceps         |
| `lats`        | Najszersze grzbietu | `forearms`   | Przedramiona    |
| `upper_back`  | Górna część pleców  | `quads`      | Czworogłowe uda |
| `lower_back`  | Dolna część pleców  | `hamstrings` | Dwugłowe uda    |
| `front_delts` | Barki – przód       | `glutes`     | Pośladki        |
| `side_delts`  | Barki – bok         | `calves`     | Łydki           |
| `rear_delts`  | Barki – tył         | `adductors`  | Przywodziciele  |
| `biceps`      | Biceps              | `core`       | Brzuch i tułów  |

Equipment: `barbell` Sztanga, `dumbbell` Hantle, `cable` Wyciąg, `machine` Maszyna, `bodyweight` Masa ciała,
`kettlebell` Kettlebell, `resistance_band` Guma oporowa.

## Critical Implementation Details

- **Timing & lifecycle** — The middleware also runs when Astro builds the static landing page. It must not read cookies
  or headers there (`context.isPrerendered`). The landing page gives its language to `Layout` explicitly.
- **State sequencing** — The server and the browser must render an island in the same language. Each island gets
  `locale` as a prop. Do not read the language from `document` or `navigator` during rendering, because this causes a
  hydration error.
- **Security** — A user can write any value to `user_metadata` through the public Auth API. Accept only `pl` and `en`,
  and use the value only to select text.

## Phase 1: Language Core and Account Setting

### Overview

The user can save a language on the account page. The account page, the navigation, and all toast messages use it.

### Changes Required:

#### 1. Language rules

**File**: `src/lib/i18n/locale.ts`, `src/lib/i18n/locale.test.ts`

**Intent**: Define the two languages and select one from the available sources.

**Contract**: Exports `LOCALES` (`["en", "pl"]`), `Locale`, `isLocale(value: unknown)`, `LANGUAGE_COOKIE`
(`ptp-language`), and `resolveLocale({ account, cookie, acceptLanguage }): Locale`. Invalid values count as missing. For
`Accept-Language`, the supported language with the highest quality wins: `de, pl;q=0.8, en;q=0.5` gives `pl`, `de` gives
`en`, `pl-PL` gives `pl`, and a language with `q=0` is not selected.

#### 2. Messages and formats

**File**: `src/lib/i18n/messages/{en,pl}/<area>.ts`, `src/lib/i18n/format.ts`, `src/lib/i18n/messages.test.ts`

**Intent**: Hold the text by area (`common`, `navigation`, `account`, `notifications`, and later `auth`, `workouts`,
`history`, `landing`), so that an island loads only the areas that it uses.

**Contract**: The English object of an area defines its type, and the Polish object uses `satisfies` with this type.
Modules use relative imports with `.ts`, because Node runs the tests without a build. `format.ts` exports plural
selection with `Intl.PluralRules` (Polish needs `one`, `few`, and `many`) and date formats. The Node test compares all
areas: same keys, same value kinds, same parameter count, and no empty text. It also checks the plurals 1, 2, 5, 12, 22,
and 25 in Polish. `common` holds the labels of all muscle codes, muscle categories, roles, and equipment values.

#### 3. React access

**File**: `src/components/i18n.tsx`

**Intent**: Give nested components the language without a prop on each level.

**Contract**: Exports `LocaleProvider` and `useLocale()`. The context default is `en`, so tests of single components stay
short. Every component with a `client:` directive has a required `locale` prop and renders the provider.

#### 4. Request language

**File**: `src/middleware.ts`, `src/env.d.ts`, `src/middleware.test.ts`, `src/layouts/Layout.astro`

**Intent**: Select the language once per request and set the correct `lang` on the page.

**Contract**: `App.Locals` gets `locale: Locale`. The account value comes from `user.user_metadata.language`. Tests prove
that the account wins over the cookie, that an invalid account value is ignored, and that the number of Auth calls does
not change. `Layout` accepts an optional `locale` and uses `Astro.locals.locale` otherwise.

#### 5. Save endpoint and control

**File**: `src/pages/api/account/language.ts`, `src/lib/account-language.ts`, `src/components/account/LanguageForm.astro`,
`src/pages/account.astro`

**Intent**: Let the user select and save the language.

**Contract**: `POST /api/account/language` with one form field `language`. It follows
`src/pages/api/account/ai-key.ts`: session check, same-origin check, validation with the project's existing parser
style, and a 303 redirect to `/account`. It calls `auth.updateUser` with only the `language` key. After success it sets
the `ptp-language` cookie (path `/`, one year, `SameSite=Lax`, `Secure` on HTTPS, readable by scripts) and the toast
status `language-saved`. A failed save changes no cookie and shows an error. The form is an Astro form with two radio
buttons, "Polski" and "English". Each name stays in its own language and has a `lang` attribute.

#### 6. Account, navigation, and notifications

**File**: `src/pages/account.astro`, `src/components/account/AiKeyForm.tsx`, `src/layouts/AuthenticatedLayout.astro`,
`src/components/SidebarNavigation.tsx`, `src/components/MobileNavigation.tsx`, `src/components/StatusToast.tsx`,
`src/lib/toast-notifications.ts`, `src/lib/left-completion.tsx`, `src/lib/config-status.ts`

**Intent**: Translate everything that is visible on the account page.

**Contract**: `getToastNotification(status, locale)` returns the text and the `status`. `left-completion.tsx` compares the
`status` and not the message, and it gets the language from `StatusToast`. `config-status.ts` returns keys and the
documentation URL, and the layout selects the text. `src/components/Topbar.astro` has no import, so delete it.

#### 7. Lint gate

**File**: `eslint.config.js`

**Intent**: Stop new untranslated text.

**Contract**: Add `react/jsx-no-literals` with `noStrings` and `ignoreProps`, and a `no-restricted-syntax` selector for
letters in `aria-label`, `title`, `placeholder`, `alt`, `label`, `pendingText`, and `retryLabel`. Product names and
symbols are allowed. Tests are excluded. Start with the files of this phase. Each later phase adds its files.

### Success Criteria:

#### Automated Verification:

- Language, message, and plural tests pass: `pnpm test:node`
- Middleware and UI tests pass: `pnpm test:ui`
- Type check reports no new errors: `pnpm astro check`
- Lint and build pass: `pnpm lint` and `pnpm build`
- A new browser test saves Polish, sees the account page in Polish, and sees it in a second browser context after
  sign-in: `pnpm test:e2e`

#### Manual Verification:

- The language control is easy to find and use at 360x720 and 1280x720, with touch and keyboard
- The Polish text of the account page, navigation, and notifications reads naturally

**Implementation Note**: After this phase and its automated checks, wait for the manual confirmation before the next
phase.

---

## Phase 2: Sign-in and Sign-up

### Overview

The pages for visitors use the device choice or the browser language. Errors from the server are in the same language.

### Changes Required:

#### 1. Error codes in the URL

**File**: `src/pages/api/auth/signin.ts`, `src/pages/api/auth/signup.ts`, `src/lib/auth-errors.ts`,
`src/lib/auth-errors.test.ts`

**Intent**: Send a known code to the page and not a sentence. This also stops a link from showing any text on the page.

**Contract**: `toAuthErrorCode(error)` maps the Supabase codes `invalid_credentials`, `user_already_exists`,
`email_exists`, `weak_password`, `validation_failed`, `email_address_invalid`, and `over_request_rate_limit` to our own
codes. Other errors become `unknown`. Our own cases are `not_configured` and `signup_unavailable`. The pages show a
general message for a value that is not in the list.

#### 2. Pages and forms

**File**: `src/pages/auth/signin.astro`, `src/pages/auth/signup.astro`, `src/layouts/AuthEntryLayout.astro`,
`src/components/auth/*.tsx`

**Intent**: Translate all labels, hints, and validation messages.

**Contract**: `SignInForm` and `SignUpForm` get the `locale` prop. The "more characters needed" hint uses the plural
function.

#### 3. Cookie after sign-in

**File**: `src/pages/api/auth/signin.ts`

**Intent**: Remember the account language on a new device, so that the sign-in and landing pages use it after sign-out.

**Contract**: After a successful sign-in, set `ptp-language` only if the account has a valid setting. Sign-up does not
save a language to the account, because the user made no account choice.

### Success Criteria:

#### Automated Verification:

- Error code tests pass: `pnpm test:node`
- Form tests pass in both languages: `pnpm test:ui`
- Lint and build pass: `pnpm lint` and `pnpm build`
- Browser tests with the locale `pl-PL` cover a validation error, a wrong password, and sign-up, and the current English
  tests still pass: `pnpm test:e2e`

#### Manual Verification:

- The Polish sign-in and sign-up pages read naturally and fit at 360x720

---

## Phase 3: Dashboard, Builder, and Editor

### Overview

All planning screens use the selected language. This is the largest phase.

### Changes Required:

#### 1. Planning screens

**File**: `src/pages/dashboard.astro`, `src/pages/workouts/new.astro`, `src/pages/workouts/edit.astro`, and the builder,
editor, draft, catalogue, custom exercise, summary, and dialog components in `src/components/workouts/`

**Intent**: Move all text to the `workouts` area.

**Contract**: The message tables by error code move to the messages and keep their `Record<Code, string>` types. State
holds a code or a key where it holds an English sentence today. Use one full sentence per case. Do not join translated
parts, for example in "Permanently delete this {origin}?".

#### 2. Helpers that return text

**File**: `src/lib/ai-workout-planner-state.ts`, `src/lib/recovery-aware-catalogue.ts`, and their tests

**Intent**: Keep the logic free of text.

**Contract**: `getAiButtonState` returns a label key and its count. `getGenerationFailureHeadline` and the sort labels
move to the messages.

#### 3. Muscle and equipment labels

**File**: `src/components/workouts/WorkoutCatalogueFilters.tsx`, `WorkoutCatalogueExerciseCard.tsx`,
`CustomExerciseDialog.tsx`, `WorkoutDraftEditor.tsx`

**Intent**: Show labels from the code and not from the database name.

**Contract**: One shared label function replaces the copies of `formatLabel`. An unknown muscle code shows the database
name. Muscle options sort by the shown label with `localeCompare(label, locale)`. Filter values in the URL stay codes.

### Success Criteria:

#### Automated Verification:

- Planner and catalogue tests pass: `pnpm test:node`
- UI tests pass, with one Polish test for the builder, the editor, and the plan summary: `pnpm test:ui`
- Lint and build pass: `pnpm lint` and `pnpm build`
- A Polish browser test builds, saves, edits, and completes a workout without console errors: `pnpm test:e2e`

#### Manual Verification:

- Longer Polish labels do not break the builder, dialogs, and toasts at 360x720 and 1280x720
- The Polish planning and AI messages read naturally, and the muscle names are the names that lifters use

---

## Phase 4: History

### Overview

The history page, its filters, and its dates use the selected language.

### Changes Required:

#### 1. History screen

**File**: `src/pages/history.astro`, `src/components/workouts/WorkoutHistory.tsx`,
`src/components/workouts/WorkoutHistoryEntry.tsx`

**Intent**: Translate the text, and format dates and counts by language.

**Contract**: The fixed `en-US` format in `WorkoutHistoryEntry.tsx:22` takes the language and keeps its time zone and
fields. Failures in state hold a key. Muscle options use the shared labels and sort from Phase 3. Date filters keep their
UTC rules.

### Success Criteria:

#### Automated Verification:

- History tests pass: `pnpm test:node` and `pnpm test:ui`
- Lint and build pass: `pnpm lint` and `pnpm build`
- A Polish browser test filters the history and opens an entry without console errors: `pnpm test:e2e`

#### Manual Verification:

- Dates, counts, and filter labels are correct in Polish for 1, 2, and 5 workouts

---

## Phase 5: Landing Page

### Overview

The landing page has an English and a Polish static file.

### Changes Required:

#### 1. Two static pages

**File**: `src/pages/index.astro`, `src/pages/pl/index.astro`, `src/components/Welcome.astro`,
`src/layouts/Layout.astro`

**Intent**: Serve both versions without a Worker run.

**Contract**: `/` is English and `/pl/` is Polish. Both have `prerender = true` and give `locale` to `Layout` and
`Welcome`. Both have the title "Perfect Training Planner", a translated description, and a visible link to the other
language.

#### 2. Language selection in the browser

**File**: `src/pages/index.astro`, `src/components/Welcome.astro`

**Intent**: Send a visitor from `/` to the correct version.

**Contract**: A small inline script in the head of `/` only opens `/pl/` with `location.replace` when the device cookie is
`pl`, or when no cookie exists and the first supported language in `navigator.languages` is Polish. It keeps the query
and the hash. `/pl/` never redirects, so a loop is not possible. The language link writes the cookie and loads the full
page. Without JavaScript the link still works.

#### 3. Links to the landing page

**File**: `src/components/SidebarNavigation.tsx`, `src/pages/api/auth/signout.ts`

**Intent**: Open the correct version directly.

**Contract**: The product link and the redirect after sign-out use `/` or `/pl/` by language.

### Success Criteria:

#### Automated Verification:

- The build makes both static files, and lint passes: `pnpm build` and `pnpm lint`
- Browser tests cover a Polish browser, an English browser, the saved choice, and both links. The test that both
  visitors get the same file still passes: `pnpm test:e2e`

#### Manual Verification:

- The Polish headings fit at 360x720, 1023x800, and 1280x720
- The Polish landing page text reads naturally

---

## Phase 6: Full Gate and Documentation

### Overview

The checks cover the complete source, and the documents describe the rules.

### Changes Required:

#### 1. Complete lint gate

**File**: `eslint.config.js`

**Intent**: Apply the text rules to all components, pages, and layouts.

**Contract**: Replace the file list with `src/components/**/*.tsx` and `src/**/*.astro`, without tests. Search message
tables and `toast` calls by hand, because the rules do not see them.

#### 2. Documentation

**File**: `AGENTS.md`, `docs/reference/contract-surfaces.md`, `context/foundation/prd.md`

**Intent**: Tell later contributors where text goes and how the language is selected.

**Contract**: `AGENTS.md` gets the rule for new text and the test that checks it. The contract registry gets
`user_metadata.language`, the cookie, and the order of the sources.

### Success Criteria:

#### Automated Verification:

- All checks pass: `pnpm lint`, `pnpm test:node`, `pnpm test:ui`, `pnpm build`, and `pnpm test:e2e`
- A search finds no fixed date language and no English message table outside `src/lib/i18n`

#### Manual Verification:

- A full Polish session and a full English session show no text in the other language, except exercise names
- The size increase of the JavaScript for `/workouts/new` is recorded in the review and is accepted

---

## Testing Strategy

### Unit Tests:

- Language selection, invalid values, quality values, and missing headers
- Same message shape in both languages, and Polish plurals
- Auth error codes, and notification status in place of message comparison

### Integration Tests:

- The current UI and browser tests stay in English and prove that English text did not change
- New Polish browser tests cover the account, sign-in, planning, history, and landing page
- Each Polish browser test fails on a console error, because a wrong language on one side causes a hydration error

### Manual Testing Steps:

1. Save Polish on one device. Sign in on a second device and check the language.
2. Sign out. Check the sign-in page and the landing page.
3. Change back to English. Use Back and Forward and check that no old Polish page appears.

## Performance Considerations

The language needs no new request. Each island loads the text of its areas in both languages. This is simple, and the
browser can keep the file. Measure the change for `/workouts/new` in Phase 6. If it is more than 15 KB with gzip, split
the areas before release.

## Migration Notes

There is no database change. Current users have no setting, so they get the browser language. A user with a Polish browser
sees Polish after the release and can select English. To go back, deploy the previous version. It ignores the stored
value and the cookie.

## References

- Requirements: `context/foundation/prd.md` (US-08, FR-023, FR-024, FR-025)
- Roadmap: `context/foundation/roadmap.md` (S-12)
- Similar endpoint: `src/pages/api/account/ai-key.ts`

## Deviations

- The middleware writes the `ptp-language` cookie when the account value differs from it. The sign-in endpoint does not
  write it. This covers every signed-in page, and the sign-out needs no extra Auth call.
- `/dashboard` has its own message area, `plan`, so it does not load the text of the builder.
- `formatNumber` and the muscle category labels do not exist, because no screen uses them.
- `test:node` includes `src/lib/i18n/*.test.ts`. Without this, the message tests did not run.
- The header of the plan card wraps, so the longer Polish buttons go below the title.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Language Core and Account Setting

#### Automated

- [x] 1.1 Language, message, and plural tests pass: `pnpm test:node` — 2abdb62
- [x] 1.2 Middleware and UI tests pass: `pnpm test:ui` — 2abdb62
- [x] 1.3 Type check reports no new errors: `pnpm astro check` — 2abdb62
- [x] 1.4 Lint and build pass: `pnpm lint` and `pnpm build` — 2abdb62
- [x] 1.5 A new browser test saves Polish, sees the account page in Polish, and sees it in a second browser context after sign-in: `pnpm test:e2e` — 2abdb62

#### Manual

- [ ] 1.6 The language control is easy to find and use at 360x720 and 1280x720, with touch and keyboard
- [ ] 1.7 The Polish text of the account page, navigation, and notifications reads naturally

### Phase 2: Sign-in and Sign-up

#### Automated

- [x] 2.1 Error code tests pass: `pnpm test:node` — 6255dea
- [x] 2.2 Form tests pass in both languages: `pnpm test:ui` — 6255dea
- [x] 2.3 Lint and build pass: `pnpm lint` and `pnpm build` — 6255dea
- [x] 2.4 Browser tests with the locale `pl-PL` cover a validation error, a wrong password, and sign-up, and the current English tests still pass: `pnpm test:e2e` — 6255dea

#### Manual

- [ ] 2.5 The Polish sign-in and sign-up pages read naturally and fit at 360x720

### Phase 3: Dashboard, Builder, and Editor

#### Automated

- [x] 3.1 Planner and catalogue tests pass: `pnpm test:node` — dd5769d
- [x] 3.2 UI tests pass, with one Polish test for the builder, the editor, and the plan summary: `pnpm test:ui` — dd5769d
- [x] 3.3 Lint and build pass: `pnpm lint` and `pnpm build` — dd5769d
- [x] 3.4 A Polish browser test builds, saves, edits, and completes a workout without console errors: `pnpm test:e2e` — dd5769d

#### Manual

- [ ] 3.5 Longer Polish labels do not break the builder, dialogs, and toasts at 360x720 and 1280x720
- [ ] 3.6 The Polish planning and AI messages read naturally, and the muscle names are the names that lifters use

### Phase 4: History

#### Automated

- [x] 4.1 History tests pass: `pnpm test:node` and `pnpm test:ui` — 06d0c52
- [x] 4.2 Lint and build pass: `pnpm lint` and `pnpm build` — 06d0c52
- [x] 4.3 A Polish browser test filters the history and opens an entry without console errors: `pnpm test:e2e` — 06d0c52

#### Manual

- [ ] 4.4 Dates, counts, and filter labels are correct in Polish for 1, 2, and 5 workouts

### Phase 5: Landing Page

#### Automated

- [x] 5.1 The build makes both static files, and lint passes: `pnpm build` and `pnpm lint` — 49d893f
- [x] 5.2 Browser tests cover a Polish browser, an English browser, the saved choice, and both links. The test that both visitors get the same file still passes: `pnpm test:e2e` — 49d893f

#### Manual

- [ ] 5.3 The Polish headings fit at 360x720, 1023x800, and 1280x720
- [ ] 5.4 The Polish landing page text reads naturally

### Phase 6: Full Gate and Documentation

#### Automated

- [x] 6.1 All checks pass: `pnpm lint`, `pnpm test:node`, `pnpm test:ui`, `pnpm build`, and `pnpm test:e2e` — 77a844d
- [x] 6.2 A search finds no fixed date language and no English message table outside `src/lib/i18n` — 77a844d

#### Manual

- [ ] 6.3 A full Polish session and a full English session show no text in the other language, except exercise names
- [ ] 6.4 The size increase of the JavaScript for `/workouts/new` is recorded in the review and is accepted
