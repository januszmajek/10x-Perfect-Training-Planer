begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

-- IDs that start with a are exercises of the first user, and b of the second user.
create function pg_temp.make(
  p_id text,
  p_name text,
  p_primary text[] default '{forearms}',
  p_secondary text[] default '{biceps}'
) returns uuid language sql as $$
  select public.create_custom_exercise(
    ('00000000-0000-0000-0000-000000000' || p_id)::uuid, p_name, 'kettlebell', p_primary, p_secondary
  );
$$;

create function pg_temp.preset(p_slug text) returns uuid language sql as $$
  select id from public.exercises where slug = p_slug;
$$;

create function pg_temp.items(variadic p_ids uuid[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('exercise_id', id, 'sets', 3, 'reps', 10) order by ordinality)
  from unnest(p_ids) with ordinality as item(id, ordinality);
$$;

create function pg_temp.act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p_user, true), set_config('request.jwt.claim.role', 'authenticated', true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000a01', 'custom-owner@example.test'),
  ('00000000-0000-0000-0000-000000000b01', 'custom-other@example.test');

select ok(
  (
    select bool_and(not prosecdef) from pg_proc
    where oid = 'public.create_custom_exercise(uuid, text, public.equipment_type, text[], text[])'::regprocedure
  ) and (
    select prosecdef and proconfig @> array['search_path=""'] from pg_proc
    where oid = 'private.create_custom_exercise_for_current_user(uuid, text, public.equipment_type, text[], text[])'::regprocedure
  ),
  'the public function runs as the caller and the private function has an empty search path'
);
select ok(
  has_function_privilege('authenticated', 'public.create_custom_exercise(uuid, text, public.equipment_type, text[], text[])', 'execute')
    and not has_function_privilege('anon', 'public.create_custom_exercise(uuid, text, public.equipment_type, text[], text[])', 'execute'),
  'only authenticated users can create custom exercises'
);
select hasnt_function(
  'private', 'record_ai_workout_proposal_for_current_user', array['uuid[]'], 'the unused proposal function is removed'
);

set local role authenticated;

-- Create, retry, and error codes.
select pg_temp.act_as('00000000-0000-0000-0000-000000000a01');
select is(
  pg_temp.make('a21', E'  Wrist \t  Roller '),
  '00000000-0000-0000-0000-000000000a21'::uuid,
  'a user creates a custom exercise'
);
select is(
  (select name || '|' || owner_id || '|' || (slug is null) || '|' || (movement_pattern is null)
   from public.exercises where id = '00000000-0000-0000-0000-000000000a21'),
  'Wrist Roller|00000000-0000-0000-0000-000000000a01|true|true',
  'the name is stored with single spaces, without a slug or movement pattern'
);
select is(
  (select string_agg(muscle_group_code || ':' || role, ',' order by muscle_group_code)
   from public.exercise_muscle_groups where exercise_id = '00000000-0000-0000-0000-000000000a21'),
  'biceps:secondary,forearms:primary',
  'the muscle tags are stored with their roles'
);
select is(
  pg_temp.make('a21', 'Wrist Roller', '{chest}', '{}'),
  '00000000-0000-0000-0000-000000000a21'::uuid,
  'a retry with the same ID and name returns the stored ID'
);
select is(
  (select count(*) from public.exercise_muscle_groups where exercise_id = '00000000-0000-0000-0000-000000000a21'),
  2::bigint,
  'a retry changes nothing'
);
select throws_ok($$select pg_temp.make('a21', 'Another name')$$, 'CE003', 'validation_failed', 'the same ID with another name is rejected');
select throws_ok(
  $$select public.create_custom_exercise(pg_temp.preset('barbell-bench-press'), 'New name', 'cable', '{chest}', '{}')$$,
  'CE003', 'validation_failed', 'the ID of a preset is rejected'
);
select throws_ok(
  $$select pg_temp.make('a22', 'barbell  bench press')$$, 'CE001', 'name_taken', 'a preset name is taken in any case and spacing'
);
select throws_ok($$select pg_temp.make('a22', 'WRIST roller')$$, 'CE001', 'name_taken', 'an own name is taken');
select throws_ok($$select pg_temp.make('a22', '   ')$$, 'CE003', 'validation_failed', 'a blank name is rejected');
select throws_ok($$select pg_temp.make('a22', repeat('x', 81))$$, 'CE003', 'validation_failed', 'a long name is rejected');
select throws_ok($$select pg_temp.make('a22', E'bad\x01name')$$, 'CE003', 'validation_failed', 'a control character is rejected');
select throws_ok($$select pg_temp.make('a22', null)$$, 'CE003', 'validation_failed', 'a null name is rejected');
select throws_ok($$select pg_temp.make('a22', 'X', '{}', '{}')$$, 'CE003', 'validation_failed', 'a primary muscle is required');
select throws_ok($$select pg_temp.make('a22', 'X', '{neck}', '{}')$$, 'CE003', 'validation_failed', 'an unknown muscle is rejected');
select throws_ok($$select pg_temp.make('a22', 'X', array[null::text], '{}')$$, 'CE003', 'validation_failed', 'a null muscle is rejected');
select throws_ok(
  $$select pg_temp.make('a22', 'X', '{chest,chest}', '{}')$$, 'CE003', 'validation_failed', 'a repeated muscle is rejected'
);
select throws_ok(
  $$select pg_temp.make('a22', 'X', '{chest}', '{chest}')$$, 'CE003', 'validation_failed', 'a muscle in both lists is rejected'
);
select throws_ok($$select pg_temp.make('a22', 'X', '{chest}', null)$$, 'CE003', 'validation_failed', 'a null list is rejected');
select lives_ok($$select pg_temp.make('a22', repeat('x', 80), '{chest}', '{}')$$, 'a name with 80 characters is accepted');
select is((select count(*) from public.exercises where owner_id is not null), 2::bigint, 'failed requests store nothing');
select throws_ok(
  $$insert into public.exercises (id, owner_id, name, equipment)
    values (gen_random_uuid(), '00000000-0000-0000-0000-000000000a01', 'Direct', 'cable')$$,
  '42501', null, 'a client cannot insert an exercise directly'
);

select pg_temp.act_as('');
select throws_ok($$select pg_temp.make('a23', 'No user')$$, 'CE004', 'unauthenticated', 'a request without a user is rejected');

-- The second user.
select pg_temp.act_as('00000000-0000-0000-0000-000000000b01');
select lives_ok($$select pg_temp.make('b21', 'Wrist Roller')$$, 'two users can use the same name');
select throws_ok(
  $$select pg_temp.make('a21', 'Wrist Roller')$$, 'CE003', 'validation_failed', 'the ID of another user''s exercise is rejected'
);
select is(
  (select count(*) from public.exercises where id = '00000000-0000-0000-0000-000000000a21'),
  0::bigint,
  'a user cannot read the exercise of another user'
);
select is(
  (select count(*) from public.exercise_muscle_groups where exercise_id = '00000000-0000-0000-0000-000000000a21'),
  0::bigint,
  'a user cannot read the tags of another user'
);
select is((select count(*) from public.exercises), 59::bigint, 'a user reads the presets and the own exercises');

select throws_ok(
  $$select public.save_manual_planned_workout(pg_temp.items('00000000-0000-0000-0000-000000000a21'), false, null, null)$$,
  'MW003', 'validation_failed', 'the manual save rejects another user''s exercise'
);
select throws_ok(
  $$select public.save_ai_planned_workout(pg_temp.items('00000000-0000-0000-0000-000000000a21'), false, null, null)$$,
  'AW003', 'validation_failed', 'the AI save rejects another user''s exercise'
);

select set_config(
  'test.b_workout',
  public.save_manual_planned_workout(pg_temp.items(pg_temp.preset('barbell-bench-press')), false, null, null)::text,
  true
);
select throws_ok(
  $$select public.update_planned_workout(
    current_setting('test.b_workout')::uuid, 1, pg_temp.items('00000000-0000-0000-0000-000000000a21')
  )$$,
  'PW002', 'validation_failed', 'the planned workout update rejects another user''s exercise'
);
select throws_ok(
  $$insert into public.workout_exercises (workout_id, exercise_id, position, sets, reps)
    values (current_setting('test.b_workout')::uuid, '00000000-0000-0000-0000-000000000a21', 1, 3, 10)$$,
  '42501', null, 'a direct insert rejects another user''s exercise'
);
select throws_ok(
  $$update public.workout_exercises set exercise_id = '00000000-0000-0000-0000-000000000a21'
    where workout_id = current_setting('test.b_workout')::uuid$$,
  '42501', null, 'a direct update rejects another user''s exercise'
);
select lives_ok(
  $$insert into public.workout_exercises (workout_id, exercise_id, position, sets, reps)
    values (current_setting('test.b_workout')::uuid, '00000000-0000-0000-0000-000000000b21', 1, 3, 10)$$,
  'a direct insert accepts an own exercise'
);
select throws_ok(
  $$select public.set_ai_exercise_preference('00000000-0000-0000-0000-000000000a21', 'liked')$$,
  'AR003', 'validation_failed', 'a preference rejects another user''s exercise'
);
select throws_ok(
  $$select * from public.record_ai_workout_proposal(array[
    pg_temp.preset('barbell-bench-press'), pg_temp.preset('back-squat'), '00000000-0000-0000-0000-000000000a21'
  ])$$,
  'AR003', 'validation_failed', 'a proposal rejects another user''s exercise'
);
select throws_ok(
  $$select * from public.record_ai_workout_proposal(array[
    pg_temp.preset('barbell-bench-press'), pg_temp.preset('back-squat'), '00000000-0000-0000-0000-000000000fff'
  ])$$,
  'AR003', 'validation_failed', 'a proposal rejects an unknown exercise before the foreign key'
);
select set_config(
  'test.b_proposal',
  (select proposal_id::text from public.record_ai_workout_proposal(array[
    pg_temp.preset('barbell-bench-press'), pg_temp.preset('back-squat'), pg_temp.preset('lat-pulldown')
  ])),
  true
);
select throws_ok(
  $$select public.append_ai_workout_proposal_event(
    current_setting('test.b_proposal')::uuid, 'swap', pg_temp.preset('back-squat'), '00000000-0000-0000-0000-000000000a21'
  )$$,
  'AR003', 'validation_failed', 'a swap event rejects another user''s replacement'
);

-- The first user uses the custom exercise in the complete workout lifecycle.
select pg_temp.act_as('00000000-0000-0000-0000-000000000a01');
select lives_ok(
  $$select public.set_ai_exercise_preference('00000000-0000-0000-0000-000000000a21', 'liked')$$,
  'an owner can like an own exercise'
);
select set_config(
  'test.a_proposal',
  (select proposal_id::text from public.record_ai_workout_proposal(array[
    pg_temp.preset('barbell-bench-press'), pg_temp.preset('back-squat'), '00000000-0000-0000-0000-000000000a21'
  ])),
  true
);
select lives_ok(
  $$select public.append_ai_workout_proposal_event(
    current_setting('test.a_proposal')::uuid, 'swap', pg_temp.preset('back-squat'), '00000000-0000-0000-0000-000000000a22'
  )$$,
  'an owner can swap to an own exercise'
);
select set_config(
  'test.a_workout',
  public.save_history_aware_ai_planned_workout(
    pg_temp.items(pg_temp.preset('barbell-bench-press'), '00000000-0000-0000-0000-000000000a21'),
    false, current_setting('test.a_proposal')::uuid
  )::text,
  true
);
select lives_ok(
  $$select public.complete_planned_workout(current_setting('test.a_workout')::uuid, 1)$$,
  'a workout with a custom exercise can be completed'
);
select is(
  (select id from public.find_completed_workouts('{forearms}', '{kettlebell}', 10)),
  current_setting('test.a_workout')::uuid,
  'history search finds the workout by the muscle and equipment of the custom exercise'
);
select lives_ok(
  $$select public.save_manual_planned_workout(pg_temp.items('00000000-0000-0000-0000-000000000a21'), false, null, null)$$,
  'an owner can plan a workout with an own exercise'
);

select pg_temp.act_as('00000000-0000-0000-0000-000000000b01');
select is(
  (select count(*) from public.find_completed_workouts('{forearms}', '{kettlebell}', 10)),
  0::bigint,
  'another user does not find that workout'
);

reset role;

-- Account deletion.
select lives_ok(
  $$delete from auth.users where id = '00000000-0000-0000-0000-000000000a01'$$,
  'an account with custom exercises in planned and completed workouts can be deleted'
);
select is(
  (select count(*) from public.exercises where owner_id = '00000000-0000-0000-0000-000000000a01'),
  0::bigint,
  'account deletion removes the exercises'
);
select is(
  (select count(*) from public.exercise_muscle_groups
   where exercise_id in ('00000000-0000-0000-0000-000000000a21', '00000000-0000-0000-0000-000000000a22')),
  0::bigint,
  'account deletion removes the tags'
);
select is(
  (select count(*) from public.workouts where user_id = '00000000-0000-0000-0000-000000000a01'),
  0::bigint,
  'account deletion removes the workouts'
);
select is(
  (select count(*) from public.exercises where owner_id = '00000000-0000-0000-0000-000000000b01'),
  1::bigint,
  'account deletion keeps the exercises of other users'
);

-- A database restore or a high object ID can make Postgres delete the exercises before the workouts. A new foreign key
-- has a later trigger name, so this gives that order.
alter table public.workouts
  drop constraint workouts_user_id_fkey,
  add constraint workouts_user_id_fkey foreign key (user_id)
    references auth.users (id) on update restrict on delete cascade;
insert into public.ai_exercise_preferences (user_id, exercise_id, preference)
values ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b21', 'liked');
select throws_ok(
  $$delete from public.exercises where id = '00000000-0000-0000-0000-000000000b21'$$,
  '23503', null, 'an exercise in a workout cannot be deleted while its owner exists'
);
select lives_ok(
  $$delete from auth.users where id = '00000000-0000-0000-0000-000000000b01'$$,
  'account deletion does not depend on the order of the cascades'
);
select is(
  (select count(*) from public.exercises where owner_id is not null and id = '00000000-0000-0000-0000-000000000b21')
    + (select count(*) from public.workouts where user_id = '00000000-0000-0000-0000-000000000b01'),
  0::bigint,
  'account deletion in the other order removes the exercises and the workouts'
);

select * from finish();
rollback;
