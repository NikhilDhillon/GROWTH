-- Nutrition logging, weekly review decisions and private machine reference photos.
-- Forward-only and safe to rerun. Every table is owner-only through RLS; nothing here is
-- read by friend projections, leaderboards, split sync or any security-definer social view.
begin;

-- ---------------------------------------------------------------- shared guards

-- Updates never move a row to another owner or identity, and always advance the revision,
-- so guarded edits (`where revision = expected`) reject stale writers.
create or replace function public.nutrition_guard_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id is distinct from old.user_id then raise exception 'Records cannot change owner.'; end if;
  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.nutrition_guard_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.revision := 1;
  new.updated_at := now();
  return new;
end;
$$;

-- One lock per owner and calendar date serializes food edits against day confirmation.
create or replace function public.nutrition_lock_day(p_user uuid, p_date date)
returns void language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('growth:nutrition:' || p_user::text || ':' || p_date::text, 0));
$$;

-- ---------------------------------------------------------------- goals and preferences

create table if not exists public.nutrition_goals (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  effective_date date not null,
  mode text not null check (mode in ('track', 'gain', 'maintain', 'lose')),
  calorie_target integer check (calorie_target is null or calorie_target between 1 and 15000),
  protein_target_g numeric(6,1) check (protein_target_g is null or (protein_target_g > 0 and protein_target_g <= 1000)),
  water_target_ml numeric(8,2) check (water_target_ml is null or (water_target_ml > 0 and water_target_ml <= 10000)),
  -- Signed pounds per week, unrounded; the client converts from the body-weight unit.
  weekly_rate_min_lb double precision check (weekly_rate_min_lb is null or abs(weekly_rate_min_lb) <= 5),
  weekly_rate_max_lb double precision check (weekly_rate_max_lb is null or abs(weekly_rate_max_lb) <= 5),
  calorie_step_kcal integer check (calorie_step_kcal is null or calorie_step_kcal between 1 and 1000),
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint nutrition_goal_range_complete check ((weekly_rate_min_lb is null) = (weekly_rate_max_lb is null)),
  constraint nutrition_goal_range_ordered check (weekly_rate_min_lb is null or weekly_rate_min_lb <= weekly_rate_max_lb),
  unique (user_id, effective_date)
);

create table if not exists public.nutrition_preferences (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  water_unit text not null default 'ml' check (water_unit in ('ml', 'l', 'floz')),
  bottle_ml numeric(8,2) check (bottle_ml is null or (bottle_ml > 0 and bottle_ml <= 5000)),
  guidance_enabled boolean not null default false,
  revision integer not null default 1,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- food

create table if not exists public.food_entries (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entry_date date not null,
  name text check (name is null or char_length(name) between 1 and 80),
  -- Null is unknown, never zero.
  kcal numeric(8,1) check (kcal is null or (kcal >= 0 and kcal <= 20000)),
  protein_g numeric(7,1) check (protein_g is null or (protein_g >= 0 and protein_g <= 2000)),
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- At least one known, positive amount: no empty or accidental all-zero entries.
  constraint food_entry_has_amount check (coalesce(kcal, 0) > 0 or coalesce(protein_g, 0) > 0)
);
create index if not exists food_entries_owner_date on public.food_entries (user_id, entry_date);

create table if not exists public.food_favorites (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  kcal numeric(8,1) check (kcal is null or (kcal >= 0 and kcal <= 20000)),
  protein_g numeric(7,1) check (protein_g is null or (protein_g >= 0 and protein_g <= 2000)),
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  constraint food_favorite_has_amount check (coalesce(kcal, 0) > 0 or coalesce(protein_g, 0) > 0)
);
create index if not exists food_favorites_owner on public.food_favorites (user_id);

create table if not exists public.nutrition_day_completions (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entry_date date not null,
  calories_complete boolean not null default false,
  protein_complete boolean not null default false,
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, entry_date)
);

