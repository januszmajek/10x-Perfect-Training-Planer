# Contract Surfaces

This registry names the database contracts that later changes must reuse. Migrations remain the executable source
of truth; generated TypeScript types expose that schema to application code.

## Migration order

1. `supabase/migrations/20260820090000_create_exercise_catalogue.sql`
2. `supabase/migrations/20260820090100_seed_exercise_catalogue.sql`
3. `supabase/migrations/20260820090200_create_workout_lifecycle.sql`
4. `supabase/migrations/20260827120000_serialize_workout_exercise_mutations.sql`
5. `supabase/migrations/20260827130000_create_ai_provider_keys.sql`
6. `supabase/migrations/20260901120000_create_manual_workout_mutation.sql`
7. `supabase/migrations/20260902120000_create_planned_workout_mutations.sql`
8. `supabase/migrations/20260902130000_complete_planned_workout.sql`
9. `supabase/migrations/20260905110000_add_exercise_movement_pattern.sql`
10. `supabase/migrations/20260905120000_create_ai_workout_mutation.sql`
11. Historical credential-metadata migration (superseded by #24)
12. `supabase/migrations/20260907110000_create_exercise_completion_profile.sql`
13. `supabase/migrations/20260907120000_create_ai_recommendation_feedback.sql`
14. `supabase/migrations/20260907130000_schedule_ai_proposal_retention.sql`
15. `supabase/migrations/20260907140000_secure_ai_recommendation_rpc_access.sql`
16. `supabase/migrations/20260907150000_grant_private_rpc_schema_usage.sql`
17. `supabase/migrations/20260907160000_fix_ai_proposal_recording.sql`
18. `supabase/migrations/20260907170000_link_ai_proposal_rerolls.sql`
19. `supabase/migrations/20260907180000_secure_legacy_ai_proposal_recording.sql`
20. `supabase/migrations/20260908100000_remove_overloaded_ai_proposal_rpc.sql`
21. `supabase/migrations/20260908110000_link_history_aware_ai_workout_lifecycle.sql`
22. `supabase/migrations/20260909120000_deduplicate_ai_workout_exposure.sql`
23. `supabase/migrations/20260909130000_allow_ai_workout_proposal_lineage_rerolls.sql`
24. `supabase/migrations/20260910130000_remove_ai_provider_key_metadata.sql`
25. `supabase/migrations/20261225120000_index_workout_history_order.sql`
26. `supabase/migrations/20261225150000_index_ai_proposal_event_cascade.sql`
27. `supabase/migrations/20261226100000_find_completed_workouts.sql`
28. `supabase/migrations/20261230100000_add_custom_exercises.sql`
29. `supabase/migrations/20261230120000_edit_and_delete_custom_exercises.sql`
30. `supabase/migrations/20261230140000_add_neither_movement_pattern.sql`
31. `supabase/migrations/20261230140100_store_custom_exercise_movement_pattern.sql`
32. `supabase/migrations/20270102100000_add_polish_preset_exercise_names.sql`

Production catalogue data belongs in the second migration. The Polish names of that data are in migration 32. `supabase/seed.sql` is only for non-sensitive local
fixtures and must not contain data required by production.

## Enums

| Enum                        | Ordered values                                                                           |
| --------------------------- | ---------------------------------------------------------------------------------------- |
| `muscle_category`           | `upper_body`, `lower_body`, `core`                                                       |
| `equipment_type`            | `barbell`, `dumbbell`, `cable`, `machine`, `bodyweight`, `kettlebell`, `resistance_band` |
| `exercise_muscle_role`      | `primary`, `secondary`                                                                   |
| `exercise_movement_pattern` | `push`, `pull`, `neither`                                                                |
| `workout_status`            | `planned`, `completed`                                                                   |
| `workout_origin`            | `ai`, `manual`                                                                           |
| `ai_provider`               | `openrouter`                                                                             |
| `ai_exercise_preference`    | `liked`, `dont_suggest`                                                                  |
| `ai_proposal_event_type`    | `exposure`, `reroll`, `removal`, `swap`, `retention`, `save`, `completion`               |

## Tables and key columns

| Table                                 | Primary key                                | Load-bearing columns and relationships                                                                     |
| ------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `muscle_groups`                       | `code`                                     | `name`, `category`, `recovery_hours`                                                                       |
| `exercises`                           | `id`                                       | nullable `owner_id`, nullable `slug`, `name`, nullable `name_pl`, `equipment`, nullable `movement_pattern` |
| `exercise_muscle_groups`              | `exercise_id`, `muscle_group_code`, `role` | cascading reference to `exercises.id`, restrictive reference to `muscle_groups.code`                       |
| `workouts`                            | `id`                                       | `user_id` → `auth.users.id`, `status`, immutable `origin`, `revision`, `created_at`, `completed_at`        |
| `workout_exercises`                   | `id`                                       | `workout_id`, `exercise_id`, `position`, `sets`, `reps`                                                    |
| `ai_provider_keys`                    | `user_id`                                  | `provider`, `ciphertext`, `iv`, `encryption_key_version`, timestamps                                       |
| `ai_exercise_preferences`             | `user_id`, `exercise_id`                   | owner-only recommendation signal; `liked` and `dont_suggest` are mutually exclusive                        |
| `ai_workout_proposals`                | `id`                                       | private owner proposal, opaque `lineage_id`, database-derived 90-day expiry                                |
| `ai_workout_proposal_events`          | `id`                                       | private typed owner events; proposal payloads and events expire independently of workouts                  |
| `ai_workout_completion_events`        | `workout_id`                               | private owner/lineage completion evidence with an independent 90-day expiry                                |
| `ai_reduced_generation_confirmations` | `nonce_digest`                             | owner-bound short-lived single-use authorization record, not telemetry                                     |

## Muscle taxonomy

- `upper_body`: `chest`, `lats`, `upper_back`, `lower_back`, `front_delts`, `side_delts`, `rear_delts`, `biceps`,
  `triceps`, `forearms`
- `lower_body`: `quads`, `hamstrings`, `glutes`, `calves`, `adductors`
- `core`: `core`

Recovery is 72 hours for `lats`, `upper_back`, `lower_back`, `quads`, `hamstrings`, `glutes`, `calves`, and
`adductors`; every other group uses 48 hours.

`exercises.movement_pattern` of a preset is curated only for qualifying upper-body compound movements: `push` and
`pull` are database taxonomy, not names or model inference. Lower-body, core, isolation, and unclassified presets
remain null. Authenticated users may read this field on the exercises that they can see, but cannot write the
catalogue tables directly.

The owner of a custom exercise chooses `push`, `pull`, or `neither` when a primary muscle is in `upper_body`; all
other custom exercises have null. A custom exercise that was stored before this choice can have null with an
upper-body muscle until its next edit through the application. A check allows `neither` only for custom exercises.
`neither` fills no push or pull coverage and gives no movement similarity points.

## Exercise ownership and custom exercises

- `exercises.owner_id` null marks a preset. A non-null value references `auth.users.id` (cascade on account deletion)
  and marks a private custom exercise. A check requires a `slug` for a preset and no `slug` for a custom exercise.
- Names are unique without regard to letter case among presets, and separately for each owner. Two users can use the
  same custom name. A custom name has 1–80 characters, single spaces, no spaces at the ends, and no control
  characters. The create function also rejects the English and the Polish name of a preset. Nothing checks a later
  preset against custom names, so a preset can have the same name as an existing custom exercise.
- `exercises.name` of a preset is its English name, and `exercises.name_pl` is its Polish name. A check requires
  `name_pl` for a preset and forbids it for a custom exercise. It has the length and spacing rules of a custom name.
  Polish names are unique without regard to letter case. A new preset needs both names.
- Loaders keep the English `name`, because they can run before the language is known. A loader puts the Polish name
  in `namePl`. Pages and API routes then select the name with `src/lib/exercise-names.ts`. This covers the catalogue,
  the planned workout, and the history. `namePl` never goes to the browser.
- English keeps the database order of the catalogue. Polish sorts it by the shown name with the `pl` rules, then by
  ID. A new custom exercise takes its place by the same comparison, in the app language.
- The update function rejects the Polish name of a preset only when the stored name changes. Thus the owner of an
  older exercise with such a name can still edit it. A change of letter case only is also a change.
- Apply migration 32 before you release a Worker that reads `name_pl`. An earlier Worker works with this schema.
- Read access: presets and the caller's own exercises, and the muscle tags of exactly those exercises. Catalogue
  tables stay `select` only for clients.
- Foreign keys ignore RLS, so every write path that receives an exercise ID must require a visible exercise. The
  `workout_exercises` insert and update policies do this for direct writes and the `SECURITY INVOKER` save functions.
  The `SECURITY DEFINER` preference, proposal-recording, and proposal-event functions check it themselves and raise
  `AR003`.
- Account deletion removes the owner's custom exercises and their tags. `workout_exercises.exercise_id` stays
  restrictive. The `clear_deleted_owner_exercise_references` trigger on `public.exercises` first removes the workouts,
  proposals, and preferences of the deleted owner, because Postgres does not guarantee the order of the cascades.
- `public.create_custom_exercise(p_exercise_id uuid, p_name text, p_equipment public.equipment_type,
p_primary_muscles text[], p_secondary_muscles text[], p_movement_pattern public.exercise_movement_pattern default null)`
  returns the exercise UUID. It is a `SECURITY INVOKER` wrapper of a private `SECURITY DEFINER` function with an empty `search_path`, and only `authenticated` may execute it. It
  writes the exercise and its tags in one transaction and derives the owner from `auth.uid()`.
- It needs at least one primary muscle; every code must exist and occur once across both lists. Errors are `CE001`
  (`name_taken`), `CE003` (`validation_failed`), and `CE004` (`unauthenticated`). A movement pattern without an
  `upper_body` primary muscle raises `CE003`. The database always accepts null.
- A repeated call with the same ID, owner, and name returns the ID and changes nothing, also when the equipment or
  muscles differ. A client must use a new ID when any value changes. An ID that exists in any other form raises
  `CE003`.
- `POST /api/exercises/custom` is the application write path. It accepts exactly `version` (2), `exerciseId`, `name`,
  `equipment`, `primaryMuscles`, `secondaryMuscles`, and `movementPattern`, answers 201 with `{ exercise }`, and maps
  `name_taken` to 409. `movementPattern` is `"push"`, `"pull"`, or `"neither"` when a primary muscle is in
  `upper_body`, and null otherwise; any other combination is `validation_failed`.
- `exercises.deleted_at` marks a deleted custom exercise; a preset never has a value. The row and its tags stay, so
  saved plans, history, and recovery keep its name and muscles. Read policies do not change, so the owner still reads
  deleted rows. Name uniqueness covers only rows that are not deleted, and a create request for the ID of a deleted
  exercise raises `CE003`.
- `public.update_custom_exercise(p_exercise_id uuid, p_name text, p_equipment public.equipment_type,
p_primary_muscles text[], p_secondary_muscles text[], p_movement_pattern public.exercise_movement_pattern default null)`
  and `public.delete_custom_exercise(p_exercise_id uuid)` return the exercise UUID. They follow the create function's wrapper pattern and lock. The update has the validation and name
  rules of the create function, stores exactly the movement pattern that it gets, and replaces the tags in the same
  transaction. The delete also removes the preference
  for the exercise, and a repeated delete succeeds. `CE002` (`not_found`) covers an unknown ID, a preset, another
  user's exercise, and, for the update only, a deleted exercise.
- Save rules: the manual save, the AI save functions, and the planned-workout update reject a deleted exercise with
  their validation code. The planned-workout update accepts one that the same workout already contains. A replacement
  through a manual or an AI save creates a new workout, so it accepts none. The preference function raises `AR003`.
- `PUT /api/exercises/custom` takes the create body and answers 200 with `{ exercise, recoveringMuscles }`;
  `recoveringMuscles` lists every muscle that recovers now, or is null when that read failed after the edit.
  `DELETE /api/exercises/custom` takes exactly `version` (1) and `exerciseId` and answers 200 with `{ exerciseId }`.
  Both map `not_found` to 404.
- A deleted exercise is never an AI candidate. It still counts as completed history for recovery and familiarity. A
  re-roll with a deleted exercise in its draft fails validation; one in the exclusions is accepted.
- AI candidates include the caller's custom exercises, under the same recovery and size rules as presets. In
  history-aware generation, every exercise marked "Don't recommend" is out. In cold start (first proposal, full
  re-roll, and partial re-roll), presets always stay, and a custom exercise marked "Don't recommend" is out. In cold
  start, a failed read of the preferences fails the generation only when the user has a custom exercise.
- When the cold-start prompt context is over 64 KB, custom exercises are left out until it fits: liked ones stay the
  longest, then the lowest IDs.
- The AI provider gets the English names of presets in every app language. It never gets a Polish preset name.
- Custom exercise names are user text that goes to the AI provider. They stay inside the JSON context, and each system
  prompt says that names are data and not instructions.

## Recovery-aware manual builder

- Recovery guidance is derived at read time from the signed-in owner's completed workout history only; it is never
  persisted as mutable state.
- `workouts.completed_at` is the authoritative recovery event time. A primary muscle is recovering while
  `now < completed_at + muscle_groups.recovery_hours`; it is ready exactly at the boundary.
- Primary exercise-muscle tags start their configured recovery window. Secondary tags never start or block that
  fixed recovery window.
- The manual-builder catalogue applies search, muscle, and equipment filters independently of recovery state. Its
  ready/recovering presentation is advisory: every matching exercise remains available to add or replace.
- Search ignores letter case and diacritics, and treats `ł` as `l`. It matches the shown name. In Polish, it also
  matches the English name of a preset, which only a Polish catalogue carries as `englishName`.
- A dynamic recovery score is out of scope until the product records additional inputs such as actual load, RIR,
  failure, and user-reported recovery.

## Lifecycle and access invariants

- `workouts_one_planned_per_user_idx` permits at most one `planned` workout per user; a conflict is PostgreSQL
  `23505`.
- A `planned` workout has `completed_at is null`. A `completed` workout has `completed_at >= created_at`.
- Completion changes `status` and `completed_at` atomically. Completed workouts and their exercise rows are
  immutable and cannot return to `planned`.
- Workout-exercise writes lock and recheck their parent workout, serializing them against concurrent completion.
- Workout `user_id`, `origin`, and `created_at` cannot be changed by authenticated clients.
- `workouts.revision` is a positive opaque compare-and-swap token. It starts at `1`; a trigger converts every
  permitted direct assignment into exactly `OLD.revision + 1`. RLS limits direct advances to the owner's planned row.
- `workout_exercises.position`, `(workout_id, position)`, and `(workout_id, exercise_id)` enforce ordered,
  non-duplicated prescriptions; `sets` and `reps` are positive integers.
- Authenticated users can read preset exercises and their own custom exercises, but cannot write the catalogue tables
  directly. Anonymous users have no catalogue access.
- RLS restricts workout and workout-exercise reads and writes to the owning authenticated user; child writes also
  require a `planned` parent.

## Manual planned-workout save RPC

- `public.save_manual_planned_workout(p_exercises jsonb, p_replace_existing boolean, p_expected_workout_id uuid,
p_expected_revision integer)` returns the newly saved workout UUID. It is `SECURITY INVOKER`, has an empty
  `search_path`, and only `authenticated` may execute it. The legacy three-argument signature is not callable.
- Ownership, `origin = 'manual'`, `status = 'planned'`, and zero-based exercise positions are derived server-side.
  The input JSON may contain only ordered `exercise_id`, `sets`, and `reps` values; it cannot set user, origin,
  status, timestamps, a workout ID, or positions.
- The function acquires the transaction-scoped advisory lock
  `hashtextextended('perfect-training-planner:planned-workout:' || auth.uid()::text, 0)` before locking the
  caller's current planned parent with `FOR UPDATE`. Future planned-workout edit and completion RPCs must reuse this
  lock namespace and ordering.
- Compare-and-swap outcomes are fixed: expected `null` plus no current plan and `replace = false` creates; expected
  ID/revision plus a current plan raises `MW001` (`confirmation_required`); supplied ID/revision with no exact
  matching current plan raises `MW002` (`stale_plan`); an exact expected pair with `replace = true` replaces
  atomically; every other flag/state combination and malformed input raises `MW003` (`validation_failed`). Missing
  authentication raises `MW004` (`unauthenticated`).
- Replacement deletes only the caller's locked planned parent and inserts the new parent and prescriptions in one
  transaction. Any error rolls back the deletion and every child mutation, leaving completed history and other users'
  data untouched.

## AI planned-workout save RPC

- `public.save_ai_planned_workout(p_exercises jsonb, p_replace_existing boolean, p_expected_workout_id uuid,
p_expected_revision integer)` has the same validation, authentication, advisory-lock namespace, replacement, and
  stale compare-and-swap semantics as the manual save RPC. It is a distinct `SECURITY INVOKER` function with an empty
  `search_path`, and only `authenticated` may execute it.
- The function derives ownership, `status = 'planned'`, zero-based positions, and `origin = 'ai'` server-side.
  `origin = 'ai'` means the authenticated owner used the AI-assisted save route; it is not an attestation that an
  edited prescription exactly matches a generated proposal.
- Stable errors are `AW001` (`confirmation_required`), `AW002` (`stale_plan`), `AW003`
  (`validation_failed`), and `AW004` (`unauthenticated`). It never changes the manual save function or its `MW` map.
- `public.save_history_aware_ai_planned_workout(p_exercises jsonb, p_replace_existing boolean, p_proposal_id uuid,
p_expected_workout_id uuid, p_expected_revision integer)` is the distinct, non-overloaded history-aware save RPC.
  It remains `SECURITY INVOKER` and delegates the original validation, advisory lock, and compare-and-swap operation
  to `save_ai_planned_workout` before a narrow private helper validates the live owner proposal. In the same
  transaction, that helper copies only the opaque lineage UUID, derives retained exercises from the saved canonical
  prescription, and records retention/save evidence. Any linkage failure rolls back the complete save.
- Proposal save-event `workout_id` values are validated against the owner when inserted but remain historical typed
  telemetry rather than a live workout foreign key. Replacing or deleting a planned workout therefore cannot null a
  required save-event field or block the workout transaction; the raw event still expires through the 90-day job.
- Authenticated callers cannot update `workouts.ai_proposal_lineage_id` directly. The private helper is
  owner-derived, uses an empty search path, and is the only application save path granted the required column/event
  privileges. The original four-argument RPC remains callable for cold-start and rollback compatibility.

## S-07 cold-start generation seam

- `POST /api/workouts/ai/generate` accepts the versioned generation command, optionally carrying `priorProposalId`,
  `confirmationToken` and a `reroll` draft description (**additive contract change**, ai-partial-reroll). It
  authenticates and rechecks cold-start eligibility on every request, returns only a validated browser-safe proposal,
  and uses a fixed server-configured `OPENROUTER_MODEL`; no browser request can select a provider, model or
  credential. The optional server setting `OPENROUTER_REASONING_EFFORT` adds only the `reasoning` field to that request;
  a rejected setting is retried once without it. On a re-roll the browser may supply kept prescriptions, which the
  server bounds-checks and echoes in the merged proposal but never sends to the provider, and kept, marked and excluded
  ids are catalogue-validated.
- The optional `reroll` field is `{ exercises, excludedExerciseIds? }`, parsed by an exact-key whitelist (any other
  key → `validation_failed`). `exercises` is the ordered draft, 1–20 items with canonical unique UUIDs: a kept item is
  exactly `{exerciseId, sets, reps}` (bounded integers), a marked item is exactly `{exerciseId, replace: true}`; at
  least one item is marked and at most 6 are kept. `excludedExerciseIds` (0–20 canonical unique UUIDs, disjoint from
  every item) lists exercises already replaced earlier in the same draft; it is allowed only on a partial request
  (some items kept) and is held by the browser per draft, never persisted server-side. Every item and excluded id must
  exist in the request's own catalogue load, else `validation_failed`, before any credential is decrypted.
- A partial request (some kept) asks the model only for replacements: kept, marked and excluded ids are removed from
  the candidate pool and the provider enum, kept exercises are sent as fixed context, and the server merges picks
  positionally (kept exercises keep position and prescription; picks fill marked slots, extras are appended). The
  merged workout must meet the normal 5–7 size (or a confirmed reduced size, below) and every feasible coverage
  target (cold start: all four). When no merged workout can satisfy that, the route returns
  `replacement_not_feasible` (HTTP 409) before decrypting the key or calling the provider.
- The provider request uses short aliases (`e1`, `e2`, ...) for exercise UUIDs in the prompt and in the response enum.
  The enum is always `e1` to `eN` in this order, so the response schema depends only on the exercise counts. AI providers
  compile a new schema before the model starts, and reuse it when they get the same schema again. Exercises that the
  model must not return get `fixed1`, `fixed2`, ... instead.
  The aliases exist only inside one `requestOpenRouterWorkout` call, which puts the UUIDs back before validation. An
  unknown alias stays unchanged and fails validation like an unknown UUID.
- An all-marked request is a full re-roll: cold start builds the prompt, provider enum and validator catalogue from
  the catalogue minus the on-screen exercises when that remainder still has all four coverage categories and at least
  five exercises (otherwise the full catalogue); history-aware lowers the rank of on-screen exercises by a fixed
  deterministic penalty without changing eligibility, the candidate count or the reduced-path decision.
- `POST /api/workouts/ai/save` is the distinct authenticated AI-origin persistence route. It retains the established
  confirmation and stale-plan contract while saving through `save_ai_planned_workout`.
- S-07 is deliberately limited to accounts with no completed workouts. S-08 extends the same `/workouts/new` builder
  card and server boundary with history-aware behavior; it must not create a second browser flow or weaken S-07's
  eligibility check.

## S-08 private recommendation data boundary

- `get_exercise_completion_profile()` is authenticated-only, `STABLE`, `SECURITY INVOKER`, has an empty search path,
  accepts no owner argument, and returns only per-exercise count, latest completion time, and deterministic latest-
  workout membership. Completion is weak familiarity, not a preference or performance claim.
- Preferences, proposals, proposal exercises, events, and reduced-generation confirmations are private tables with no
  direct authenticated access. Narrow authenticated RPCs derive ownership from `auth.uid()`; raw events are private
  telemetry and are not used for online learning or training.
- Proposal/event expiry is database-derived and capped at 90 days. The daily `purge-expired-ai-recommendation-data`
  pg_cron job deletes expired completion events, proposal events, and proposals in dependency-safe order and removes
  expired or consumed confirmation records. It never touches preferences, workouts, or the nullable opaque
  `workouts.ai_proposal_lineage_id` marker.
- A proposal lineage marker is not a foreign key and does not attest that every final saved exercise was AI-selected.
  Account deletion cascades private recommendation data; catalogue and workout relationships remain restrictive or
  independent as specified by their own contracts.
- A partial unique index permits at most one `exposure` event per raw proposal; the owner-derived event helper treats a
  duplicate acknowledgement as a successful no-op.
- Re-rolled raw proposals reuse the original opaque lineage UUID while retaining their own proposal IDs and a validated
  `rerolled_from_proposal_id` reference. Lineage is indexed rather than unique per raw proposal.
- `ai_workout_completion_events` is keyed by workout and stores only owner, opaque lineage, the database-owned
  completion time, and its independent expiry. It has no proposal foreign key, so raw proposal expiry cannot prevent
  later completion evidence. Its composite workout/owner reference prevents cross-owner rows, and authenticated users
  have no direct table access.
- History-aware reduced generation requires the Worker-only `AI_CONFIRMATION_SIGNING_SECRET`. It signs the short-lived
  owner, candidate-fingerprint, count, expiry, and nonce capability; the database stores only a nonce digest and may
  not authorize a request without a valid Worker signature. Rotate this secret independently from
  `AI_KEY_ENCRYPTION_KEY_V1`; rotation invalidates only outstanding reduced confirmations.
- A history-aware partial re-roll uses a domain-separated reduced-confirmation fingerprint
  (`partial-reroll-v1`) over the remaining pool and the kept, marked and excluded ids, so a full-generation token
  cannot authorise a partial request (or vice versa) and any change to selection or exclusions is
  `stale_confirmation`. The partial reduced 3–4 merged size is offered only when fewer than five hard-eligible ready
  exercises exist account-wide (counted before removing marked and excluded ids, per FR-017); otherwise an exhausted
  partial pool is `replacement_not_feasible`. A token on a request that lands on the normal path is
  `stale_confirmation`.
- A history-aware re-roll (partial or all-marked) records the merged list as a new full proposal through
  `record_ai_workout_proposal`: lineage-linked with `rerolled_from_proposal_id` only when the command carries
  `priorProposalId`, and a new lineage for manual-origin or cold-start-origin drafts. Kept exercises, including
  user-chosen ones from a manual draft, are therefore proposal members and count toward retention at save time,
  consistent with the rule that a lineage marker does not attest AI selection. A partial re-roll on a manual draft
  saves with `origin = 'ai'`, so retention and later completion of the user-chosen kept exercises are attributed to
  the AI lineage.
- No new event type exists for partial re-rolls (the existing `reroll` event is recorded on the prior proposal when
  one is linked). Replaced ids are derivable offline by diffing the prior and new proposal's exercises **only when a
  prior proposal exists**; a partial on a manual or cold-start draft is indistinguishable in the database from an
  initial generation.

## Planned workout edit and delete RPCs

- `public.update_planned_workout(p_expected_workout_id uuid, p_expected_revision integer, p_exercises jsonb)` returns
  the new revision. `public.delete_planned_workout(p_expected_workout_id uuid, p_expected_revision integer)` returns
  the deleted workout UUID. Both are authenticated-only `SECURITY INVOKER` functions with empty `search_path`.
- Both acquire the transaction-scoped advisory lock
  `hashtextextended('perfect-training-planner:planned-workout:' || auth.uid()::text, 0)` before locking the caller's
  current planned parent. S-04 completion must reuse this namespace and advisory-lock-then-parent-lock order.
- Both compare the expected ID and revision after locking. A missing, replaced, completed, cross-user, or
  revision-mismatched target raises `PW001` (`stale_plan`); malformed input raises `PW002` (`validation_failed`);
  missing authentication raises `PW003` (`unauthenticated`).
- Update atomically replaces the complete ordered prescription, derives zero-based contiguous positions, advances
  revision once, and preserves parent ID, owner, origin, creation time, status, and completion time. Delete hard-
  deletes only the exact matched planned parent and cascades its prescription. Exceptions roll back every change.

## Planned workout completion RPC

- `public.complete_planned_workout(p_expected_workout_id uuid, p_expected_revision integer)` returns the completed
  workout UUID. It is an authenticated-only `SECURITY INVOKER` function with an empty `search_path` and is the
  supported repository application path for marking a workout done.
- It acquires the transaction-scoped advisory lock
  `hashtextextended('perfect-training-planner:planned-workout:' || auth.uid()::text, 0)` before locking the caller's
  current planned parent with `FOR UPDATE`, matching the planned-workout mutation lock order.
- A missing, replaced, completed, cross-user, or revision-mismatched target raises `PW001` (`stale_plan`); null or
  non-positive tokens raise `PW002` (`validation_failed`); missing authentication raises `PW003` (`unauthenticated`).
- On an exact match it changes only `status` and `completed_at`, with the timestamp selected by the database
  transaction. It preserves the revision and complete prescription, produces terminal immutable history, and frees
  the caller's planned-workout slot. Existing authenticated owner lifecycle-column updates remain a lower-level RLS
  capability; the RPC does not make that direct access exclusive.
- When the matched workout carries an owner-scoped opaque proposal-lineage marker, completion also inserts one
  idempotent `ai_workout_completion_events` row in the same transaction. The record survives prior raw proposal expiry
  and expires independently within 90 days. Manual, cold-start, and unlinked legacy AI workouts complete without
  proposal completion telemetry.

## AI provider credential invariants

- `ai_provider_keys.user_id` is both the primary key and a cascading reference to `auth.users.id`, enforcing one
  encrypted provider credential per user for the MVP.
- `ai_provider.openrouter` is the only supported provider value. The database supplies it by default and
  authenticated clients cannot mutate it.
- Supabase stores only authenticated-encryption ciphertext, its unpadded-base64url 12-byte IV, and a positive
  `encryption_key_version`; no plaintext-derived key metadata is persisted.
- `encryption_key_version` selects the matching versioned Worker root secret. Rotation is forward-only: retain old
  versions until all rows have been re-encrypted and verified.
- Owner RLS applies independently to SELECT, INSERT, UPDATE, and DELETE. Authenticated upserts may update the
  same-value `user_id` conflict key, while RLS `WITH CHECK` prevents ownership reassignment.
- Later provider calls obtain plaintext only through the server-side credential service; browser and direct page
  rendering surfaces receive only configuration state and update time.

## Generated and verified surfaces

- Generated database types: `src/types/database.types.ts`
- Typed SSR client: `src/lib/supabase.ts`
- Catalogue pgTAP contract: `supabase/tests/database/catalogue.test.sql`
- Custom exercise ownership and RPC pgTAP contract: `supabase/tests/database/custom_exercises.test.sql`
- Workout/RLS pgTAP contract: `supabase/tests/database/workout_lifecycle.test.sql`
- Workout lifecycle concurrency contract: `supabase/tests/database/workout_lifecycle_concurrency.test.sh`
- Manual-workout RPC pgTAP contract: `supabase/tests/database/manual_workout_mutation.test.sql`
- Manual-workout RPC concurrency contract: `supabase/tests/database/manual_workout_mutation_concurrency.test.sh`
- Planned-workout RPC pgTAP contract: `supabase/tests/database/planned_workout_mutation.test.sql`
- Planned-workout RPC concurrency contract: `supabase/tests/database/planned_workout_mutation_concurrency.test.sh`
- Completion RPC pgTAP contract: `supabase/tests/database/planned_workout_completion.test.sql`
- AI provider key pgTAP contract: `supabase/tests/database/ai_provider_keys.test.sql`
- AI movement-pattern pgTAP coverage: `supabase/tests/database/catalogue.test.sql`
- Full local suite: `pnpm exec supabase test db --local supabase/tests/database`

After a clean local reset, regenerate types with Supabase CLI 2.102.0 and format them with the pinned Prettier:

```bash
pnpm exec supabase gen types typescript --local --schema public > src/types/database.types.ts
pnpm exec prettier --config .prettierrc.json --write src/types/database.types.ts
```

## Workout in progress on the device

- `/workouts/session` shows the planned workout one exercise at a time. It reads the same data as `/workouts/edit`.
- The `localStorage` key `ptp-workout-session` holds `{ version: 1, workoutId, revision, items }`. Each item has
  `exerciseId`, `sets`, `reps`, and `status` (`todo`, `done`, or `skipped`). The server never sees it before the finish.
- The value counts only for the same workout ID. After a revision change, the saved plan wins for the exercises that
  are not done, and the exercises that are done stay.
- The finish records only the `done` items. When they differ from the saved plan, the page first sends `PUT`, then
  `PATCH /api/workouts/planned` with the new revision. A failure between them leaves a smaller plan and the full session
  on the device, so a second try sends only `PATCH`.

## Interface language

- The languages are `en` and `pl`. `src/lib/i18n/locale.ts` defines them and `resolveLocale`.
- `auth.users.raw_user_meta_data.language` (`user_metadata.language`) holds the account choice. The user can write any
  value there through the Auth API, so only `en` and `pl` count, and the value only selects text. There is no table or
  migration for it.
- `POST /api/account/language` takes one form field, `language`. It writes only this metadata key and answers 303 to
  `/account`.
- The cookie `ptp-language` holds `en` or `pl` for this device: path `/`, one year, `SameSite=Lax`, `Secure` on HTTPS,
  and readable by scripts. Three writers set it: the language form after a successful save, the middleware when the
  account value differs from the cookie, and the language link on the landing page.
- Order of the sources for a server-rendered request: account value, `ptp-language`, `Accept-Language`, English. The
  account value is known only where the middleware resolves the user: protected routes, `/auth/signin`, and
  `/auth/signup`. Other routes start at the cookie.
- `/` is the static English landing page and `/pl/` is the static Polish one. A script on `/` opens `/pl/` when the
  cookie is `pl`, or when there is no cookie and the first supported language in `navigator.languages` is Polish. `/pl/`
  never redirects. Sign-out redirects to the landing page of the request language.

## Auth error codes in the URL

- The sign-in and sign-up API routes send a failure as `?error=<code>` to their page, never as a message.
- The codes are `invalid_credentials`, `account_exists`, `weak_password`, `invalid_input`, `invalid_email`,
  `rate_limited`, `not_configured`, `signup_unavailable`, and `unknown` (`src/lib/auth-errors.ts`). The page treats any
  other value as `unknown`.
