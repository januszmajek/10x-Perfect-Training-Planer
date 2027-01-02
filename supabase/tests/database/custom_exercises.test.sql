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
    where oid = 'public.create_custom_exercise(uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern)'::regprocedure
  ) and (
    select prosecdef and proconfig @> array['search_path=""'] from pg_proc
    where oid = 'private.create_custom_exercise_for_current_user(uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern)'::regprocedure
  ),
  'the public function runs as the caller and the private function has an empty search path'
);
select ok(
  has_function_privilege('authenticated', 'public.create_custom_exercise(uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern)', 'execute')
    and not has_function_privilege('anon', 'public.create_custom_exercise(uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern)', 'execute'),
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
select throws_ok(
  $$select pg_temp.make('a22', 'martwy  ciąg sumo')$$,
  'CE001', 'name_taken', 'a Polish preset name is taken in any case and spacing'
);
select throws_ok(
  $$select pg_temp.make('a22', 'ŚCIĄGANIE DRĄŻKA WYCIĄGU GÓRNEGO')$$,
  'CE001', 'name_taken', 'a Polish preset name is taken with Polish capital letters'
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

-- Edit and delete.
reset role;
select ok(
  (
    select count(*) = 2 and bool_and(not prosecdef) from pg_proc
    where oid in (
      'public.update_custom_exercise(uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern)'::regprocedure,
      'public.delete_custom_exercise(uuid)'::regprocedure
    )
  ) and (
    select count(*) = 2 and bool_and(prosecdef and proconfig @> array['search_path=""']) from pg_proc
    where oid in (
      'private.update_custom_exercise_for_current_user(uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern)'::regprocedure,
      'private.delete_custom_exercise_for_current_user(uuid)'::regprocedure
    )
  ),
  'edit and delete use public wrappers around private functions with an empty search path'
);
select ok(
  has_function_privilege('authenticated', 'public.update_custom_exercise(uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern)', 'execute')
    and has_function_privilege('authenticated', 'public.delete_custom_exercise(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.update_custom_exercise(uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern)', 'execute')
    and not has_function_privilege('anon', 'public.delete_custom_exercise(uuid)', 'execute')
    and not has_function_privilege(
      'authenticated', 'private.validate_custom_exercise(text, public.equipment_type, text[], text[], public.exercise_movement_pattern)', 'execute'
    ),
  'only authenticated users can edit and delete, and clients cannot call the validation'
);
select throws_ok(
  $$update public.exercises set deleted_at = now() where id = pg_temp.preset('barbell-bench-press')$$,
  '23514', null, 'a preset cannot be marked as deleted'
);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000000a01');

create function pg_temp.edit(
  p_id text,
  p_name text,
  p_primary text[] default '{calves}',
  p_secondary text[] default '{}'
) returns uuid language sql as $$
  select public.update_custom_exercise(
    ('00000000-0000-0000-0000-000000000' || p_id)::uuid, p_name, 'cable', p_primary, p_secondary
  );
$$;

create function pg_temp.remove(p_id text) returns uuid language sql as $$
  select public.delete_custom_exercise(('00000000-0000-0000-0000-000000000' || p_id)::uuid);
$$;

select lives_ok($$select pg_temp.make('a31', 'Farmer Hold')$$, 'the exercise to edit is created');
select lives_ok($$select pg_temp.make('a32', 'Plate Pinch')$$, 'the exercise to delete is created');
select is(
  pg_temp.edit('a31', E' Calf \t  Press ', '{calves}', '{quads}'),
  '00000000-0000-0000-0000-000000000a31'::uuid,
  'an owner can edit an own exercise'
);
select is(
  (select name || '|' || equipment from public.exercises where id = '00000000-0000-0000-0000-000000000a31'),
  'Calf Press|cable',
  'the edit stores the new name with single spaces and the new equipment'
);
select is(
  (select string_agg(muscle_group_code || ':' || role, ',' order by muscle_group_code)
   from public.exercise_muscle_groups where exercise_id = '00000000-0000-0000-0000-000000000a31'),
  'calves:primary,quads:secondary',
  'the edit replaces the muscle tags'
);
select lives_ok($$select pg_temp.edit('a31', 'CALF PRESS')$$, 'the own name in another letter case is accepted');
select lives_ok($$select pg_temp.edit('a31', 'CALF PRESS')$$, 'a repeated edit is accepted');
select throws_ok($$select pg_temp.edit('a31', 'back  SQUAT')$$, 'CE001', 'name_taken', 'an edit cannot take a preset name');
select throws_ok(
  $$select pg_temp.edit('a31', 'wyciskanie sztangi NAD GŁOWĘ')$$,
  'CE001', 'name_taken', 'an edit cannot take a Polish preset name, also with Polish capital letters'
);
select throws_ok($$select pg_temp.edit('a31', 'plate pinch')$$, 'CE001', 'name_taken', 'an edit cannot take another own name');
select throws_ok($$select pg_temp.edit('a31', '  ')$$, 'CE003', 'validation_failed', 'an edit rejects a blank name');
select throws_ok($$select pg_temp.edit('a31', 'X', '{}')$$, 'CE003', 'validation_failed', 'an edit requires a primary muscle');
select throws_ok(
  $$select pg_temp.edit('a31', 'X', '{chest}', '{chest}')$$, 'CE003', 'validation_failed', 'an edit rejects a repeated muscle'
);
select throws_ok(
  $$select public.update_custom_exercise(null, 'X', 'cable', '{chest}', '{}')$$,
  'CE003', 'validation_failed', 'an edit requires an ID'
);
select throws_ok($$select pg_temp.edit('fff', 'X')$$, 'CE002', 'not_found', 'an edit rejects an unknown exercise');
select throws_ok(
  $$select public.update_custom_exercise(pg_temp.preset('back-squat'), 'X', 'cable', '{chest}', '{}')$$,
  'CE002', 'not_found', 'an edit rejects a preset'
);
select throws_ok($$select pg_temp.remove('fff')$$, 'CE002', 'not_found', 'a delete rejects an unknown exercise');
select throws_ok(
  $$select public.delete_custom_exercise(pg_temp.preset('back-squat'))$$, 'CE002', 'not_found', 'a delete rejects a preset'
);

select pg_temp.act_as('');
select throws_ok($$select pg_temp.edit('a31', 'X')$$, 'CE004', 'unauthenticated', 'an edit without a user is rejected');
select throws_ok($$select pg_temp.remove('a31')$$, 'CE004', 'unauthenticated', 'a delete without a user is rejected');

select pg_temp.act_as('00000000-0000-0000-0000-000000000b01');
select throws_ok($$select pg_temp.edit('a31', 'X')$$, 'CE002', 'not_found', 'a user cannot edit another user''s exercise');
select throws_ok($$select pg_temp.remove('a31')$$, 'CE002', 'not_found', 'a user cannot delete another user''s exercise');
select pg_temp.act_as('00000000-0000-0000-0000-000000000a01');

select throws_ok(
  $$update public.exercises set name = 'Direct' where id = '00000000-0000-0000-0000-000000000a31'$$,
  '42501', null, 'a client cannot update an exercise directly'
);
select throws_ok(
  $$update public.exercises set deleted_at = now() where id = '00000000-0000-0000-0000-000000000a31'$$,
  '42501', null, 'a client cannot mark an exercise as deleted directly'
);
select throws_ok(
  $$delete from public.exercises where id = '00000000-0000-0000-0000-000000000a31'$$,
  '42501', null, 'a client cannot delete an exercise directly'
);
select throws_ok(
  $$delete from public.exercise_muscle_groups where exercise_id = '00000000-0000-0000-0000-000000000a31'$$,
  '42501', null, 'a client cannot delete muscle tags directly'
);

-- An exercise that got the Polish name of a preset before that name existed.
reset role;
select throws_like(
  $$update public.exercises set name_pl = 'Nazwa' where id = '00000000-0000-0000-0000-000000000a32'$$,
  '%check constraint "exercises_name_pl_owner_check"%',
  'a custom exercise cannot have a Polish name'
);
update public.exercises set name = 'Spięcia brzucha na wyciągu' where id = '00000000-0000-0000-0000-000000000a32';
set local role authenticated;
select lives_ok(
  $$select pg_temp.edit('a32', 'Spięcia brzucha na wyciągu', '{core}')$$,
  'an edit keeps an older name that equals a Polish preset name'
);
select is(
  (select string_agg(muscle_group_code, ',') from public.exercise_muscle_groups
   where exercise_id = '00000000-0000-0000-0000-000000000a32'),
  'core',
  'that edit replaces the muscle tags'
);
select lives_ok($$select pg_temp.edit('a32', 'Plate Pinch')$$, 'the older exercise can get another name');
select throws_ok(
  $$select pg_temp.edit('a32', 'Spięcia brzucha na wyciągu')$$,
  'CE001', 'name_taken', 'after that rename the Polish preset name is taken'
);

-- A planned workout that contains an exercise which the user then deletes.
select lives_ok(
  $$select public.delete_planned_workout(id, revision) from public.workouts where status = 'planned'$$,
  'the earlier plan is removed'
);
select set_config(
  'test.a_plan',
  public.save_manual_planned_workout(
    pg_temp.items(pg_temp.preset('barbell-bench-press'), '00000000-0000-0000-0000-000000000a31'), false, null, null
  )::text,
  true
);
select lives_ok(
  $$select public.set_ai_exercise_preference('00000000-0000-0000-0000-000000000a31', 'liked')$$,
  'the exercise is liked before the delete'
);
select is(pg_temp.remove('a31'), '00000000-0000-0000-0000-000000000a31'::uuid, 'an owner can delete an own exercise');
select ok(
  (select deleted_at is not null from public.exercises where id = '00000000-0000-0000-0000-000000000a31')
    and (
      select count(*) = 1 from public.exercise_muscle_groups
      where exercise_id = '00000000-0000-0000-0000-000000000a31'
    ),
  'the owner still reads the deleted exercise and its tags'
);
select is(
  (select count(*) from public.get_ai_exercise_preferences()
   where exercise_id = '00000000-0000-0000-0000-000000000a31'),
  0::bigint,
  'a delete removes the preference'
);

reset role;
update public.exercises set deleted_at = '2026-01-01' where id = '00000000-0000-0000-0000-000000000a31';
set local role authenticated;
select lives_ok($$select pg_temp.remove('a31')$$, 'a repeated delete succeeds');
select is(
  (select deleted_at from public.exercises where id = '00000000-0000-0000-0000-000000000a31'),
  '2026-01-01'::timestamptz,
  'a repeated delete changes nothing'
);
select throws_ok($$select pg_temp.edit('a31', 'X')$$, 'CE002', 'not_found', 'a deleted exercise cannot be edited');
select throws_ok(
  $$select public.set_ai_exercise_preference('00000000-0000-0000-0000-000000000a31', 'liked')$$,
  'AR003', 'validation_failed', 'a preference rejects a deleted exercise'
);

-- The name of a deleted exercise is free, but its ID is not.
select throws_ok(
  $$select pg_temp.make('a31', 'CALF PRESS')$$, 'CE003', 'validation_failed', 'a create rejects the ID of a deleted exercise'
);
select lives_ok($$select pg_temp.make('a33', 'calf press')$$, 'a create can use the name of a deleted exercise');
select lives_ok($$select pg_temp.remove('a33')$$, 'the new exercise is deleted too');
select lives_ok($$select pg_temp.edit('a32', 'Calf Press')$$, 'an edit can use the name of a deleted exercise');

-- A deleted exercise cannot go into a new workout.
select throws_ok(
  $$select public.save_manual_planned_workout(
    pg_temp.items('00000000-0000-0000-0000-000000000a31'), true, current_setting('test.a_plan')::uuid, 1
  )$$,
  'MW003', 'validation_failed', 'the manual save rejects a deleted exercise, even from the replaced plan'
);
select throws_ok(
  $$select public.save_ai_planned_workout(
    pg_temp.items('00000000-0000-0000-0000-000000000a31'), true, current_setting('test.a_plan')::uuid, 1
  )$$,
  'AW003', 'validation_failed', 'the AI save rejects a deleted exercise'
);
select throws_ok(
  $$select public.save_history_aware_ai_planned_workout(
    pg_temp.items('00000000-0000-0000-0000-000000000a31'), true, current_setting('test.a_proposal')::uuid,
    current_setting('test.a_plan')::uuid, 1
  )$$,
  'AW003', 'validation_failed', 'the history-aware AI save rejects a deleted exercise'
);

-- The saved plan keeps the deleted exercise through an edit and the completion.
select throws_ok(
  $$select public.update_planned_workout(
    current_setting('test.a_plan')::uuid, 1,
    pg_temp.items('00000000-0000-0000-0000-000000000a31', '00000000-0000-0000-0000-000000000a33')
  )$$,
  'PW002', 'validation_failed', 'the planned workout update cannot add a deleted exercise'
);
select is(
  public.update_planned_workout(
    current_setting('test.a_plan')::uuid, 1,
    pg_temp.items('00000000-0000-0000-0000-000000000a31', pg_temp.preset('back-squat'))
  ),
  2,
  'the planned workout update keeps a deleted exercise of the same workout'
);
select lives_ok(
  $$select public.complete_planned_workout(current_setting('test.a_plan')::uuid, 2)$$,
  'a workout with a deleted exercise can be completed'
);
select is(
  (select id from public.find_completed_workouts('{calves}', '{cable}', 10)),
  current_setting('test.a_plan')::uuid,
  'history search finds the workout by the muscle of the deleted exercise'
);
select set_config(
  'test.a_next_plan',
  public.save_manual_planned_workout(pg_temp.items(pg_temp.preset('back-squat')), false, null, null)::text,
  true
);
select throws_ok(
  $$select public.update_planned_workout(
    current_setting('test.a_next_plan')::uuid, 1, pg_temp.items('00000000-0000-0000-0000-000000000a31')
  )$$,
  'PW002', 'validation_failed', 'a completed workout does not allow the deleted exercise in another plan'
);

-- The account deletion tests below then run with a deleted exercise for each user.
select lives_ok($$select pg_temp.remove('a21')$$, 'an exercise in a completed workout can be deleted');
select pg_temp.act_as('00000000-0000-0000-0000-000000000b01');
select lives_ok($$select pg_temp.remove('b21')$$, 'the second user deletes an exercise that a workout uses');

-- The third user only tests the movement pattern.
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000c01', 'custom-movement@example.test');
set local role authenticated;

-- The movement pattern.
select pg_temp.act_as('00000000-0000-0000-0000-000000000c01');

create function pg_temp.movement(p_id text) returns text language sql as $$
  select coalesce(movement_pattern::text, 'null') from public.exercises
  where id = ('00000000-0000-0000-0000-000000000' || p_id)::uuid;
$$;

create function pg_temp.make_moving(
  p_id text,
  p_movement public.exercise_movement_pattern,
  p_primary text[] default '{chest}',
  p_secondary text[] default '{}'
) returns uuid language sql as $$
  select public.create_custom_exercise(
    ('00000000-0000-0000-0000-000000000' || p_id)::uuid, 'Movement ' || p_id, 'cable', p_primary, p_secondary, p_movement
  );
$$;

create function pg_temp.edit_moving(
  p_id text,
  p_movement public.exercise_movement_pattern,
  p_primary text[] default '{chest}',
  p_secondary text[] default '{}'
) returns uuid language sql as $$
  select public.update_custom_exercise(
    ('00000000-0000-0000-0000-000000000' || p_id)::uuid, 'Movement ' || p_id, 'cable', p_primary, p_secondary, p_movement
  );
$$;

select lives_ok($$select pg_temp.make_moving('c01', 'push')$$, 'a create accepts push');
select lives_ok($$select pg_temp.make_moving('c02', 'pull')$$, 'a create accepts pull');
select lives_ok($$select pg_temp.make_moving('c03', 'neither')$$, 'a create accepts neither');
select lives_ok($$select pg_temp.make_moving('c04', 'push', '{quads,chest}')$$, 'one upper-body primary muscle is enough');
select is(
  array[pg_temp.movement('c01'), pg_temp.movement('c02'), pg_temp.movement('c03'), pg_temp.movement('c04')],
  array['push', 'pull', 'neither', 'push'],
  'a create stores the movement pattern'
);
select lives_ok($$select pg_temp.make('c05', 'No movement', '{chest}', '{}')$$, 'a create without the argument works');
select is(pg_temp.movement('c05'), 'null', 'a create without the argument stores no movement pattern');
select throws_ok(
  $$select pg_temp.make_moving('c06', 'push', '{quads}')$$,
  'CE003', 'validation_failed', 'a create rejects a movement pattern for a lower-body exercise'
);
select throws_ok(
  $$select pg_temp.make_moving('c06', 'neither', '{core}', '{chest}')$$,
  'CE003', 'validation_failed', 'a secondary upper-body muscle does not allow a movement pattern'
);
select is(pg_temp.make_moving('c01', 'pull'), '00000000-0000-0000-0000-000000000c01'::uuid, 'a retry returns the stored ID');
select is(pg_temp.movement('c01'), 'push', 'a retry keeps the stored movement pattern');

select lives_ok($$select pg_temp.edit_moving('c05', 'push')$$, 'an edit accepts push');
select is(pg_temp.movement('c05'), 'push', 'an edit stores push');
select lives_ok($$select pg_temp.edit_moving('c05', 'pull')$$, 'an edit accepts pull');
select is(pg_temp.movement('c05'), 'pull', 'an edit stores pull');
select lives_ok($$select pg_temp.edit_moving('c05', 'neither')$$, 'an edit accepts neither');
select is(pg_temp.movement('c05'), 'neither', 'an edit stores neither');
select lives_ok(
  $$select public.update_custom_exercise('00000000-0000-0000-0000-000000000c05', 'Movement c05', 'cable', '{chest}', '{}')$$,
  'an edit without the argument works'
);
select is(pg_temp.movement('c05'), 'null', 'an edit without the argument stores no movement pattern');
select throws_ok(
  $$select pg_temp.edit_moving('c01', 'push', '{quads}')$$,
  'CE003', 'validation_failed', 'an edit rejects a movement pattern without an upper-body primary muscle'
);
select is(pg_temp.movement('c01'), 'push', 'a rejected edit keeps the movement pattern');
select lives_ok($$select pg_temp.edit_moving('c01', null, '{quads}')$$, 'an edit can remove the last upper-body muscle');
select is(pg_temp.movement('c01'), 'null', 'that edit removes the movement pattern');

reset role;
select throws_ok(
  $$update public.exercises set movement_pattern = 'neither' where id = pg_temp.preset('barbell-bench-press')$$,
  '23514', null, 'a preset cannot have neither'
);

-- Account deletion.
select lives_ok(
  $$delete from auth.users where id = '00000000-0000-0000-0000-000000000a01'$$,
  'an account with custom exercises in planned and completed workouts can be deleted'
);
select is(
  (select count(*) from public.exercises where owner_id = '00000000-0000-0000-0000-000000000a01'),
  0::bigint,
  'account deletion removes the exercises, deleted ones too'
);
select is(
  (select count(*) from public.exercise_muscle_groups
   where exercise_id in (
     '00000000-0000-0000-0000-000000000a21', '00000000-0000-0000-0000-000000000a22',
     '00000000-0000-0000-0000-000000000a31', '00000000-0000-0000-0000-000000000a32',
     '00000000-0000-0000-0000-000000000a33'
   )),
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
