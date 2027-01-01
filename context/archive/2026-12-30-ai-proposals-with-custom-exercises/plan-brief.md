# AI Proposals with Custom Exercises — Plan Brief

> Full plan: `context/changes/ai-proposals-with-custom-exercises/plan.md`

## What & Why

The AI proposer can select the exercises that the user created. Today it selects only presets, so a user with their own
exercises gets proposals that ignore them (US-07, FR-022).

## Desired End State

Custom exercises follow the same recovery, preference, and size rules as presets in each AI flow. The form asks if an
upper-body exercise is a push or a pull, because each workout needs both.

## Key Decisions Made

| Decision                       | Choice                                         | Why                                                     |
| ------------------------------ | ---------------------------------------------- | ------------------------------------------------------- |
| Push/pull value                | A required choice in the form                  | User decision; the value is correct                     |
| Choices                        | Push, Pull, or Neither                         | Presets such as curls and lateral raises have neither   |
| Exercises without a choice     | The AI can select them, but not as push/pull   | They exist from S-09; the user adds the value with Edit |
| First workout                  | Custom exercises are candidates from the start | User decision; the same rule everywhere                 |
| "Don't recommend" in the first | Applies to custom exercises                    | It was promised with the decision above                 |
| Very many custom exercises     | Send as many as fit in the prompt, liked first | Without this, the first proposal would always fail      |

## Phases at a Glance

| Phase                 | What it delivers                                  | Key risk                                    |
| --------------------- | ------------------------------------------------- | ------------------------------------------- |
| 1. Push/pull value    | The stored value, in the database and both routes | The old Worker during the release           |
| 2. AI selection       | Custom exercises in all four AI flows             | A name that contains an instruction         |
| 3. Form and documents | The choice in the form, and a complete flow test  | A choice that hides when the muscles change |

**Prerequisites:** S-09 and S-10. One migration for the new enum value and one for the functions. No new secrets.

## Open Risks & Assumptions

- The names of selected candidates go to the AI provider. In the first workout, these can be all custom exercises.
- A wrong muscle group gives poor proposals. The user corrects it with Edit.