-- A metric can be confirmed only with at least one entry and a known value on every entry.
create or replace function public.nutrition_check_completion()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform public.nutrition_lock_day(new.user_id, new.entry_date);
  if new.calories_complete and (
    not exists (select 1 from public.food_entries e where e.user_id = new.user_id and e.entry_date = new.entry_date)
    or exists (select 1 from public.food_entries e where e.user_id = new.user_id and e.entry_date = new.entry_date and e.kcal is null)) then
    raise exception 'Calories can be confirmed only when every food entry has calories.';
  end if;
  if new.protein_complete and (
    not exists (select 1 from public.food_entries e where e.user_id = new.user_id and e.entry_date = new.entry_date)
    or exists (select 1 from public.food_entries e where e.user_id = new.user_id and e.entry_date = new.entry_date and e.protein_g is null)) then
    raise exception 'Protein can be confirmed only when every food entry has protein.';
  end if;
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id then raise exception 'Records cannot change owner.'; end if;
    new.revision := old.revision + 1;
  else
    new.revision := 1;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Food changes reopen the affected confirmations in the same statement. Adding, deleting or
-- moving an entry reopens both metrics; editing reopens only the metrics whose value changed.
create or replace function public.nutrition_reopen_completion()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then perform public.nutrition_lock_day(old.user_id, old.entry_date); end if;
  if tg_op in ('UPDATE', 'INSERT') then perform public.nutrition_lock_day(new.user_id, new.entry_date); end if;
  if tg_op = 'INSERT' then
    update public.nutrition_day_completions set calories_complete = false, protein_complete = false
      where user_id = new.user_id and entry_date = new.entry_date and (calories_complete or protein_complete);
  elsif tg_op = 'DELETE' then
    update public.nutrition_day_completions set calories_complete = false, protein_complete = false
      where user_id = old.user_id and entry_date = old.entry_date and (calories_complete or protein_complete);
  elsif old.entry_date <> new.entry_date then
    update public.nutrition_day_completions set calories_complete = false, protein_complete = false
      where user_id = new.user_id and entry_date in (old.entry_date, new.entry_date) and (calories_complete or protein_complete);
  elsif old.kcal is distinct from new.kcal or old.protein_g is distinct from new.protein_g then
    update public.nutrition_day_completions
      set calories_complete = calories_complete and old.kcal is not distinct from new.kcal,
          protein_complete = protein_complete and old.protein_g is not distinct from new.protein_g
      where user_id = new.user_id and entry_date = new.entry_date and (calories_complete or protein_complete);
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------- water

create table if not exists public.water_drinks (
  -- Client-generated: a retried request finds the drink it already added.
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  drink_date date not null,
  logged_at timestamptz not null default now(),
  -- Canonical millilitres; displays convert, storage never does.
  volume_ml numeric(8,2) not null check (volume_ml > 0 and volume_ml <= 5000),
  created_at timestamptz not null default now()
);
create index if not exists water_drinks_owner_date on public.water_drinks (user_id, drink_date);

create or replace function public.water_drink_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id is distinct from old.user_id or new.id is distinct from old.id then raise exception 'Records cannot change owner.'; end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- supplements

create table if not exists public.supplement_routine_versions (
  id bigint generated always as identity primary key,
  routine_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  effective_date date not null,
  name text not null check (char_length(name) between 1 and 60),
  -- Kept as entered; units are never converted.
  amount text check (amount is null or amount ~ '^[0-9]+([.,][0-9]+)?$'),
  unit text check (unit is null or char_length(unit) between 1 and 20),
  weekdays text[] not null check (cardinality(weekdays) between 1 and 7 and weekdays <@ array['mon','tue','wed','thu','fri','sat','sun']),
  slots text[] not null default '{}' check (cardinality(slots) <= 6),
  note text check (note is null or char_length(note) <= 200),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, routine_id, effective_date)
);

