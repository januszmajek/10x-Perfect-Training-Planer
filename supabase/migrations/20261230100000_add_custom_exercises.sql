-- Private custom exercises. A null owner marks a preset exercise. A non-null owner marks an exercise that only that
-- user can see and use. Clients keep read-only access to the catalogue tables and write through
-- public.create_custom_exercise.

alter table public.exercises
  add column owner_id uuid,
  add constraint exercises_owner_id_fkey foreign key (owner_id)
    references auth.users (id)
    on update restrict
    on delete cascade,
  alter column slug drop not null,
  add constraint exercises_slug_owner_check check ((owner_id is null) = (slug is not null)),
  add constraint exercises_custom_name_check check (
    owner_id is null
    or (
      char_length(name) between 1 and 80
      and name !~ '[[:cntrl:]]'
      and name = btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'), ' ')
    )
  ),
  drop constraint exercises_name_key;

create unique index exercises_preset_name_key
  on public.exercises (lower(name))
  where owner_id is null;

-- This index also supports the cascade from auth.users, because owner_id is its first column.
create unique index exercises_owner_name_key
  on public.exercises (owner_id, lower(name))
  where owner_id is not null;

-- Account deletion removes custom exercises, so their tags must go with them.
-- public.workout_exercises still restricts the delete of an exercise that a workout uses.
alter table public.exercise_muscle_groups
  drop constraint exercise_muscle_groups_exercise_id_fkey,
  add constraint exercise_muscle_groups_exercise_id_fkey foreign key (exercise_id)
    references public.exercises (id)
    on update restrict
    on delete cascade;

-- The cascades from auth.users run in the order of the internal trigger names, which depends on object IDs. When the
-- exercises go first, the references that restrict their delete would stop the account deletion. This trigger removes
-- those references first, but only when the owner is already deleted.
create function private.clear_deleted_owner_exercise_references()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.owner_id is not null and not exists (select 1 from auth.users where users.id = old.owner_id) then
    delete from public.workouts where workouts.user_id = old.owner_id;
    delete from public.ai_workout_proposals where ai_workout_proposals.user_id = old.owner_id;
    delete from public.ai_exercise_preferences where ai_exercise_preferences.user_id = old.owner_id;
  end if;
  return old;
end;
$$;

revoke all on function private.clear_deleted_owner_exercise_references() from public, anon, authenticated, service_role;

create trigger clear_deleted_owner_exercise_references
  before delete on public.exercises
  for each row execute function private.clear_deleted_owner_exercise_references();

alter policy "Authenticated users can read exercises"
  on public.exercises
  using (owner_id is null or owner_id = (select auth.uid()));

-- The subquery is uncorrelated, so Postgres reads the visible exercises once for each query. The exercise policy above
-- applies inside it.
alter policy "Authenticated users can read exercise muscle groups"
  on public.exercise_muscle_groups
  using (exercise_id in (select exercises.id from public.exercises));

-- Foreign keys ignore RLS, so direct writes must check that the caller can see the exercise.
alter policy "Owners can create planned workout exercises"
  on public.workout_exercises
  with check (
    exists (
      select 1
      from public.workouts
      where workouts.id = workout_exercises.workout_id
        and workouts.user_id = (select auth.uid())
        and workouts.status = 'planned'
    )
    and exists (
      select 1
      from public.exercises
      where exercises.id = workout_exercises.exercise_id
    )
  );

alter policy "Owners can update planned workout exercises"
  on public.workout_exercises
  with check (
    exists (
      select 1
      from public.workouts
      where workouts.id = workout_exercises.workout_id
        and workouts.user_id = (select auth.uid())
        and workouts.status = 'planned'
    )
    and exists (
      select 1
      from public.exercises
      where exercises.id = workout_exercises.exercise_id
    )
  );

