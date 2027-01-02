begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

create function pg_temp.found(
  p_muscles text[] default '{}',
  p_equipment text[] default '{}',
  p_limit integer default 26,
  p_from timestamptz default null,
  p_before timestamptz default null,
  p_cursor_at timestamptz default null,
  p_cursor_id uuid default null
) returns text language sql as $$
  select coalesce(string_agg(right(id::text, 2), ' ' order by position), '')
  from public.find_completed_workouts(
    p_muscles, p_equipment::public.equipment_type[], p_limit, p_from, p_before, p_cursor_at, p_cursor_id
  ) with ordinality as page(id, completed_at, position);
$$;

select ok(
  (select prosecdef = false and provolatile = 's' and proconfig @> array['search_path=""']
   from pg_proc where oid = to_regproc('public.find_completed_workouts')),
  'the filter function is stable, runs as the caller, and has an empty search path'
);
select ok(
  not has_function_privilege('anon', to_regproc('public.find_completed_workouts'), 'execute'),
  'anonymous users cannot execute the filter function'
);
select ok(
  has_function_privilege('authenticated', to_regproc('public.find_completed_workouts'), 'execute'),
  'authenticated users can execute the filter function'
);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000901', 'filter-owner@example.test'),
  ('00000000-0000-0000-0000-000000000902', 'filter-other@example.test');

insert into public.muscle_groups (code, name, category, recovery_hours) values ('test_neck', 'Test neck', 'upper_body', 48);
insert into public.exercises (id, slug, name, name_pl, equipment) values
  ('00000000-0000-0000-0000-000000000921', 'test-press', 'Test press', 'Testowe wyciskanie', 'barbell'),
  ('00000000-0000-0000-0000-000000000922', 'test-curl', 'Test curl', 'Testowe uginanie', 'dumbbell'),
  ('00000000-0000-0000-0000-000000000923', 'test-squat', 'Test squat', 'Testowy przysiad', 'kettlebell');
insert into public.exercise_muscle_groups (exercise_id, muscle_group_code, role) values
  ('00000000-0000-0000-0000-000000000921', 'chest', 'primary'),
  ('00000000-0000-0000-0000-000000000921', 'triceps', 'secondary'),
  ('00000000-0000-0000-0000-000000000922', 'biceps', 'primary'),
  ('00000000-0000-0000-0000-000000000923', 'quads', 'primary');

-- 14 and 15 end at the same time, so the id decides their order. 16 is planned. 17 belongs to the other user.
alter table public.workout_exercises disable trigger lock_planned_workout_before_exercise_mutation;
insert into public.workouts (id, user_id, origin, status, created_at, completed_at) values
  ('00000000-0000-0000-0000-000000000911', '00000000-0000-0000-0000-000000000901', 'manual', 'completed', '2025-12-01Z', '2026-01-01T10:00:00Z'),
  ('00000000-0000-0000-0000-000000000912', '00000000-0000-0000-0000-000000000901', 'manual', 'completed', '2025-12-01Z', '2026-01-02T10:00:00Z'),
  ('00000000-0000-0000-0000-000000000913', '00000000-0000-0000-0000-000000000901', 'ai', 'completed', '2025-12-01Z', '2026-01-03T10:00:00Z'),
  ('00000000-0000-0000-0000-000000000914', '00000000-0000-0000-0000-000000000901', 'manual', 'completed', '2025-12-01Z', '2026-01-04T10:00:00Z'),
  ('00000000-0000-0000-0000-000000000915', '00000000-0000-0000-0000-000000000901', 'manual', 'completed', '2025-12-01Z', '2026-01-04T10:00:00Z'),
  ('00000000-0000-0000-0000-000000000916', '00000000-0000-0000-0000-000000000901', 'manual', 'planned', '2025-12-01Z', null),
  ('00000000-0000-0000-0000-000000000917', '00000000-0000-0000-0000-000000000902', 'manual', 'completed', '2025-12-01Z', '2026-01-05T10:00:00Z');
insert into public.workout_exercises (workout_id, exercise_id, position, sets, reps)
select ('00000000-0000-0000-0000-0000000009' || workout)::uuid, ('00000000-0000-0000-0000-0000000009' || exercise)::uuid, position, 3, 10
from (values
  ('11', '21', 0),
  ('12', '22', 0),
  ('13', '21', 0), ('13', '22', 1),
  ('14', '21', 0), ('14', '23', 1),
  ('15', '21', 0), ('15', '22', 1), ('15', '23', 2),
  ('16', '21', 0),
  ('17', '21', 0), ('17', '22', 1)
) as item(workout, exercise, position);
alter table public.workout_exercises enable trigger lock_planned_workout_before_exercise_mutation;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000901', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select is(pg_temp.found(), '15 14 13 12 11', 'no filter returns only the caller''s completed workouts, newest first');
select is(pg_temp.found('{chest}'), '15 14 13 11', 'one muscle matches its workouts');
select is(pg_temp.found('{triceps}'), '15 14 13 11', 'a secondary muscle matches too');
select is(pg_temp.found('{biceps,chest}'), '15 13', 'a workout must train every muscle, also with different exercises');
select is(pg_temp.found('{chest,test_neck}'), '', 'a muscle without exercises matches no workout');
select is(pg_temp.found('{chest,no_such_code}'), '', 'an unknown muscle matches no workout');
select is(pg_temp.found('{}', '{dumbbell,kettlebell}'), '15 14 13 12', 'one of the equipment types is enough');
select is(pg_temp.found('{chest}', '{dumbbell}'), '15 13', 'the muscle and the equipment can come from different exercises');
select is(pg_temp.found('{}', '{resistance_band}'), '', 'equipment that no workout uses matches nothing');
select is(
  pg_temp.found('{chest}', '{}', 26, '2026-01-01T10:00:00Z', '2026-01-04T10:00:00Z'),
  '13 11',
  'the start of the date range is included and the end is not'
);
select is(pg_temp.found('{chest}', '{}', 1), '15', 'the limit applies after the filters');
select is(
  pg_temp.found('{chest}', '{}', 26, null, null, '2026-01-04T10:00:00Z', '00000000-0000-0000-0000-000000000915'),
  '14 13 11',
  'the next page starts after the cursor, also between workouts that end at the same time'
);

select throws_ok(
  $$select pg_temp.found(array_fill('chest'::text, array[17]))$$, '22023', 'validation_failed', 'more than 16 muscles are rejected'
);
select throws_ok($$select pg_temp.found(null)$$, '22023', 'validation_failed', 'a null muscle list is rejected');
select throws_ok(
  $$select pg_temp.found('{chest}', '{}', 101)$$, '22023', 'validation_failed', 'more than 100 workouts are rejected'
);
select throws_ok(
  $$select pg_temp.found('{chest}', '{}', 26, null, null, now())$$, '22023', 'validation_failed', 'half a cursor is rejected'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000902', true);
select is(pg_temp.found('{chest}'), '17', 'the other user sees only the own workout');
select set_config('request.jwt.claim.sub', '', true);
select is(pg_temp.found('{chest}'), '', 'a request without a user finds nothing');

reset role;
set local role anon;
select throws_ok(
  $$select * from public.find_completed_workouts('{chest}', '{}', 26)$$, '42501', null, 'an anonymous call is refused'
);
reset role;

select * from finish();
rollback;
