# Polish and English Interface — Plan Brief

> Full plan: `context/changes/polish-english-interface/plan.md`

## What & Why

The user can use the full interface in Polish or English and save the choice to the account. A user who reads Polish more
easily then plans a workout without translation (US-08, FR-023, FR-024, FR-025).

## Starting Point

Text is inside the components, in about 290 places plus message tables. There is no translation mechanism. The workout
APIs already return codes, but sign-in and sign-up return English sentences.

## Desired End State

One choice on the account page changes every screen, message, and date, also on another device. Visitors get the last
choice on the device or the browser language. Exercise names stay in English until S-13.

## Key Decisions Made

| Decision            | Choice                                            | Why                                                                            |
| ------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------ |
| Account storage     | `user_metadata.language` in Supabase Auth         | The server already gets the user on each request, so it needs no table or read |
| Source order        | Account, device cookie, browser language, English | An explicit choice always wins                                                 |
| Translation method  | Typed text modules, no library                    | Two languages need only plurals and dates, and the browser has both            |
| URL                 | No language in signed-in URLs                     | The account decides, and current links stay valid                              |
| Landing page        | Two static files, `/` and `/pl/`                  | It stays fast and runs no Worker                                               |
| Auth errors         | A known code in the URL                           | The page can translate it, and a link can no longer show any text              |
| Muscle, equipment   | Translated by code in this change                 | They are fixed labels and appear next to the interface text                    |
| Missing translation | Lint rule and Node test                           | CI does not run a type check                                                   |

## Scope

**In scope:** account setting, all screens and messages, muscle and equipment labels, dates, plurals, landing page, tests.

**Out of scope:** preset exercise names (S-13), custom exercise names, AI prompts, other languages, new screenshots.

## Architecture / Approach

The middleware selects the language once per request. Layouts and islands get it as a value, and nested components read it
from a React context. Text is in one module per area and language. English defines the shape of each module.

## Phases at a Glance

| Phase                          | What it delivers                               | Key risk                                        |
| ------------------------------ | ---------------------------------------------- | ----------------------------------------------- |
| 1. Language core and setting   | Saved choice, account page, navigation, toasts | Different text on the server and in the browser |
| 2. Sign-in and sign-up         | Translated forms and server errors             | A lost or unclear error message                 |
| 3. Dashboard, builder, editor  | Translated planning screens                    | Largest phase; longer Polish labels             |
| 4. History                     | Translated filters, dates, and counts          | Changed date rules                              |
| 5. Landing page                | Static Polish page and browser selection       | Redirect loop or a page that is not static      |
| 6. Full gate and documentation | Lint for all files, rules for contributors     | Text that the lint rules do not see             |

**Prerequisites:** local Supabase for the browser tests. No database change and no new secret.

## Open Risks & Assumptions

- After the release, a current user with a Polish browser sees Polish without a choice.
- The Polish text needs a review by a person who trains.
- Both languages are in the JavaScript files. The plan measures the increase before release.

## Success Criteria (Summary)

- A user saves Polish once and sees no English text except exercise names, on each device.
- English users see no change in text.
- An untranslated text fails the checks before it can be released.
