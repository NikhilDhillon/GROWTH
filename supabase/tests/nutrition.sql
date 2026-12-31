\set ON_ERROR_STOP on
-- Nutrition and machine photos: ownership, atomic invariants and retry safety.
create schema nutrition_test;
create sequence nutrition_test.assertions;
grant usage on schema nutrition_test to authenticated, anon;
grant usage, select on sequence nutrition_test.assertions to authenticated, anon;
create function nutrition_test.ok(value boolean, label text) returns void language plpgsql as $$begin if value is distinct from true then raise exception 'Assertion failed: %', label; end if; perform nextval('nutrition_test.assertions'); end;$$;
create function nutrition_test.expect_error(statement text, expected text) returns void language plpgsql as $$begin begin execute statement; exception when others then if position(expected in sqlerrm) = 0 then raise exception 'Expected %, received %', expected, sqlerrm; end if; perform nutrition_test.ok(true, expected); return; end; raise exception 'Expected failure: %', statement; end;$$;
create function nutrition_test.as_user(id text) returns void language plpgsql as $$begin perform set_config('request.jwt.claim.sub', id, false); perform set_config('request.jwt.claim.role', 'authenticated', false); end;$$;
grant execute on all functions in schema nutrition_test to authenticated, anon;
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b2');

set role authenticated;
select nutrition_test.as_user('00000000-0000-0000-0000-0000000000a1');

-- Food: 500/35 + 700/51 = 1,200/86; editing the second to 650 gives 1,150.
insert into public.food_entries (id, entry_date, name, kcal, protein_g) values
  ('10000000-0000-0000-0000-000000000001', '2026-12-19', 'Shake', 500, 35),
  ('10000000-0000-0000-0000-000000000002', '2026-12-19', 'Breakfast', 700, 51);
select nutrition_test.ok((select sum(kcal) = 1200 and sum(protein_g) = 86 from public.food_entries where entry_date = '2026-12-19'), 'entries add up');
with edited as (update public.food_entries set kcal = 650 where id = '10000000-0000-0000-0000-000000000002' and revision = 1 returning 1) select nutrition_test.ok((select count(*) = 1 from edited), 'guarded edit applies once');
with stale as (update public.food_entries set kcal = 999 where id = '10000000-0000-0000-0000-000000000002' and revision = 1 returning 1) select nutrition_test.ok((select count(*) = 0 from stale), 'stale edit changes nothing');
select nutrition_test.ok((select sum(kcal) = 1150 from public.food_entries where entry_date = '2026-12-19'), 'edit replaces, never adds');
-- Retry of the same id is ignored.
insert into public.food_entries (id, entry_date, kcal) values ('10000000-0000-0000-0000-000000000001', '2026-12-19', 500) on conflict (id) do nothing;
select nutrition_test.ok((select count(*) = 2 from public.food_entries), 'retried create adds nothing');
select nutrition_test.expect_error($$insert into public.food_entries (id, entry_date, kcal, protein_g) values (gen_random_uuid(), '2026-12-19', 0, 0)$$, 'food_entry_has_amount');
select nutrition_test.expect_error($$insert into public.food_entries (id, entry_date, kcal) values (gen_random_uuid(), '2026-12-19', -5)$$, 'check constraint');
select nutrition_test.expect_error($$insert into public.food_entries (id, entry_date) values (gen_random_uuid(), '2026-12-19')$$, 'food_entry_has_amount');

