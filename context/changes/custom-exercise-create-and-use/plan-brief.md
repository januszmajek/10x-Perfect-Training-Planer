# Create and Use a Custom Exercise — Plan Brief

> Full plan: `context/changes/custom-exercise-create-and-use/plan.md`

## What & Why

A user can create a private exercise and plan with it. Today the app has only 58 preset exercises. It cannot plan,
record, or count recovery for any other exercise.

## Starting Point

Exercises have no owner, and every signed-in user can read all of them. The workout builder, the plan editor, and the AI
proposer read the same list.

## Desired End State

The user taps "Create exercise" in the builder or in the plan editor. The new exercise goes into the list and into the
workout. It then works in saved workouts, recovery, and history. No other user can see it or use it.

## Key Decisions Made

| Decision            | Choice                                        | Why                                                         |
| ------------------- | --------------------------------------------- | ----------------------------------------------------------- |
| Storage             | Same table with an optional owner             | All current joins, filters, and history work without a copy |
| Limit               | No limit                                      | User decision; the app loads the list in pages              |
| Same name           | Reject, ignoring case and spaces              | Two equal names in a list confuse the user                  |
| After create        | Add to the workout, or replace                | This is why the user opened the form                        |
| Release             | S-09 alone, no message about editing          | User decision; there is only one user now                   |
| Push/pull value     | Later, in S-11                                | The field has no effect in this slice                       |
| AI re-roll          | Keep custom exercises, send the name          | User decision; the AI gets the full information             |
| Like buttons        | Show them now                                 | User decision; the choice takes effect in S-11              |
| Retry after a fault | The same request ID returns the same exercise | The user keeps the unsaved workout                          |

## Scope

**In scope:**

- Create an exercise with a name, equipment, and primary and secondary muscles
- Use it in the builder, the plan editor, recovery, and history
- Privacy rules for each database path
- Corrections of two existing weak points: an AI exercise check that is always true, and an incomplete source for the
  History muscle filter

**Out of scope:**

- Edit and delete (S-10)
- AI selection of custom exercises and the push/pull value (S-11)
- New equipment types or muscle groups, and sharing

## Architecture / Approach

The form sends a request to `POST /api/exercises/custom`. The route calls one database function, which creates the
exercise and its muscle tags together. Row rules hide custom exercises from other users. The AI code gets all exercises
to calculate recovery, but it selects only presets.

## Phases at a Glance

| Phase                                | What it delivers                              | Key risk                                    |
| ------------------------------------ | --------------------------------------------- | ------------------------------------------- |
| 1. Exercise ownership and privacy    | Owner, privacy rules, and the create function | A path that skips the privacy rules         |
| 2. Catalogue reads and AI boundaries | Full list, and preset-only AI picks           | Lost recovery data for custom exercises     |
| 3. Create API                        | A protected route                             | A repeated request that creates a duplicate |
| 4. Form, browser checks, documents   | The form in both screens                      | Usability on a 360 px screen                |

**Prerequisites:** Docker and local Supabase. No new packages or secrets.
**Size:** 4 phases, with one database migration, one route, and one form.

## Open Risks & Assumptions

- The user cannot correct a wrong muscle group until S-10. It affects recovery until then.
- The name of a kept custom exercise goes to the AI provider.
- A very large list makes the builder page heavier.
- The database migration must be in production before the new Worker.

## Success Criteria (Summary)

- A user creates an exercise, completes a workout with it, and finds it in history with correct recovery.
- A second account cannot see or use that exercise.
- AI proposals work as before and select only preset exercises.
