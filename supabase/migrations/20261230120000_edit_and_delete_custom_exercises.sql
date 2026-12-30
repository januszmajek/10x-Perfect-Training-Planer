-- Edit and delete of private custom exercises. A deleted exercise keeps its row and tags, so saved workouts stay
-- complete. Reads of saved data include deleted rows. Writes of new selections reject them.

alter table public.exercises
  add column deleted_at timestamp with time zone,
  add constraint exercises_deleted_owner_check check (deleted_at is null or owner_id is not null);

-- A deleted name is free again.
drop index public.exercises_owner_name_key;

create unique index exercises_owner_name_key
  on public.exercises (owner_id, lower(name))
  where owner_id is not null and deleted_at is null;

-- The name index skips deleted rows, so the cascade from auth.users needs its own index.
create index exercises_owner_id_idx on public.exercises (owner_id);

-- Returns the stored form of the name. Only the create and update functions call it.
create function private.validate_custom_exercise(
  p_name text,
  p_equipment public.equipment_type,
  p_primary_muscles text[],
  p_secondary_muscles text[]
)
returns text
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_name text := btrim(regexp_replace(p_name, '[[:space:]]+', ' ', 'g'), ' ');
begin
  if v_name is null
    or char_length(v_name) not between 1 and 80
    or v_name ~ '[[:cntrl:]]'
    or p_equipment is null
    or p_primary_muscles is null
    or p_secondary_muscles is null
    or cardinality(p_primary_muscles) = 0
    or exists (
      select 1
      from unnest(p_primary_muscles || p_secondary_muscles) as muscle(code)
      where not exists (select 1 from public.muscle_groups where muscle_groups.code = muscle.code)
    )
    or (
      select count(*) <> count(distinct muscle.code)
      from unnest(p_primary_muscles || p_secondary_muscles) as muscle(code)
    ) then
    raise exception using errcode = 'CE003', message = 'validation_failed';
  end if;

  return v_name;
end;
$$;

revoke all on function private.validate_custom_exercise(text, public.equipment_type, text[], text[])
  from public, anon, authenticated, service_role;

