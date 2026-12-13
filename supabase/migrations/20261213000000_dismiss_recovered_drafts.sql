-- Let a user discard a recovered workout draft after reviewing it.
-- Recovered drafts were append-only and clients cannot write that setting, while
-- flow mode stays blocked as long as any exist. One conflict blocked flow for good.
-- Returns the drafts that remain. Safe to rerun.
begin;

create or replace function public.dismiss_recovered_workout_draft(p_draft jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); recovered jsonb;
begin
  if owner_id is null then raise exception 'Please log in again.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('growth:workouts:' || owner_id::text, 0));
  select value::jsonb into recovered from public.app_settings
    where user_id = owner_id and key = 'recovered_workout_drafts' for update;
  if recovered is null then return '[]'::jsonb; end if;
  if jsonb_typeof(recovered) <> 'array' then raise exception 'Stored draft recovery is invalid. No data was changed.'; end if;
  select coalesce(jsonb_agg(item order by position), '[]'::jsonb) into recovered
    from jsonb_array_elements(recovered) with ordinality as stored(item, position)
    where item->'draft' is distinct from p_draft;
  update public.app_settings set value = recovered::text, updated_at = now()
    where user_id = owner_id and key = 'recovered_workout_drafts';
  return recovered;
end;
$$;

revoke all on function public.dismiss_recovered_workout_draft(jsonb) from public, anon;
grant execute on function public.dismiss_recovered_workout_draft(jsonb) to authenticated;

commit;
