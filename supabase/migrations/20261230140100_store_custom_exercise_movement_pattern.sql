-- A custom exercise stores push, pull, or neither. Each changed function gets a new last argument with the default
-- null, so a Worker that does not send it keeps working. The old signatures go away, so that no overload remains.

alter table public.exercises
  add constraint exercises_neither_owner_check check (
    movement_pattern is distinct from 'neither' or owner_id is not null
  );

drop function public.create_custom_exercise(uuid, text, public.equipment_type, text[], text[]);
drop function private.create_custom_exercise_for_current_user(uuid, text, public.equipment_type, text[], text[]);
drop function public.update_custom_exercise(uuid, text, public.equipment_type, text[], text[]);
drop function private.update_custom_exercise_for_current_user(uuid, text, public.equipment_type, text[], text[]);
drop function private.validate_custom_exercise(text, public.equipment_type, text[], text[]);

-- Returns the stored form of the name. Only the create and update functions call it.
create function private.validate_custom_exercise(
  p_name text,
  p_equipment public.equipment_type,
  p_primary_muscles text[],
  p_secondary_muscles text[],
  p_movement_pattern public.exercise_movement_pattern default null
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
    )
    -- Push, pull, and neither describe an upper-body movement. Null is always accepted, because a Worker without this
    -- argument sends none.
    or (
      p_movement_pattern is not null
      and not exists (
        select 1
        from public.muscle_groups
        where muscle_groups.code = any (p_primary_muscles)
          and muscle_groups.category = 'upper_body'
      )
    ) then
    raise exception using errcode = 'CE003', message = 'validation_failed';
  end if;

  return v_name;
end;
$$;

revoke all on function private.validate_custom_exercise(
  text, public.equipment_type, text[], text[], public.exercise_movement_pattern
) from public, anon, authenticated, service_role;

create function private.create_custom_exercise_for_current_user(
  p_exercise_id uuid,
  p_name text,
  p_equipment public.equipment_type,
  p_primary_muscles text[],
  p_secondary_muscles text[],
  p_movement_pattern public.exercise_movement_pattern default null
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

  v_name := private.validate_custom_exercise(
    p_name, p_equipment, p_primary_muscles, p_secondary_muscles, p_movement_pattern
  );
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
    insert into public.exercises (id, owner_id, name, equipment, movement_pattern)
    values (p_exercise_id, v_user_id, v_name, p_equipment, p_movement_pattern);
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

create function public.create_custom_exercise(
  p_exercise_id uuid,
  p_name text,
  p_equipment public.equipment_type,
  p_primary_muscles text[],
  p_secondary_muscles text[],
  p_movement_pattern public.exercise_movement_pattern default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.create_custom_exercise_for_current_user(
    p_exercise_id, p_name, p_equipment, p_primary_muscles, p_secondary_muscles, p_movement_pattern
  );
$$;

create function private.update_custom_exercise_for_current_user(
  p_exercise_id uuid,
  p_name text,
  p_equipment public.equipment_type,
  p_primary_muscles text[],
  p_secondary_muscles text[],
  p_movement_pattern public.exercise_movement_pattern default null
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

  v_name := private.validate_custom_exercise(
    p_name, p_equipment, p_primary_muscles, p_secondary_muscles, p_movement_pattern
  );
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
  set name = v_name, equipment = p_equipment, movement_pattern = p_movement_pattern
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
  p_secondary_muscles text[],
  p_movement_pattern public.exercise_movement_pattern default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.update_custom_exercise_for_current_user(
    p_exercise_id, p_name, p_equipment, p_primary_muscles, p_secondary_muscles, p_movement_pattern
  );
$$;

revoke all on function private.create_custom_exercise_for_current_user(
  uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern
) from public, anon, service_role;
grant execute on function private.create_custom_exercise_for_current_user(
  uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern
) to authenticated;
revoke all on function public.create_custom_exercise(
  uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern
) from public, anon, service_role;
grant execute on function public.create_custom_exercise(
  uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern
) to authenticated;
revoke all on function private.update_custom_exercise_for_current_user(
  uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern
) from public, anon, service_role;
grant execute on function private.update_custom_exercise_for_current_user(
  uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern
) to authenticated;
revoke all on function public.update_custom_exercise(
  uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern
) from public, anon, service_role;
grant execute on function public.update_custom_exercise(
  uuid, text, public.equipment_type, text[], text[], public.exercise_movement_pattern
) to authenticated;
