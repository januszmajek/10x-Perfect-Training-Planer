-- Preset exercises get a Polish name. Custom exercises have none, and a new custom name cannot equal a Polish preset
-- name. Apply this migration before a Worker that reads name_pl. The earlier Worker works with this schema.

alter table public.exercises
  add column name_pl text;

update public.exercises
set name_pl = polish.name_pl
from (
  values
    ('barbell-bench-press', 'Wyciskanie sztangi na ławce poziomej'),
    ('incline-dumbbell-press', 'Wyciskanie hantli na ławce skośnej'),
    ('cable-chest-fly', 'Rozpiętki na wyciągu'),
    ('push-up', 'Pompki'),
    ('machine-chest-press', 'Wyciskanie na maszynie siedząc'),
    ('parallel-bar-dip', 'Pompki na poręczach'),
    ('pull-up', 'Podciąganie nachwytem'),
    ('lat-pulldown', 'Ściąganie drążka wyciągu górnego'),
    ('one-arm-dumbbell-row', 'Wiosłowanie hantlem jednorącz'),
    ('straight-arm-pulldown', 'Przenoszenie drążka wyciągu na prostych rękach'),
    ('seated-cable-row', 'Przyciąganie uchwytu wyciągu dolnego siedząc'),
    ('chest-supported-dumbbell-row', 'Wiosłowanie hantlami w podporze na ławce'),
    ('barbell-bent-over-row', 'Wiosłowanie sztangą w opadzie'),
    ('inverted-row', 'Wiosłowanie odwrócone'),
    ('conventional-deadlift', 'Martwy ciąg klasyczny'),
    ('romanian-deadlift', 'Martwy ciąg rumuński'),
    ('back-extension', 'Prostowanie tułowia na ławce rzymskiej'),
    ('overhead-barbell-press', 'Wyciskanie sztangi nad głowę'),
    ('seated-dumbbell-shoulder-press', 'Wyciskanie hantli nad głowę siedząc'),
    ('landmine-press', 'Wyciskanie półsztangi'),
    ('dumbbell-lateral-raise', 'Unoszenie hantli bokiem'),
    ('cable-lateral-raise', 'Unoszenie ramienia bokiem na wyciągu'),
    ('machine-lateral-raise', 'Unoszenie ramion bokiem na maszynie'),
    ('reverse-pec-deck', 'Odwrotne rozpiętki na maszynie'),
    ('face-pull', 'Przyciąganie liny wyciągu do twarzy'),
    ('bent-over-dumbbell-reverse-fly', 'Odwrotne rozpiętki z hantlami w opadzie'),
    ('barbell-curl', 'Uginanie ramion ze sztangą'),
    ('incline-dumbbell-curl', 'Uginanie ramion z hantlami na ławce skośnej'),
    ('cable-curl', 'Uginanie ramion na wyciągu'),
    ('hammer-curl', 'Uginanie ramion z hantlami chwytem młotkowym'),
    ('cable-triceps-pushdown', 'Prostowanie ramion na wyciągu'),
    ('overhead-dumbbell-triceps-extension', 'Wyciskanie francuskie hantla nad głową'),
    ('close-grip-bench-press', 'Wyciskanie sztangi wąskim chwytem'),
    ('wrist-curl', 'Uginanie nadgarstków'),
    ('reverse-wrist-curl', 'Odwrotne uginanie nadgarstków'),
    ('farmers-carry', 'Spacer farmera'),
    ('back-squat', 'Przysiad ze sztangą na plecach'),
    ('front-squat', 'Przysiad ze sztangą z przodu'),
    ('leg-press', 'Wypychanie ciężaru na suwnicy'),
    ('leg-extension', 'Prostowanie nóg na maszynie'),
    ('bulgarian-split-squat', 'Przysiad bułgarski'),
    ('lying-leg-curl', 'Uginanie nóg leżąc'),
    ('seated-leg-curl', 'Uginanie nóg siedząc'),
    ('barbell-hip-thrust', 'Hip thrust ze sztangą'),
    ('cable-pull-through', 'Przeciąganie liny wyciągu między nogami'),
    ('standing-calf-raise', 'Wspięcia na palce stojąc'),
    ('seated-calf-raise', 'Wspięcia na palce siedząc'),
    ('leg-press-calf-raise', 'Wspięcia na palce na suwnicy'),
    ('machine-hip-adduction', 'Przywodzenie nóg na maszynie'),
    ('copenhagen-plank', 'Plank kopenhaski'),
    ('sumo-deadlift', 'Martwy ciąg sumo'),
    ('plank', 'Plank'),
    ('dead-bug', 'Martwy robak'),
    ('hanging-knee-raise', 'Unoszenie kolan w zwisie'),
    ('ab-wheel-rollout', 'Wyjazdy z kółkiem'),
    ('cable-crunch', 'Spięcia brzucha na wyciągu'),
    ('kettlebell-swing', 'Wymachy z kettlebell'),
    ('resistance-band-pull-apart', 'Rozciąganie gumy na boki')
) as polish(slug, name_pl)
where exercises.slug = polish.slug;

-- The first check fails this migration when a preset got no name above.
alter table public.exercises
  add constraint exercises_name_pl_owner_check check ((owner_id is null) = (name_pl is not null)),
  add constraint exercises_name_pl_format_check check (
    name_pl is null
    or (
      char_length(name_pl) between 1 and 80
      and name_pl !~ '[[:cntrl:]]'
      and name_pl = btrim(regexp_replace(name_pl, '[[:space:]]+', ' ', 'g'), ' ')
    )
  );

create unique index exercises_preset_name_pl_key
  on public.exercises (lower(name_pl));

-- The signatures do not change, so the grants of both functions stay.
create or replace function private.create_custom_exercise_for_current_user(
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
    where (lower(exercises.name) = lower(v_name) or lower(exercises.name_pl) = lower(v_name))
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

create or replace function private.update_custom_exercise_for_current_user(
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
      and (
        lower(exercises.name) = lower(v_name)
        -- An exercise can already have the Polish name of a preset. Its owner can still edit it under that name.
        or (
          lower(exercises.name_pl) = lower(v_name)
          and not exists (
            select 1
            from public.exercises as edited
            where edited.id = p_exercise_id
              and edited.name = v_name
          )
        )
      )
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
