<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Polish and English Interface

- **Plan**: context/changes/polish-english-interface/plan.md
- **Scope**: All 6 phases (`git diff 3b5abee..HEAD`)
- **Date**: 2027-01-01
- **Reviewer model**: claude-opus-5-6
- **Verdict**: APPROVED (round 3: no remarks)
- **Findings**: 0 critical, 1 warning, 5 observations; all fixed, 0 open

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

### F1 — "Usuń" names two different actions on the same exercise

- **Severity**: WARNING
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/i18n/messages/pl/workouts.ts:236 (`delete`) and :263 (`removeExercise`)
- **Detail**: When a custom exercise is in the draft, the page has two icon buttons with the same trash icon and the same
  accessible name, `Usuń <nazwa>`. One deletes the exercise from the account, the other only takes it out of the draft.
  English keeps them apart ("Delete …" and "Remove …"). A screen reader user in Polish cannot tell them apart by name.
  The permanent delete still asks for confirmation, so one wrong click loses no data.
- **Fix**: Name the draft action by its place: `removeExercise: Usuń z treningu: ${name}`, `remove: "Usuń z treningu"`,
  `removeUnknown: "Usuń ćwiczenie z treningu"`. Update the name in `PlanningPolish.test.tsx:68`.
- **Decision**: FIXED — the draft action is now "Usuń z treningu: <nazwa>", with the matching tooltip and fallback; test updated

### F2 — The date preset "All time" has a wrong Polish meaning

- **Severity**: OBSERVATION
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/i18n/messages/pl/history.ts:31
- **Detail**: "Cały czas" means "constantly". It is not a date range next to "Ostatnie 7 dni".
- **Fix**: Use "Cały okres".
- **Decision**: FIXED — "Cały okres"

### F3 — The dashboard buttons break into two rows on a wide screen in Polish

- **Severity**: OBSERVATION
- **Impact**: LOW — quick decision; cosmetic
- **Dimension**: Safety & Quality
- **Location**: src/components/workouts/PlannedWorkoutSummary.tsx:442-451, src/lib/i18n/messages/pl/plan.ts:18-24
- **Detail**: At 1100, 1280, and 1440 px, "Usuń trening" stands alone in a second row and the title "Trening przygotowany
  przez AI" breaks into two lines. English has one row. The card header is 919 px wide. The Polish buttons need 670 px
  (English 593 px), and the title does not fit next to them. Everything stays usable.
- **Fix**: Put the buttons below the title at all widths (remove `sm:flex-row sm:items-start sm:justify-between` from the
  header). With this layout, the title was one line and the buttons one row in the browser. This also moves the English
  buttons. If English must not change, shorten the Polish title and "Oznacz jako wykonany" together: a shorter "Ułóż nowy
  trening" alone did not help.
- **Decision**: FIXED differently — `sm:flex-wrap` on the card header, so the buttons go below the title only when they do not fit

### F4 — Unused text `muscleCategories`

- **Severity**: OBSERVATION
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: src/lib/i18n/messages/en/common.ts:21, src/lib/i18n/messages/pl/common.ts:23
- **Detail**: The plan asked for these labels, but no screen shows a muscle category. A search finds only the two
  definitions. They go to the browser with every island that uses `common`.
- **Fix**: Remove the key from both files, as was done with `formatNumber`.
- **Decision**: FIXED — removed from both files

### F5 — The documents do not match the result in two places

- **Severity**: OBSERVATION
- **Impact**: LOW — quick decision; documentation only
- **Dimension**: Plan Adherence
- **Location**: context/changes/polish-english-interface/plan.md:239 and :423, context/foundation/prd.md:107 and :144
- **Detail**: Phase 6 lists `context/foundation/prd.md` as a file to change, but the diff does not change it. US-08 and
  the heading of FR-023 to FR-026 still say "planned for M-03". The plan also does not record the accepted deviations: the
  cookie write in the middleware, the message area `plan`, and the removed `formatNumber`.
- **Fix**: Add a short "Deviations" note to the plan. Update US-08 in the PRD, or write in the note that the PRD changes
  when M-03 closes.
- **Decision**: FIXED — "Deviations" section in plan.md; US-08 and the FR-023 to FR-026 heading in prd.md say "M-03"

### F6 — The dashboard buttons are on the right below a title on the left (round 2)

- **Severity**: OBSERVATION (optional)
- **Impact**: LOW — quick decision; cosmetic
- **Dimension**: Safety & Quality
- **Location**: src/components/workouts/PlannedWorkoutSummary.tsx:451
- **Detail**: The fix of F3 causes this. At 640 and 768 px, in both languages, the buttons are below the title in two rows
  that end at the right edge, and "Delete workout" stands alone at 768. In Polish from 1024 px, the same buttons start at the
  left edge. Everything is usable.