create table if not exists public.supplement_events (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  event_date date not null,
  routine_id uuid,
  slot text check (slot is null or char_length(slot) <= 40),
  status text not null check (status in ('taken', 'skipped')),
  recorded_at timestamptz not null default now(),
  -- Snapshot when recorded, so later routine edits never rewrite history.
  name text not null check (char_length(name) between 1 and 60),
  amount text,
  unit text,
  constraint supplement_event_slot_matches_routine check ((routine_id is null) = (slot is null))
);
create unique index if not exists supplement_events_one_per_slot on public.supplement_events (user_id, event_date, routine_id, slot) where routine_id is not null;
create index if not exists supplement_events_owner_date on public.supplement_events (user_id, event_date);

-- A scheduled event must name one of the owner's own routines.
create or replace function public.supplement_event_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then raise exception 'Records cannot change owner.'; end if;
  if new.routine_id is not null and not exists (
    select 1 from public.supplement_routine_versions v where v.user_id = new.user_id and v.routine_id = new.routine_id) then
    raise exception 'This supplement routine no longer exists.';
  end if;
  return new;
end;
$$;

-- Marks a slot taken or skipped; marking it again replaces the status. One-offs are plain events.
create or replace function public.record_supplement_event(p_event jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare owner_id uuid := auth.uid(); saved public.supplement_events%rowtype;
begin
  if owner_id is null then raise exception 'Please log in again.'; end if;
  if nullif(p_event->>'routine_id', '') is null then
    insert into public.supplement_events (id, user_id, event_date, routine_id, slot, status, recorded_at, name, amount, unit)
      values ((p_event->>'id')::uuid, owner_id, (p_event->>'event_date')::date, null, null, p_event->>'status', coalesce((p_event->>'recorded_at')::timestamptz, now()),
        p_event->>'name', p_event->>'amount', p_event->>'unit')
      on conflict (id) do update set status = excluded.status, recorded_at = excluded.recorded_at
      returning * into saved;
  else
    insert into public.supplement_events (id, user_id, event_date, routine_id, slot, status, recorded_at, name, amount, unit)
      values ((p_event->>'id')::uuid, owner_id, (p_event->>'event_date')::date, (p_event->>'routine_id')::uuid, coalesce(p_event->>'slot', ''), p_event->>'status',
        coalesce((p_event->>'recorded_at')::timestamptz, now()), p_event->>'name', p_event->>'amount', p_event->>'unit')
      on conflict (user_id, event_date, routine_id, slot) where routine_id is not null
      do update set status = excluded.status, recorded_at = excluded.recorded_at
      returning * into saved;
  end if;
  return to_jsonb(saved);
end;
$$;

-- ---------------------------------------------------------------- weekly review decisions

create table if not exists public.nutrition_review_decisions (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  algorithm_version text not null check (char_length(algorithm_version) <= 40),
  goal_id uuid,
  goal_revision integer,
  evidence_key text not null check (char_length(evidence_key) <= 64),
  action text not null check (char_length(action) <= 40),
  decision text not null check (decision in ('applied', 'kept', 'dismissed')),
  applied_goal_id uuid,
  decided_at timestamptz not null default now(),
  primary key (user_id, week_start)
);

-- One decision per account and completed week. Applying writes the new effective-dated goal in
-- the same transaction after rechecking the goal the review was based on; a week that was
-- already applied returns its stored decision, so a repeated tap changes a target once.
create or replace function public.decide_nutrition_review(p_decision jsonb, p_new_goal jsonb, p_expected_goal jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  existing public.nutrition_review_decisions%rowtype;
  current_goal public.nutrition_goals%rowtype;
  saved_goal public.nutrition_goals%rowtype;
  saved public.nutrition_review_decisions%rowtype;
  week date := (p_decision->>'week_start')::date;
  new_date date;
begin
  if owner_id is null then raise exception 'Please log in again.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('growth:nutrition-review:' || owner_id::text, 0));
  select * into existing from public.nutrition_review_decisions where user_id = owner_id and week_start = week;
  if found and existing.decision = 'applied' then
    return jsonb_build_object('decision', to_jsonb(existing), 'goal', null);
  end if;
  if p_decision->>'decision' = 'applied' then
    if p_new_goal is null or p_expected_goal is null then raise exception 'Applying a change needs the new goal.'; end if;
    new_date := (p_new_goal->>'effective_date')::date;
    if new_date <= week + 6 then raise exception 'A change starts after the reviewed week.'; end if;
    select * into current_goal from public.nutrition_goals where user_id = owner_id and effective_date < new_date order by effective_date desc limit 1;
    if not found or current_goal.id <> (p_expected_goal->>'id')::uuid or current_goal.revision <> (p_expected_goal->>'revision')::integer then
      raise exception 'Your goal changed since this review. Reload the review before applying.';
    end if;
    if exists (select 1 from public.nutrition_goals where user_id = owner_id and effective_date >= new_date) then
      raise exception 'A newer goal already exists. Reload the review before applying.';
    end if;
    insert into public.nutrition_goals (id, user_id, effective_date, mode, calorie_target, protein_target_g, water_target_ml, weekly_rate_min_lb, weekly_rate_max_lb, calorie_step_kcal)
      values ((p_new_goal->>'id')::uuid, owner_id, new_date, p_new_goal->>'mode', (p_new_goal->>'calorie_target')::integer, (p_new_goal->>'protein_target_g')::numeric,
        (p_new_goal->>'water_target_ml')::numeric, (p_new_goal->>'weekly_rate_min_lb')::double precision, (p_new_goal->>'weekly_rate_max_lb')::double precision,
        (p_new_goal->>'calorie_step_kcal')::integer)
      returning * into saved_goal;
  end if;
  insert into public.nutrition_review_decisions (user_id, week_start, algorithm_version, goal_id, goal_revision, evidence_key, action, decision, applied_goal_id, decided_at)
    values (owner_id, week, p_decision->>'algorithm_version', nullif(p_decision->>'goal_id', '')::uuid, (p_decision->>'goal_revision')::integer,
      p_decision->>'evidence_key', p_decision->>'action', p_decision->>'decision', saved_goal.id, now())
    on conflict (user_id, week_start) do update set algorithm_version = excluded.algorithm_version, goal_id = excluded.goal_id, goal_revision = excluded.goal_revision,
      evidence_key = excluded.evidence_key, action = excluded.action, decision = excluded.decision, applied_goal_id = excluded.applied_goal_id, decided_at = excluded.decided_at
    returning * into saved;
  return jsonb_build_object('decision', to_jsonb(saved), 'goal', case when saved_goal.id is null then null else to_jsonb(saved_goal) end);
end;
$$;

-- ---------------------------------------------------------------- machine reference photos

-- One private reference photo per machine tag, kept apart from the machine_profiles setting so
-- normalizing profiles (or a save by an older client) can never drop it. Keys are private
-- object paths under the owner's folder; no image data or signed URL is stored.
create table if not exists public.machine_photos (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  profile_id text not null check (char_length(profile_id) between 1 and 100),
  original_key text not null,
  thumb_key text not null,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, profile_id),
  constraint machine_photo_keys_owned check (
    left(original_key, 37) = user_id::text || '/' and left(thumb_key, 37) = user_id::text || '/'
    and position('..' in original_key) = 0 and position('..' in thumb_key) = 0)
);

-- Points a tag at a newly uploaded photo after a revision check. Returns the keys it replaced,
-- which the client deletes only after this commit succeeds.
create or replace function public.commit_machine_photo(p_profile_id text, p_original_key text, p_thumb_key text, p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); existing public.machine_photos%rowtype; saved public.machine_photos%rowtype;
begin
  if owner_id is null then raise exception 'Please log in again.'; end if;
  if left(p_original_key, 37) <> owner_id::text || '/' or left(p_thumb_key, 37) <> owner_id::text || '/' then raise exception 'Photo keys must be in your own folder.'; end if;
  select * into existing from public.machine_photos where user_id = owner_id and profile_id = p_profile_id for update;
  if not found then
    if coalesce(p_expected_revision, 0) <> 0 then raise exception 'This photo changed elsewhere. Reload before replacing it.'; end if;
    insert into public.machine_photos (user_id, profile_id, original_key, thumb_key) values (owner_id, p_profile_id, p_original_key, p_thumb_key) returning * into saved;
    return jsonb_build_object('photo', to_jsonb(saved), 'replaced', null);
  end if;
  if existing.revision <> p_expected_revision then raise exception 'This photo changed elsewhere. Reload before replacing it.'; end if;
  update public.machine_photos set original_key = p_original_key, thumb_key = p_thumb_key, revision = existing.revision + 1, updated_at = now()
    where user_id = owner_id and profile_id = p_profile_id returning * into saved;
  return jsonb_build_object('photo', to_jsonb(saved), 'replaced', jsonb_build_object('original_key', existing.original_key, 'thumb_key', existing.thumb_key));
end;
$$;

create or replace function public.remove_machine_photo(p_profile_id text, p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); existing public.machine_photos%rowtype;
begin
  if owner_id is null then raise exception 'Please log in again.'; end if;
  select * into existing from public.machine_photos where user_id = owner_id and profile_id = p_profile_id for update;
  if not found then return null; end if;
  if p_expected_revision is not null and existing.revision <> p_expected_revision then raise exception 'This photo changed elsewhere. Reload before removing it.'; end if;
  delete from public.machine_photos where user_id = owner_id and profile_id = p_profile_id;
  return jsonb_build_object('original_key', existing.original_key, 'thumb_key', existing.thumb_key);
end;
$$;

-- ---------------------------------------------------------------- triggers

drop trigger if exists nutrition_goals_insert on public.nutrition_goals;
create trigger nutrition_goals_insert before insert on public.nutrition_goals for each row execute function public.nutrition_guard_insert();
drop trigger if exists nutrition_goals_update on public.nutrition_goals;
create trigger nutrition_goals_update before update on public.nutrition_goals for each row execute function public.nutrition_guard_update();
drop trigger if exists nutrition_preferences_insert on public.nutrition_preferences;
create trigger nutrition_preferences_insert before insert on public.nutrition_preferences for each row execute function public.nutrition_guard_insert();
drop trigger if exists nutrition_preferences_update on public.nutrition_preferences;
create trigger nutrition_preferences_update before update on public.nutrition_preferences for each row execute function public.nutrition_guard_update();
drop trigger if exists food_entries_insert on public.food_entries;
create trigger food_entries_insert before insert on public.food_entries for each row execute function public.nutrition_guard_insert();
drop trigger if exists food_entries_update on public.food_entries;
create trigger food_entries_update before update on public.food_entries for each row execute function public.nutrition_guard_update();
drop trigger if exists food_entries_reopen on public.food_entries;
create trigger food_entries_reopen after insert or update or delete on public.food_entries for each row execute function public.nutrition_reopen_completion();
drop trigger if exists food_favorites_insert on public.food_favorites;
create trigger food_favorites_insert before insert on public.food_favorites for each row execute function public.nutrition_guard_insert();
drop trigger if exists food_favorites_update on public.food_favorites;
create trigger food_favorites_update before update on public.food_favorites for each row execute function public.nutrition_guard_update();
drop trigger if exists nutrition_day_completions_check on public.nutrition_day_completions;
create trigger nutrition_day_completions_check before insert or update on public.nutrition_day_completions for each row execute function public.nutrition_check_completion();
drop trigger if exists water_drinks_guard on public.water_drinks;
create trigger water_drinks_guard before update on public.water_drinks for each row execute function public.water_drink_guard();
drop trigger if exists supplement_events_guard on public.supplement_events;
create trigger supplement_events_guard before insert or update on public.supplement_events for each row execute function public.supplement_event_guard();

-- ---------------------------------------------------------------- row-level security

do $$
declare table_name text;
begin
  foreach table_name in array array['nutrition_goals', 'nutrition_preferences', 'food_entries', 'food_favorites', 'nutrition_day_completions',
    'water_drinks', 'supplement_routine_versions', 'supplement_events', 'nutrition_review_decisions', 'machine_photos'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('drop policy if exists "owner reads" on public.%I', table_name);
    execute format('create policy "owner reads" on public.%I for select to authenticated using (user_id = auth.uid())', table_name);
    if table_name not in ('machine_photos', 'nutrition_review_decisions') then
      execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
      execute format('drop policy if exists "owner inserts" on public.%I', table_name);
      execute format('create policy "owner inserts" on public.%I for insert to authenticated with check (user_id = auth.uid())', table_name);
      execute format('drop policy if exists "owner updates" on public.%I', table_name);
      execute format('create policy "owner updates" on public.%I for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', table_name);
      execute format('drop policy if exists "owner deletes" on public.%I', table_name);
      execute format('create policy "owner deletes" on public.%I for delete to authenticated using (user_id = auth.uid())', table_name);
    else
      -- Written only through their functions.
      execute format('grant select on public.%I to authenticated', table_name);
    end if;
  end loop;
end;
$$;
-- Review decisions are written by decide_nutrition_review, which runs as the caller.
grant insert, update on public.nutrition_review_decisions to authenticated;
drop policy if exists "owner inserts" on public.nutrition_review_decisions;
create policy "owner inserts" on public.nutrition_review_decisions for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "owner updates" on public.nutrition_review_decisions;
create policy "owner updates" on public.nutrition_review_decisions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant usage on sequence public.supplement_routine_versions_id_seq to authenticated;

revoke all on function public.nutrition_lock_day(uuid, date) from public, anon;
grant execute on function public.nutrition_lock_day(uuid, date) to authenticated;
revoke all on function public.record_supplement_event(jsonb) from public, anon;
grant execute on function public.record_supplement_event(jsonb) to authenticated;
revoke all on function public.decide_nutrition_review(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.decide_nutrition_review(jsonb, jsonb, jsonb) to authenticated;
revoke all on function public.commit_machine_photo(text, text, text, integer) from public, anon;
grant execute on function public.commit_machine_photo(text, text, text, integer) to authenticated;
revoke all on function public.remove_machine_photo(text, integer) from public, anon;
grant execute on function public.remove_machine_photo(text, integer) to authenticated;

-- ---------------------------------------------------------------- private storage bucket

-- Supabase projects have the storage schema; plain Postgres test clusters may not.
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('machine-photos', 'machine-photos', false, 5242880, array['image/jpeg'])
    on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg'];
  execute 'drop policy if exists "machine photos: owner reads" on storage.objects';
  execute $p$create policy "machine photos: owner reads" on storage.objects for select to authenticated
    using (bucket_id = 'machine-photos' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute 'drop policy if exists "machine photos: owner uploads" on storage.objects';
  execute $p$create policy "machine photos: owner uploads" on storage.objects for insert to authenticated
    with check (bucket_id = 'machine-photos' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute 'drop policy if exists "machine photos: owner updates" on storage.objects';
  execute $p$create policy "machine photos: owner updates" on storage.objects for update to authenticated
    using (bucket_id = 'machine-photos' and (storage.foldername(name))[1] = auth.uid()::text)
    with check (bucket_id = 'machine-photos' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute 'drop policy if exists "machine photos: owner deletes" on storage.objects';
  execute $p$create policy "machine photos: owner deletes" on storage.objects for delete to authenticated
    using (bucket_id = 'machine-photos' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
end;
$$;

commit;