create function private.create_custom_exercise_for_current_user(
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

  v_name := btrim(regexp_replace(p_name, '[[:space:]]+', ' ', 'g'), ' ');

  if p_exercise_id is null
    or v_name is null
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

create function public.create_custom_exercise(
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
  select private.create_custom_exercise_for_current_user(
    p_exercise_id, p_name, p_equipment, p_primary_muscles, p_secondary_muscles
  );
$$;

revoke all on function private.create_custom_exercise_for_current_user(uuid, text, public.equipment_type, text[], text[])
  from public, anon, service_role;
revoke all on function public.create_custom_exercise(uuid, text, public.equipment_type, text[], text[])
  from public, anon, service_role;
grant execute on function private.create_custom_exercise_for_current_user(uuid, text, public.equipment_type, text[], text[])
  to authenticated;
grant execute on function public.create_custom_exercise(uuid, text, public.equipment_type, text[], text[])
  to authenticated;

-- The functions below run as their owner and skip RLS, so each one checks the exercise owner itself.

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

create or replace function private.record_ai_workout_proposal_for_current_user(
  p_exercise_ids uuid[],
  p_rerolled_from_proposal_id uuid
)
returns table (proposal_id uuid, lineage_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_proposal_id uuid;
  v_lineage_id uuid;
begin
  if v_user_id is null then raise exception using errcode = 'AR004', message = 'unauthenticated'; end if;
  if p_exercise_ids is null or cardinality(p_exercise_ids) not between 3 and 7
    or cardinality(p_exercise_ids) <> (select count(distinct id) from unnest(p_exercise_ids) as id)
    or exists (
      select 1
      from unnest(p_exercise_ids) as requested(exercise_id)
      where not exists (
        select 1 from public.exercises exercise
        where exercise.id = requested.exercise_id and (exercise.owner_id is null or exercise.owner_id = v_user_id)
      )
    ) then
    raise exception using errcode = 'AR003', message = 'validation_failed';
  end if;
  if p_rerolled_from_proposal_id is not null then
    select proposal.lineage_id into v_lineage_id
    from public.ai_workout_proposals proposal
    where proposal.id = p_rerolled_from_proposal_id and proposal.user_id = v_user_id and proposal.expires_at > now();
    if v_lineage_id is null then raise exception using errcode = 'AR002', message = 'proposal_not_available'; end if;
  else
    v_lineage_id := gen_random_uuid();
  end if;
  insert into public.ai_workout_proposals (user_id, lineage_id, rerolled_from_proposal_id)
  values (v_user_id, v_lineage_id, p_rerolled_from_proposal_id)
  returning id into v_proposal_id;
  insert into public.ai_workout_proposal_exercises (proposal_id, exercise_id, position)
  select v_proposal_id, id, ordinality - 1 from unnest(p_exercise_ids) with ordinality as item(id, ordinality);
  if p_rerolled_from_proposal_id is not null then
    insert into public.ai_workout_proposal_events (proposal_id, user_id, event_type)
    values (p_rerolled_from_proposal_id, v_user_id, 'reroll');
  end if;
  return query select v_proposal_id, v_lineage_id;
end;
$$;

create or replace function private.append_ai_workout_proposal_event_for_current_user(
  p_proposal_id uuid, p_event_type public.ai_proposal_event_type, p_exercise_id uuid default null,
  p_replacement_exercise_id uuid default null, p_workout_id uuid default null
) returns void language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception using errcode = 'AR004', message = 'unauthenticated'; end if;
  if not exists (
    select 1 from public.ai_workout_proposals
    where id = p_proposal_id and user_id = v_user_id and expires_at > now()
  ) then
    raise exception using errcode = 'AR002', message = 'proposal_not_available';
  end if;
  if exists (
    select 1
    from unnest(array[p_exercise_id, p_replacement_exercise_id]) as requested(exercise_id)
    where requested.exercise_id is not null
      and not exists (
        select 1 from public.exercises exercise
        where exercise.id = requested.exercise_id and (exercise.owner_id is null or exercise.owner_id = v_user_id)
      )
  ) then
    raise exception using errcode = 'AR003', message = 'validation_failed';
  end if;
  if p_event_type in ('removal', 'retention', 'swap') and not exists (
    select 1 from public.ai_workout_proposal_exercises
    where proposal_id = p_proposal_id and exercise_id = p_exercise_id
  ) then
    raise exception using errcode = 'AR003', message = 'validation_failed';
  end if;
  if p_workout_id is not null and not exists (
    select 1 from public.workouts where id = p_workout_id and user_id = v_user_id
  ) then
    raise exception using errcode = 'AR002', message = 'proposal_not_available';
  end if;
  if p_event_type = 'exposure' then
    insert into public.ai_workout_proposal_events (proposal_id, user_id, event_type)
    values (p_proposal_id, v_user_id, 'exposure')
    on conflict (proposal_id) where event_type = 'exposure' do nothing;
    return;
  end if;
  insert into public.ai_workout_proposal_events (
    proposal_id, user_id, event_type, exercise_id, replacement_exercise_id, workout_id
  ) values (
    p_proposal_id, v_user_id, p_event_type, p_exercise_id, p_replacement_exercise_id, p_workout_id
  );
end;
$$;

-- No caller is left: its public wrapper was removed. It did not check the exercise owner.
drop function private.record_ai_workout_proposal_for_current_user(uuid[]);