- **Fix**: Remove `sm:justify-end` from the button row. From 1024 px in English the row is as wide as its buttons, so
  nothing should change there. This was not tried in the browser.
- **Decision**: FIXED — `sm:justify-end` removed from the button row

## Round 2

The uncommitted fixes of F1 to F5 were read and checked in Chromium (production build, both languages).

- **Dashboard card**: AI and manual plan at 360, 640, 768, 1024, 1280, and 1440 px. From 1024 px, each language has a one-line
  title and one row of buttons. At 360 px nothing overflows. The completion state and its undo work at 360 and 1280 px.
- **Draft buttons**: the name is "Usuń z treningu: Machine Chest Press", the tooltip is "Usuń z treningu", and the button
  removes one exercise. English is unchanged.
- **History**: the preset is "Cały okres" and fits.
- There were no console or page errors. `pnpm test:ui` (165) and `pnpm test:node` (293) pass. The end-to-end tests were not
  run again in this round by the reviewer.
- The performance was not measured again, because the fixes only change a few words and one class.

## Round 3

The uncommitted fix of F6 was read and checked in Chromium (production build, manual plan, both languages) at 360, 640, 768,
1024, 1280, and 1440 px. When the buttons are below the title, they start at the left edge. In English from 1024 px, they stay
beside the title in one row, as before. There were no console or page errors. No remarks.

## What was checked without a finding

- **English text**: a script compared all English messages with the source at 3b5abee. No text changed. Only new texts were
  added (language form, sign-up error codes, configuration warning).
- **Polish text**: all message files were read, and the plurals for 1, 2, 5, 12, 22, and 25 are correct.
- **Language selection** (Chromium, production build): change in account settings, Back and Forward after the change,
  navigation with ClientRouter, sign-out to `/pl/`, Back after sign-out, `/` with a Polish cookie, the "English" link, and
  sign-in with a Polish account on a device with an English cookie. The language was correct each time.
- **Security**: `user_metadata.language` accepts only `pl` and `en` and has no other use. `?error=` shows only known
  codes. A language request from another origin gets 403. An unknown language changes no language cookie. No page makes more
  Supabase calls than before.
- **Tests**: no existing test was lost or weakened. They only got `locale="en"` and codes in place of sentences.
- **Known deviations**: (a) The cookie write in the middleware is better than the plan, because it covers every signed-in
  page. (b) The area `plan` keeps `/dashboard` small. (c) Nothing needed `formatNumber`. (d) `test:node` must include
  `src/lib/i18n/*.test.ts`, or the message tests do not run. All four are acceptable.
- **Commands**: `pnpm build`, `pnpm lint`, `pnpm test:node`, and `pnpm test:ui` (165 tests) passed. `pnpm test:e2e` passed
  (67 tests). `pnpm astro check` gives 23 errors, the same number as before this change.

### Unstable UI test

This change does not cause the failure of "a page that loads before the save ends does not offer the old plan" in
`src/components/workouts/PlannedWorkoutCompletion.test.tsx`. The file was run 150 times on each version, three runs at a
time. It failed 6 times on 3b5abee and 4 times on HEAD, always in this test and with the same message (the button
"Mark done" is not disabled yet, line 367). This is an older problem that can also fail CI. It needs its own fix.

## Layout check

Chromium, production build, Polish and English side by side. Automatic checks looked for horizontal scroll, cut text, text
outside its box, and overlaps. All screenshots were also checked by eye.

| Screens                                                                                           | Sizes                       | Result                                             |
| ------------------------------------------------------------------------------------------------- | --------------------------- | -------------------------------------------------- |
| Landing page                                                                                      | 360x720, 1023x800, 1280x720 | Good                                               |
| Sign-in and sign-up, with errors                                                                  | 360x720, 1280x720           | Good                                               |
| Dashboard: empty, AI and manual plan, mark done, delete dialog, toasts                            | 360x720, 1280x720           | Usable; F3 at 1280                                 |
| Builder and editor: catalogue, filters, draft, AI, custom exercise dialogs, errors                | 360x720, 1280x720           | Good                                               |
| History: list, details, filters, empty, error when the next part does not load (360, Polish only) | 360x720, 1280x720           | Good                                               |
| Account: language, API key, messages                                                              | 360x720, 1280x720           | Good                                               |
| Main signed-in pages and `/pl/`, Polish, automatic checks only                                    | 10 widths from 360 to 1440  | No visible cut text, overlap, or horizontal scroll |

