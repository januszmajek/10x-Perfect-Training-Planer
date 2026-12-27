-- Returns one page of the caller's completed workouts, newest first, that train every muscle in p_muscles and use any
-- equipment in p_equipment. An empty list means no filter. It compares exercise ids, so Postgres reads one index per
-- workout instead of three tables.
create function public.find_completed_workouts(
  p_muscles text[],
  p_equipment public.equipment_type[],
  p_limit integer,
  p_completed_from timestamp with time zone default null,
  p_completed_before timestamp with time zone default null,
  p_cursor_completed_at timestamp with time zone default null,
  p_cursor_id uuid default null
)
returns table (id uuid, completed_at timestamp with time zone)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_muscles is null or cardinality(p_muscles) > 16
    or p_equipment is null or cardinality(p_equipment) > 16
    or p_limit is null or p_limit not between 1 and 100
    or (p_cursor_completed_at is null) <> (p_cursor_id is null) then
    raise exception using errcode = '22023', message = 'validation_failed';
  end if;

  return query
  select workout.id, workout.completed_at
  from public.workouts workout
  where workout.user_id = (select auth.uid())
    and workout.status = 'completed'
    and (p_completed_from is null or workout.completed_at >= p_completed_from)
    and (p_completed_before is null or workout.completed_at < p_completed_before)
    and (p_cursor_id is null or (workout.completed_at, workout.id) < (p_cursor_completed_at, p_cursor_id))
    and not exists (
      select 1
      from (
        -- A muscle without exercises keeps one row with a null id, which no workout matches.
        select array_agg(tag.exercise_id) as exercise_ids
        from unnest(p_muscles) as muscle(code)
        left join public.exercise_muscle_groups tag on tag.muscle_group_code = muscle.code
        group by muscle.code
        -- The rarest muscle first: it rejects the most workouts.
        order by count(*)
      ) wanted
      where not exists (
        select 1
        from public.workout_exercises item
        where item.workout_id = workout.id and item.exercise_id = any (wanted.exercise_ids)
      )
    )
    and (
      cardinality(p_equipment) = 0
      or exists (
        select 1
        from public.workout_exercises item
        where item.workout_id = workout.id
          and item.exercise_id = any (
            array(select exercise.id from public.exercises exercise where exercise.equipment = any (p_equipment))
          )
      )
    )
  order by workout.completed_at desc, workout.id desc
  limit p_limit;
end;
$$;

revoke all on function public.find_completed_workouts(
  text[], public.equipment_type[], integer, timestamp with time zone, timestamp with time zone, timestamp with time zone, uuid
) from public, anon;
grant execute on function public.find_completed_workouts(
  text[], public.equipment_type[], integer, timestamp with time zone, timestamp with time zone, timestamp with time zone, uuid
) to authenticated;
