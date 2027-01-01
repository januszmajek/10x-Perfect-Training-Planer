# Edit and Delete a Custom Exercise — Plan Brief

> Full plan: `context/changes/custom-exercise-edit-and-delete/plan.md`

## What & Why

A user can correct a custom exercise, or delete one that they no longer need. Today a wrong name or a wrong muscle group
stays forever and affects recovery (US-06, FR-021).

## Desired End State

Custom cards have an Edit and a Delete button. An edit shows everywhere, also in history. A deleted exercise goes out of
the list, and saved workouts that contain it stay complete.

## Key Decisions Made

| Decision                      | Choice                                  | Why                                                      |
| ----------------------------- | --------------------------------------- | -------------------------------------------------------- |
| Completed workouts after edit | Show the new values                     | User decision; an edit is a correction                   |
| Delete                        | Mark as deleted, and keep the row       | Workouts and history still need the name and the muscles |
| Name after delete             | Free for a new exercise                 | The user no longer sees the old exercise                 |
| Saved plan after delete       | Keeps the exercise; edit and Done work  | FR-021 says that such workouts stay complete             |
| Unsaved draft after delete    | The exercise goes out of the draft      | An unsaved draft is a new selection                      |
| Recovery after edit           | The server sends the new recovery state | Old muscles stop and new muscles start to recover        |

## Phases at a Glance

| Phase                   | What it delivers                           | Key risk                                       |
| ----------------------- | ------------------------------------------ | ---------------------------------------------- |
| 1. Database             | Edit and delete functions, and save rules  | A saved plan that can no longer be edited      |
| 2. Reads and API        | Deleted exercises only where they are used | Lost recovery or AI history after a delete     |
| 3. UI, tests, documents | Edit and Delete on custom cards            | A draft with an exercise that no longer exists |

**Prerequisites:** S-09 (PR #31). One database migration. No new packages or secrets.

## Open Risks & Assumptions

- Two tabs can edit the same exercise. The last save wins.
- The migration must be in production before the new Worker.