There were no hydration errors, page errors, or console warnings.

Older problems, the same in English:

- The placeholder of the API key field is cut at 360 px.
- The notice about the exercise that is being replaced is a tall, narrow text in the right column at 1280 px.
- Native date fields follow the browser language.
- The 404 page is the English default page of Astro.

## Performance check

Production builds of 3b5abee and HEAD, same account (30 completed workouts and one planned workout), Chromium with an empty
cache, alternating order, 18 loads per page and build after warm-up. Values are medians, "before → after". Times are in
milliseconds. JavaScript and HTML are in KB as sent by the local server, which does not compress them.

| Page                         |        TTFB |           DCL |       FCP |       LCP |      Hydrated |            JS |          HTML | Requests | Supabase calls |
| ---------------------------- | ----------: | ------------: | --------: | --------: | ------------: | ------------: | ------------: | -------: | -------------: |
| `/`                          |   4.4 → 3.8 |  85.3 → 101.0 | 122 → 120 | 128 → 124 |             — |   14.1 → 14.1 |   15.7 → 17.1 |    8 → 8 |          0 → 0 |
| `/pl/` (before: `/`)         |   3.8 → 3.5 |   71.9 → 67.0 | 116 → 120 | 124 → 120 |             — |   14.1 → 14.1 |   15.7 → 16.7 |    8 → 8 |          0 → 0 |
| `/auth/signin`               |   4.5 → 4.6 |   51.7 → 50.2 |   60 → 40 |   62 → 60 |   71.3 → 72.0 | 247.9 → 252.3 |   14.5 → 14.5 |  14 → 15 |          0 → 0 |
| `/dashboard`                 | 31.7 → 32.1 |   76.3 → 74.6 | 108 → 112 | 108 → 112 | 123.3 → 123.1 | 274.6 → 285.1 |   28.4 → 28.2 |  24 → 26 |          2 → 2 |
| `/workouts/new`              | 42.3 → 40.4 |  104.3 → 99.5 | 136 → 132 | 136 → 132 | 151.9 → 153.2 | 351.6 → 380.2 | 260.4 → 260.4 |  25 → 28 |          6 → 6 |
| `/workouts/new`, 4x slow CPU | 41.6 → 42.1 | 190.4 → 191.9 | 204 → 208 | 204 → 208 | 283.8 → 288.6 | 351.6 → 380.2 | 260.4 → 260.4 |  25 → 28 |    not counted |
| `/workouts/edit`             | 35.7 → 36.8 |   89.8 → 91.7 | 128 → 128 | 128 → 128 | 143.3 → 150.5 | 344.5 → 375.9 | 183.2 → 183.2 |  27 → 30 |          4 → 4 |
| `/history`                   | 38.8 → 37.3 |   90.2 → 88.6 | 108 → 110 | 108 → 110 | 136.4 → 142.2 | 277.6 → 291.1 | 191.3 → 190.8 |  19 → 22 |          4 → 4 |
| `/account`                   | 33.1 → 33.1 |   75.4 → 83.2 |  96 → 100 |  96 → 100 | 115.0 → 125.4 | 259.2 → 269.5 |   22.8 → 24.6 |  19 → 22 |          2 → 2 |

CLS is 0 on all pages except `/auth/signin`.

**Real differences**

- More JavaScript on each page with islands, and 1 to 3 more requests.
- `/account` hydrates about 10 ms later (slower in 17 of 18 pairs), and its DCL is 8 ms later. This page has the new
  language form. `/workouts/edit` hydrates about 8 ms later (16 of 18 pairs). A user does not notice this.
- In Polish (15 loads), `/workouts/new` hydrates about 6 ms later and `/history` about 8 ms later. Their Polish HTML is
  1.6 KB and 2.8 KB larger.

**Noise**

- TTFB, FCP, LCP, and DCL on the other pages: the differences are small, go in both directions, and are inside the spread.
  The larger DCL of `/` is also noise: the median of the differences per pair is 0.7 ms.
- `/auth/signin` has a layout shift of 0.0138 in some loads of both versions (20 of 40 before, 27 of 40 after). The form
  box is drawn before all of its HTML arrives. This is an older effect.

**JavaScript size**: an independent measurement of the loaded files with gzip confirms `js-size.md` within 0.1 KB.
`/workouts/new` grows from 111.9 to 120.0 KB (+8.1 KB). This is below the limit of 15 KB.

These are times on a local computer without network delay. On a slow phone network, the added JavaScript costs more.