-- Completion: only with every value known; food edits reopen only what changed.
insert into public.nutrition_day_completions (entry_date, calories_complete, protein_complete) values ('2026-12-19', true, true);
select nutrition_test.expect_error($$insert into public.nutrition_day_completions (entry_date, calories_complete) values ('2026-12-20', true)$$, 'every food entry has calories');
update public.food_entries set protein_g = 40 where id = '10000000-0000-0000-0000-000000000001';
select nutrition_test.ok((select calories_complete and not protein_complete from public.nutrition_day_completions where entry_date = '2026-12-19'), 'protein edit reopens protein only');
update public.nutrition_day_completions set protein_complete = true where entry_date = '2026-12-19';
insert into public.food_entries (id, entry_date, kcal) values ('10000000-0000-0000-0000-000000000003', '2026-12-19', 120);
select nutrition_test.ok((select not calories_complete and not protein_complete from public.nutrition_day_completions where entry_date = '2026-12-19'), 'new entry reopens both');
select nutrition_test.expect_error($$update public.nutrition_day_completions set protein_complete = true where entry_date = '2026-12-19'$$, 'every food entry has protein');
update public.nutrition_day_completions set calories_complete = true where entry_date = '2026-12-19';
insert into public.water_drinks (id, drink_date, volume_ml) values ('20000000-0000-0000-0000-000000000001', '2026-12-19', 250);
select nutrition_test.ok((select calories_complete from public.nutrition_day_completions where entry_date = '2026-12-19'), 'water leaves food completion alone');
update public.food_entries set entry_date = '2026-12-18' where id = '10000000-0000-0000-0000-000000000003';
select nutrition_test.ok((select not calories_complete from public.nutrition_day_completions where entry_date = '2026-12-19'), 'backdating reopens the old day');

-- Water: two pours, a retry of the second and one undo leave 250 mL.
insert into public.water_drinks (id, drink_date, volume_ml) values ('20000000-0000-0000-0000-000000000002', '2026-12-19', 250);
insert into public.water_drinks (id, drink_date, volume_ml) values ('20000000-0000-0000-0000-000000000002', '2026-12-19', 250) on conflict (id) do nothing;
delete from public.water_drinks where id = '20000000-0000-0000-0000-000000000002';
select nutrition_test.ok((select sum(volume_ml) = 250 from public.water_drinks where drink_date = '2026-12-19'), 'retry and undo leave one drink');
select nutrition_test.expect_error($$insert into public.water_drinks (id, drink_date, volume_ml) values (gen_random_uuid(), '2026-12-19', 0)$$, 'check constraint');

-- Supplements: one status per slot; snapshots kept; archiving keeps history.
insert into public.supplement_routine_versions (routine_id, effective_date, name, amount, unit, weekdays, slots) values
  ('30000000-0000-0000-0000-000000000001', '2026-12-01', 'Fish oil', '1000', 'mg', array['mon','tue','wed','thu','fri','sat','sun'], array['Morning','Evening']);
select public.record_supplement_event('{"id":"40000000-0000-0000-0000-000000000001","event_date":"2026-12-18","routine_id":"30000000-0000-0000-0000-000000000001","slot":"Morning","status":"taken","name":"Fish oil","amount":"1000","unit":"mg"}');
select public.record_supplement_event('{"id":"40000000-0000-0000-0000-000000000002","event_date":"2026-12-18","routine_id":"30000000-0000-0000-0000-000000000001","slot":"Morning","status":"taken","name":"Fish oil","amount":"1000","unit":"mg"}');
select public.record_supplement_event('{"id":"40000000-0000-0000-0000-000000000003","event_date":"2026-12-18","routine_id":"30000000-0000-0000-0000-000000000001","slot":"Evening","status":"skipped","name":"Fish oil","amount":"1000","unit":"mg"}');
select nutrition_test.ok((select count(*) = 2 and count(*) filter (where status = 'taken') = 1 from public.supplement_events where event_date = '2026-12-18'), 'morning taken once, evening skipped');
insert into public.supplement_routine_versions (routine_id, effective_date, name, amount, unit, weekdays, slots, archived) values
  ('30000000-0000-0000-0000-000000000001', '2026-12-19', 'Fish oil', '1000', 'mg', array['mon'], array['Morning','Evening'], true);
select nutrition_test.ok((select count(*) = 2 from public.supplement_events where event_date = '2026-12-18'), 'archiving keeps yesterday');
select nutrition_test.expect_error($$select public.record_supplement_event('{"id":"40000000-0000-0000-0000-000000000009","event_date":"2026-12-18","routine_id":"39999999-0000-0000-0000-000000000001","slot":"Morning","status":"taken","name":"X"}')$$, 'no longer exists');