create or replace function private.create_custom_exercise_for_current_user(
  p_exercise_id uuid,
  p_name text,
  p_equipment public.equipment_type,
  p_primary_muscles text[],
  p_secondary_muscles text[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text;
  v_constraint text;
begin
  if v_user_id is null then
    raise exception using errcode = 'CE004', message = 'unauthenticated';
  end if;

  v_name := private.validate_custom_exercise(p_name, p_equipment, p_primary_muscles, p_secondary_muscles);
  if p_exercise_id is null then
    raise exception using errcode = 'CE003', message = 'validation_failed';
  end if;

  -- Serializes the creates of one user, so that a parallel retry sees the stored exercise and not only its name.
  perform pg_advisory_xact_lock(
    hashtextextended('perfect-training-planner:custom-exercise:' || v_user_id::text, 0)
  );

  if exists (select 1 from public.exercises where exercises.id = p_exercise_id) then
    if exists (
      select 1
      from public.exercises
      where exercises.id = p_exercise_id
        and exercises.owner_id = v_user_id
        and exercises.name = v_name
        and exercises.deleted_at is null
    ) then
      return p_exercise_id;
    end if;
    raise exception using errcode = 'CE003', message = 'validation_failed';
  end if;

  if exists (
    select 1
    from public.exercises
    where lower(exercises.name) = lower(v_name)
      and (exercises.owner_id is null or exercises.owner_id = v_user_id)
      and exercises.deleted_at is null
  ) then
    raise exception using errcode = 'CE001', message = 'name_taken';
  end if;

  begin
    insert into public.exercises (id, owner_id, name, equipment)
    values (p_exercise_id, v_user_id, v_name, p_equipment);
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'exercises_owner_name_key' then
        raise exception using errcode = 'CE001', message = 'name_taken';
      end if;
      -- Another user stored the same ID at the same time.
      raise exception using errcode = 'CE003', message = 'validation_failed';
  end;

  insert into public.exercise_muscle_groups (exercise_id, muscle_group_code, role)
  select p_exercise_id, muscle.code, 'primary'::public.exercise_muscle_role
  from unnest(p_primary_muscles) as muscle(code)
  union all
  select p_exercise_id, muscle.code, 'secondary'::public.exercise_muscle_role
  from unnest(p_secondary_muscles) as muscle(code);

  return p_exercise_id;
end;
$$;

create function private.update_custom_exercise_for_current_user(
  p_exercise_id uuid,
  p_name text,
  p_equipment public.equipment_type,
  p_primary_muscles text[],
  p_secondary_muscles text[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text;
begin
  if v_user_id is null then
    raise exception using errcode = 'CE004', message = 'unauthenticated';
  end if;

  v_name := private.validate_custom_exercise(p_name, p_equipment, p_primary_muscles, p_secondary_muscles);
  if p_exercise_id is null then
    raise exception using errcode = 'CE003', message = 'validation_failed';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('perfect-training-planner:custom-exercise:' || v_user_id::text, 0)
  );

  if not exists (
    select 1
    from public.exercises
    where exercises.id = p_exercise_id
      and exercises.owner_id = v_user_id
      and exercises.deleted_at is null
  ) then
    raise exception using errcode = 'CE002', message = 'not_found';
  end if;

  if exists (
    select 1
    from public.exercises
    where exercises.id <> p_exercise_id
      and lower(exercises.name) = lower(v_name)
      and (exercises.owner_id is null or exercises.owner_id = v_user_id)
      and exercises.deleted_at is null
  ) then
    raise exception using errcode = 'CE001', message = 'name_taken';
  end if;

  update public.exercises
  set name = v_name, equipment = p_equipment
  where exercises.id = p_exercise_id;

  delete from public.exercise_muscle_groups
  where exercise_muscle_groups.exercise_id = p_exercise_id;

  insert into public.exercise_muscle_groups (exercise_id, muscle_group_code, role)
  select p_exercise_id, muscle.code, 'primary'::public.exercise_muscle_role
  from unnest(p_primary_muscles) as muscle(code)
  union all
  select p_exercise_id, muscle.code, 'secondary'::public.exercise_muscle_role
  from unnest(p_secondary_muscles) as muscle(code);

  return p_exercise_id;
end;
$$;

create function public.update_custom_exercise(
  p_exercise_id uuid,
  p_name text,
  p_equipment public.equipment_type,
  p_primary_muscles text[],
  p_secondary_muscles text[]
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.update_custom_exercise_for_current_user(
    p_exercise_id, p_name, p_equipment, p_primary_muscles, p_secondary_muscles
  );
$$;

create function private.delete_custom_exercise_for_current_user(p_exercise_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = 'CE004', message = 'unauthenticated';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('perfect-training-planner:custom-exercise:' || v_user_id::text, 0)
  );

  if not exists (
    select 1
    from public.exercises
    where exercises.id = p_exercise_id
      and exercises.owner_id = v_user_id
  ) then
    raise exception using errcode = 'CE002', message = 'not_found';
  end if;

  update public.exercises
  set deleted_at = now()
  where exercises.id = p_exercise_id
    and exercises.deleted_at is null;

  delete from public.ai_exercise_preferences
  where ai_exercise_preferences.user_id = v_user_id
    and ai_exercise_preferences.exercise_id = p_exercise_id;

  return p_exercise_id;
end;
$$;

create function public.delete_custom_exercise(p_exercise_id uuid)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.delete_custom_exercise_for_current_user(p_exercise_id);
$$;

revoke all on function private.update_custom_exercise_for_current_user(uuid, text, public.equipment_type, text[], text[])
  from public, anon, service_role;
revoke all on function public.update_custom_exercise(uuid, text, public.equipment_type, text[], text[])
  from public, anon, service_role;
grant execute on function private.update_custom_exercise_for_current_user(uuid, text, public.equipment_type, text[], text[])
  to authenticated;
grant execute on function public.update_custom_exercise(uuid, text, public.equipment_type, text[], text[])
  to authenticated;
revoke all on function private.delete_custom_exercise_for_current_user(uuid)
  from public, anon, service_role;
revoke all on function public.delete_custom_exercise(uuid)
  from public, anon, service_role;
grant execute on function private.delete_custom_exercise_for_current_user(uuid)
  to authenticated;
grant execute on function public.delete_custom_exercise(uuid)
  to authenticated;

-- The replaced functions below keep their owner and grants.

create or replace function public.save_manual_planned_workout(
  p_exercises jsonb,
  p_replace_existing boolean,
  p_expected_workout_id uuid default null,
  p_expected_revision integer default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_current_workout_id uuid;
  v_current_revision integer;
  v_new_workout_id uuid;
  v_exercise record;
begin
  if v_user_id is null then
    raise exception using errcode = 'MW004', message = 'unauthenticated';
  end if;

  if p_exercises is null
    or jsonb_typeof(p_exercises) <> 'array'
    or jsonb_array_length(p_exercises) = 0
    or jsonb_array_length(p_exercises) > 20
    or p_replace_existing is null
    or ((p_expected_workout_id is null) <> (p_expected_revision is null))
    or (p_expected_revision is not null and p_expected_revision < 1) then
    raise exception using errcode = 'MW003', message = 'validation_failed';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_exercises) as item(value)
    where jsonb_typeof(item.value) <> 'object'
      or case
        when jsonb_typeof(item.value) = 'object' then
          (select array_agg(key order by key) from jsonb_object_keys(item.value) as key)
            is distinct from array['exercise_id', 'reps', 'sets']::text[]
        else true
      end
      or jsonb_typeof(item.value -> 'exercise_id') <> 'string'
      or jsonb_typeof(item.value -> 'sets') <> 'number'
      or jsonb_typeof(item.value -> 'reps') <> 'number'
      or (item.value ->> 'exercise_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or (item.value ->> 'sets') !~ '^[1-9][0-9]*$'
      or (item.value ->> 'reps') !~ '^[1-9][0-9]*$'
      or length(item.value ->> 'sets') > 2
      or length(item.value ->> 'reps') > 3
  ) then
    raise exception using errcode = 'MW003', message = 'validation_failed';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_exercises) as item(value)
    group by item.value ->> 'exercise_id'
    having count(*) > 1
  ) or exists (
    select 1
    from jsonb_array_elements(p_exercises) as item(value)
    where not exists (
      select 1
      from public.exercises exercise
      where exercise.id = (item.value ->> 'exercise_id')::uuid
        and exercise.deleted_at is null
    )
  ) then
    raise exception using errcode = 'MW003', message = 'validation_failed';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('perfect-training-planner:planned-workout:' || v_user_id::text, 0)
  );

  select workout.id, workout.revision
  into v_current_workout_id, v_current_revision
  from public.workouts workout
  where workout.user_id = v_user_id
    and workout.status = 'planned'
  for update;

  if p_expected_workout_id is null and v_current_workout_id is null and not p_replace_existing then
    null;
  elsif p_expected_workout_id is null and v_current_workout_id is not null then
    raise exception using errcode = 'MW001', message = 'confirmation_required';
  elsif p_expected_workout_id is not null
    and (
      v_current_workout_id is null
      or v_current_workout_id <> p_expected_workout_id
      or v_current_revision <> p_expected_revision
    ) then
    raise exception using errcode = 'MW002', message = 'stale_plan';
  elsif p_expected_workout_id = v_current_workout_id
    and p_expected_revision = v_current_revision
    and p_replace_existing then
    delete from public.workouts
    where id = v_current_workout_id;
  else
    raise exception using errcode = 'MW003', message = 'validation_failed';
  end if;

  insert into public.workouts (user_id, status, origin)
  values (v_user_id, 'planned', 'manual')
  returning id into v_new_workout_id;

  for v_exercise in
    select
      (item.value ->> 'exercise_id')::uuid as exercise_id,
      (item.value ->> 'sets')::integer as sets,
      (item.value ->> 'reps')::integer as reps,
      item.ordinality - 1 as position
    from jsonb_array_elements(p_exercises) with ordinality as item(value, ordinality)
  loop
    insert into public.workout_exercises (workout_id, exercise_id, position, sets, reps)
    values (v_new_workout_id, v_exercise.exercise_id, v_exercise.position, v_exercise.sets, v_exercise.reps);
  end loop;

  return v_new_workout_id;
end;
$$;

create or replace function public.save_ai_planned_workout(
  p_exercises jsonb,
  p_replace_existing boolean,
  p_expected_workout_id uuid default null,
  p_expected_revision integer default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_current_workout_id uuid;
  v_current_revision integer;
  v_new_workout_id uuid;
  v_exercise record;
begin
  if v_user_id is null then
    raise exception using errcode = 'AW004', message = 'unauthenticated';
  end if;

  if p_exercises is null
    or jsonb_typeof(p_exercises) <> 'array'
    or jsonb_array_length(p_exercises) = 0
    or jsonb_array_length(p_exercises) > 20
    or p_replace_existing is null
    or ((p_expected_workout_id is null) <> (p_expected_revision is null))
    or (p_expected_revision is not null and p_expected_revision < 1) then
    raise exception using errcode = 'AW003', message = 'validation_failed';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_exercises) as item(value)
    where jsonb_typeof(item.value) <> 'object'
      or case
        when jsonb_typeof(item.value) = 'object' then
          (select array_agg(key order by key) from jsonb_object_keys(item.value) as key)
            is distinct from array['exercise_id', 'reps', 'sets']::text[]
        else true
      end
      or jsonb_typeof(item.value -> 'exercise_id') <> 'string'
      or jsonb_typeof(item.value -> 'sets') <> 'number'
      or jsonb_typeof(item.value -> 'reps') <> 'number'
      or (item.value ->> 'exercise_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or (item.value ->> 'sets') !~ '^[1-9][0-9]*$'
      or (item.value ->> 'reps') !~ '^[1-9][0-9]*$'
      or length(item.value ->> 'sets') > 2
      or length(item.value ->> 'reps') > 3
  ) then
    raise exception using errcode = 'AW003', message = 'validation_failed';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_exercises) as item(value)
    group by item.value ->> 'exercise_id'
    having count(*) > 1
  ) or exists (
    select 1
    from jsonb_array_elements(p_exercises) as item(value)
    where not exists (
      select 1
      from public.exercises exercise
      where exercise.id = (item.value ->> 'exercise_id')::uuid
        and exercise.deleted_at is null
    )
  ) then
    raise exception using errcode = 'AW003', message = 'validation_failed';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('perfect-training-planner:planned-workout:' || v_user_id::text, 0)
  );

  select workout.id, workout.revision
  into v_current_workout_id, v_current_revision
  from public.workouts workout
  where workout.user_id = v_user_id
    and workout.status = 'planned'
  for update;

  if p_expected_workout_id is null and v_current_workout_id is null and not p_replace_existing then
    null;
  elsif p_expected_workout_id is null and v_current_workout_id is not null then
    raise exception using errcode = 'AW001', message = 'confirmation_required';
  elsif p_expected_workout_id is not null
    and (
      v_current_workout_id is null
      or v_current_workout_id <> p_expected_workout_id
      or v_current_revision <> p_expected_revision
    ) then
    raise exception using errcode = 'AW002', message = 'stale_plan';
  elsif p_expected_workout_id = v_current_workout_id
    and p_expected_revision = v_current_revision
    and p_replace_existing then
    delete from public.workouts
    where id = v_current_workout_id;
  else
    raise exception using errcode = 'AW003', message = 'validation_failed';
  end if;

  insert into public.workouts (user_id, status, origin)
  values (v_user_id, 'planned', 'ai')
  returning id into v_new_workout_id;

  for v_exercise in
    select
      (item.value ->> 'exercise_id')::uuid as exercise_id,
      (item.value ->> 'sets')::integer as sets,
      (item.value ->> 'reps')::integer as reps,
      item.ordinality - 1 as position
    from jsonb_array_elements(p_exercises) with ordinality as item(value, ordinality)
  loop
    insert into public.workout_exercises (workout_id, exercise_id, position, sets, reps)
    values (v_new_workout_id, v_exercise.exercise_id, v_exercise.position, v_exercise.sets, v_exercise.reps);
  end loop;

  return v_new_workout_id;
