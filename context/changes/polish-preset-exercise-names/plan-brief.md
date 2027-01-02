# Polish Preset Exercise Names — Plan Brief

> Full plan: `context/changes/polish-preset-exercise-names/plan.md`

## What & Why

A user of the Polish app sees and searches the preset exercises by Polish names (US-09, FR-026). Today the interface is
Polish, but the 58 preset names are English.

## Starting Point

The database has one name for each exercise. The app already knows the language of each request.

## Desired End State

Every screen shows the preset names in the selected language. Custom exercises keep their names. English users see no change.

## Key Decisions Made

| Decision     | Choice                                        | Why                                                         |
| ------------ | --------------------------------------------- | ----------------------------------------------------------- |
| Storage      | Column `name_pl` in `exercises`               | The database can require it and check duplicates            |
| Selection    | On the server, after the language is known    | The screens stay the same, and the browser gets one name    |
| Search       | Polish and English names, without diacritics  | Lifters use both, and a phone user often types without them |
| Custom names | A new one cannot equal a Polish preset name   | Same rule as for English names now                          |
| AI           | English names                                 | The AI results do not change                                |
| Names        | The user reads the list before implementation | An incorrect gym term is hard to find with a test           |

## Scope

**In scope:** 58 names, database checks, all screens, search, order, tests, documentation.

**Out of scope:** custom names, AI prompt, English name next to the Polish name, landing page screenshots.

## Phases at a Glance

| Phase                    | What it delivers                         | Key risk                                |
| ------------------------ | ---------------------------------------- | --------------------------------------- |
| 1. Names in the database | Migration, duplicate check, tests, types | An incorrect name                       |
| 2. Names on the screen   | Selection, search, order, browser tests  | A screen that still shows English names |
| 3. Documentation         | Rules for new presets                    | —                                       |

## Open Risks & Assumptions

- Production must have the migration before the new Worker. The user approves this step.
- Long Polish names need a layout check at 360 px.

## Success Criteria (Summary)

- A Polish user sees no English preset name.
- The search finds "Ściąganie drążka" with "sciaganie" and with "lat pulldown".
- English users see the same names and order as before.