-- Goals and review: applying twice changes the target once.
insert into public.nutrition_goals (id, effective_date, mode, calorie_target, protein_target_g, weekly_rate_min_lb, weekly_rate_max_lb, calorie_step_kcal)
  values ('50000000-0000-0000-0000-000000000001', '2026-11-01', 'gain', 2500, 160, 0.44, 0.66, 100);
select nutrition_test.expect_error($$insert into public.nutrition_goals (id, effective_date, mode, weekly_rate_min_lb, weekly_rate_max_lb) values (gen_random_uuid(), '2026-11-02', 'gain', 0.66, 0.44)$$, 'nutrition_goal_range_ordered');
select public.decide_nutrition_review('{"week_start":"2026-12-07","algorithm_version":"nutrition-review.v1","goal_id":"50000000-0000-0000-0000-000000000001","goal_revision":1,"evidence_key":"k","action":"increase_calories","decision":"applied"}',
  '{"id":"50000000-0000-0000-0000-000000000002","effective_date":"2026-12-17","mode":"gain","calorie_target":2600,"protein_target_g":160,"weekly_rate_min_lb":0.44,"weekly_rate_max_lb":0.66,"calorie_step_kcal":100}',
  '{"id":"50000000-0000-0000-0000-000000000001","revision":1}');
select public.decide_nutrition_review('{"week_start":"2026-12-07","algorithm_version":"nutrition-review.v1","goal_id":"50000000-0000-0000-0000-000000000001","goal_revision":1,"evidence_key":"k","action":"increase_calories","decision":"applied"}',
  '{"id":"50000000-0000-0000-0000-000000000003","effective_date":"2026-12-17","mode":"gain","calorie_target":2600}',
  '{"id":"50000000-0000-0000-0000-000000000001","revision":1}');
select nutrition_test.ok((select count(*) = 2 and count(*) filter (where calorie_target = 2600) = 1 from public.nutrition_goals), 'second apply changes nothing');
select nutrition_test.ok((select count(*) = 1 from public.nutrition_review_decisions), 'one decision per week');
select nutrition_test.expect_error($$select public.decide_nutrition_review('{"week_start":"2026-11-30","algorithm_version":"v1","goal_id":null,"goal_revision":1,"evidence_key":"k","action":"increase_calories","decision":"applied"}','{"id":"50000000-0000-0000-0000-000000000004","effective_date":"2026-12-20","mode":"gain","calorie_target":2700}','{"id":"50000000-0000-0000-0000-000000000001","revision":1}')$$, 'goal changed');
select nutrition_test.expect_error($$insert into public.nutrition_review_decisions (week_start, algorithm_version, evidence_key, action, decision) values ('2026-12-08', 'v', 'k', 'a', 'kept')$$, 'check constraint');

-- Machine photos: commit, guarded replace, remove.
select public.commit_machine_photo('machine-window', '00000000-0000-0000-0000-0000000000a1/p1/original.jpg', '00000000-0000-0000-0000-0000000000a1/p1/thumb.jpg', 0);
select nutrition_test.expect_error($$select public.commit_machine_photo('machine-window', '00000000-0000-0000-0000-0000000000a1/p2/original.jpg', '00000000-0000-0000-0000-0000000000a1/p2/thumb.jpg', 0)$$, 'changed elsewhere');
select nutrition_test.ok((select (public.commit_machine_photo('machine-window', '00000000-0000-0000-0000-0000000000a1/p2/original.jpg', '00000000-0000-0000-0000-0000000000a1/p2/thumb.jpg', 1))->'replaced'->>'original_key' = '00000000-0000-0000-0000-0000000000a1/p1/original.jpg'), 'replace returns old keys for cleanup');
select nutrition_test.expect_error($$select public.commit_machine_photo('machine-door', '00000000-0000-0000-0000-0000000000b2/x/original.jpg', '00000000-0000-0000-0000-0000000000b2/x/thumb.jpg', 0)$$, 'own folder');
select nutrition_test.expect_error($$insert into public.machine_photos (profile_id, original_key, thumb_key) values ('m', '00000000-0000-0000-0000-0000000000a1/a', '00000000-0000-0000-0000-0000000000a1/b')$$, 'permission denied');
insert into storage.objects (bucket_id, name) values ('machine-photos', '00000000-0000-0000-0000-0000000000a1/p2/original.jpg');
select nutrition_test.expect_error($$insert into storage.objects (bucket_id, name) values ('machine-photos', '00000000-0000-0000-0000-0000000000b2/p/original.jpg')$$, 'row-level security');