end;
$$;

create or replace function public.update_planned_workout(
  p_expected_workout_id uuid,
  p_expected_revision integer,
  p_exercises jsonb
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_current_workout_id uuid;
  v_current_revision integer;
  v_new_revision integer;
  v_exercise record;
begin
  if v_user_id is null then
    raise exception using errcode = 'PW003', message = 'unauthenticated';
  end if;

  if p_expected_workout_id is null
    or p_expected_revision is null
    or p_expected_revision < 1
    or p_exercises is null
    or jsonb_typeof(p_exercises) <> 'array'
    or jsonb_array_length(p_exercises) = 0
    or jsonb_array_length(p_exercises) > 20 then
    raise exception using errcode = 'PW002', message = 'validation_failed';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_exercises) as item(value)
    where jsonb_typeof(item.value) <> 'object'
      or case
        when jsonb_typeof(item.value) = 'object' then
          (select array_agg(key order by key) from jsonb_object_keys(item.value) as key)
            is distinct from array['exercise_id', 'reps', 'sets']::text[]
        else true
      end
      or jsonb_typeof(item.value -> 'exercise_id') <> 'string'
      or jsonb_typeof(item.value -> 'sets') <> 'number'
      or jsonb_typeof(item.value -> 'reps') <> 'number'
      or (item.value ->> 'exercise_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or (item.value ->> 'sets') !~ '^[1-9][0-9]*$'
      or (item.value ->> 'reps') !~ '^[1-9][0-9]*$'
      or length(item.value ->> 'sets') > 2
      or length(item.value ->> 'reps') > 3
  ) then
    raise exception using errcode = 'PW002', message = 'validation_failed';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_exercises) as item(value)
    group by item.value ->> 'exercise_id'
    having count(*) > 1
  ) or exists (
    select 1
    from jsonb_array_elements(p_exercises) as item(value)
    where not exists (
      select 1
      from public.exercises exercise
      where exercise.id = (item.value ->> 'exercise_id')::uuid
    )
  ) then
    raise exception using errcode = 'PW002', message = 'validation_failed';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('perfect-training-planner:planned-workout:' || v_user_id::text, 0)
  );

  select workout.id, workout.revision
  into v_current_workout_id, v_current_revision
  from public.workouts workout
  where workout.user_id = v_user_id
    and workout.status = 'planned'
  for update;

  if v_current_workout_id is null
    or v_current_workout_id <> p_expected_workout_id
    or v_current_revision <> p_expected_revision then
    raise exception using errcode = 'PW001', message = 'stale_plan';
  end if;

  -- A deleted exercise can stay in the workout that already contains it, but cannot be added to it.
  if exists (
    select 1
    from jsonb_array_elements(p_exercises) as item(value)
    join public.exercises exercise on exercise.id = (item.value ->> 'exercise_id')::uuid
    where exercise.deleted_at is not null
      and not exists (
        select 1
        from public.workout_exercises saved
        where saved.workout_id = v_current_workout_id
          and saved.exercise_id = exercise.id
      )
  ) then
    raise exception using errcode = 'PW002', message = 'validation_failed';
  end if;

  delete from public.workout_exercises
  where workout_id = v_current_workout_id;

  for v_exercise in
    select
      (item.value ->> 'exercise_id')::uuid as exercise_id,
      (item.value ->> 'sets')::integer as sets,
      (item.value ->> 'reps')::integer as reps,
      item.ordinality - 1 as position
    from jsonb_array_elements(p_exercises) with ordinality as item(value, ordinality)
  loop
    insert into public.workout_exercises (workout_id, exercise_id, position, sets, reps)
    values (v_current_workout_id, v_exercise.exercise_id, v_exercise.position, v_exercise.sets, v_exercise.reps);
  end loop;

  update public.workouts
  set revision = revision
  where id = v_current_workout_id
  returning revision into v_new_revision;

  return v_new_revision;
end;
$$;

create or replace function private.set_ai_exercise_preference_for_current_user(
  p_exercise_id uuid,
  p_preference public.ai_exercise_preference default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception using errcode = 'AR004', message = 'unauthenticated'; end if;
  if p_exercise_id is null or not exists (
    select 1 from public.exercises exercise
    where exercise.id = p_exercise_id and (exercise.owner_id is null or exercise.owner_id = v_user_id)
      and exercise.deleted_at is null
  ) then
    raise exception using errcode = 'AR003', message = 'validation_failed';
  end if;
  if p_preference is null then
    delete from public.ai_exercise_preferences where user_id = v_user_id and exercise_id = p_exercise_id;
  else
    insert into public.ai_exercise_preferences (user_id, exercise_id, preference) values (v_user_id, p_exercise_id, p_preference)
    on conflict (user_id, exercise_id) do update set preference = excluded.preference;
  end if;
end;
$$;
