-- Enum "=" is not leakproof, so under RLS "status" cannot be an index condition. An index with "status" before
-- "completed_at" therefore cannot return a user's workouts in history order, and Postgres reads all of them.
-- Drop first: it takes the strongest lock at once. A later lock upgrade could deadlock with a workout save.
drop index public.workouts_user_status_completed_at_idx;

create index workouts_user_completed_at_id_idx
  on public.workouts (user_id, completed_at desc, id desc);