-- Account B, including an accepted friend or split partner, sees and changes none of A's data.
select nutrition_test.as_user('00000000-0000-0000-0000-0000000000b2');
select nutrition_test.ok((select count(*) = 0 from public.food_entries) and (select count(*) = 0 from public.water_drinks) and (select count(*) = 0 from public.nutrition_goals)
  and (select count(*) = 0 from public.supplement_events) and (select count(*) = 0 from public.supplement_routine_versions) and (select count(*) = 0 from public.nutrition_day_completions)
  and (select count(*) = 0 from public.nutrition_review_decisions) and (select count(*) = 0 from public.machine_photos), 'other account reads nothing');
with other as (update public.food_entries set kcal = 1 where id = '10000000-0000-0000-0000-000000000001' returning 1) select nutrition_test.ok((select count(*) = 0 from other), 'other account cannot edit');
with other as (delete from public.water_drinks returning 1) select nutrition_test.ok((select count(*) = 0 from other), 'other account cannot delete');
select nutrition_test.expect_error($$insert into public.food_entries (id, user_id, entry_date, kcal) values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000a1', '2026-12-19', 5)$$, 'row-level security');
select nutrition_test.expect_error($$select public.record_supplement_event('{"id":"40000000-0000-0000-0000-000000000010","event_date":"2026-12-19","routine_id":"30000000-0000-0000-0000-000000000001","slot":"Morning","status":"taken","name":"X"}')$$, 'no longer exists');
select nutrition_test.ok((select count(*) = 0 from storage.objects), 'other account lists no photos');
select nutrition_test.ok((select public.remove_machine_photo('machine-window', null) is null), 'other account cannot remove a photo');
with other as (delete from storage.objects returning 1) select nutrition_test.ok((select count(*) = 0 from other), 'other account cannot delete objects');

-- Anonymous callers have no access at all.
reset role;
set role anon;
select nutrition_test.as_user('');
select nutrition_test.expect_error($$select count(*) from public.food_entries$$, 'permission denied');
select nutrition_test.expect_error($$select count(*) from public.machine_photos$$, 'permission denied');
select nutrition_test.ok((select count(*) = 0 from storage.objects), 'anonymous lists no objects');
select nutrition_test.expect_error($$select public.decide_nutrition_review('{}', null, null)$$, 'permission denied');
reset role;

-- No policy on the new tables reaches friends or split partners.
select nutrition_test.ok((select count(*) = 0 from pg_policies where schemaname = 'public' and tablename in ('food_entries','water_drinks','nutrition_goals','supplement_events','machine_photos','food_favorites','nutrition_day_completions','nutrition_preferences','supplement_routine_versions','nutrition_review_decisions')
  and coalesce(qual, '') || coalesce(with_check, '') ~* 'friend|split'), 'no social policy reaches nutrition or photos');
select nutrition_test.ok((select public from storage.buckets where id = 'machine-photos') = false, 'photo bucket is private');

-- Deleting an account removes its records.
delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1';
select nutrition_test.ok((select count(*) = 0 from public.food_entries) and (select count(*) = 0 from public.machine_photos), 'account deletion cascades');

select 'Nutrition and machine photos: ' || (select last_value from nutrition_test.assertions) || ' assertions passed';
