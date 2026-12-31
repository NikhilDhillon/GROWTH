import type { SupabaseClient } from "@supabase/supabase-js";

import { cloudClient } from "@/database/database";
import { assertCalendarRange, addCalendarDays } from "@/domain/calendar";
import type { CalendarDate, CalendarWeekday } from "@/domain/types";
import { summarizeDay } from "@/services/nutrition/food";
import * as local from "@/services/nutrition/localDocument";
import { NutritionConflictError, parseNutritionDocument, type NutritionDocument } from "@/services/nutrition/localDocument";
import type { DayCompletion, Drink, FoodEntry, FoodFavorite, NutritionDay, NutritionDaySummary, NutritionGoal, NutritionGoalInput, NutritionPreferences, NutritionSetup, ReviewDecision, SupplementEvent, SupplementRoutine, SupplementRoutineVersion } from "@/services/nutrition/types";
import { defaultNutritionPreferences } from "@/services/nutrition/types";

export { NutritionConflictError };

/**
 * Nutrition persistence for one signed-in account. The configured Supabase project is the
 * shipping path (iPhone, Android and web all use it); the local preview keeps a separate
 * document per account in device storage. A failed cloud write is reported, never retried
 * against the preview.
 */
export type NutritionRepository = {
  accountId: string;
  loadSetup(): Promise<NutritionSetup>;
  loadDay(date: CalendarDate): Promise<NutritionDay>;
  loadRange(start: CalendarDate, end: CalendarDate): Promise<NutritionDaySummary[]>;
  earliestDate(): Promise<CalendarDate | null>;
  /** The newest food entries on any day, for "log again"; never copied automatically. */
  recentEntries(limit: number): Promise<FoodEntry[]>;
  saveFoodEntry(input: { id: string; date: CalendarDate; name: string | null; kcal: number | null; proteinG: number | null; expectedRevision: number | null }): Promise<FoodEntry>;
  deleteFoodEntry(id: string, expectedRevision: number): Promise<void>;
  restoreFoodEntry(entry: FoodEntry): Promise<void>;
  setCompletion(date: CalendarDate, patch: { calories?: boolean; protein?: boolean }): Promise<DayCompletion>;
  addDrink(drink: Drink): Promise<Drink>;
  updateDrink(id: string, volumeMl: number): Promise<void>;
  deleteDrink(id: string): Promise<void>;
  saveFavorite(favorite: Omit<FoodFavorite, "revision" | "updatedAt">): Promise<FoodFavorite>;
  deleteFavorite(id: string): Promise<void>;
  saveGoal(input: NutritionGoalInput & { id: string }, expectedRevision: number | null): Promise<NutritionGoal>;
  savePreferences(preferences: Omit<NutritionPreferences, "revision">, expectedRevision: number): Promise<NutritionPreferences>;
  saveRoutineVersion(version: SupplementRoutineVersion): Promise<void>;
  recordSupplement(event: SupplementEvent): Promise<SupplementEvent>;
  clearSupplement(id: string): Promise<void>;
  decideReview(decision: ReviewDecision, newGoal: (NutritionGoalInput & { id: string }) | null, expectedGoal: { id: string; revision: number } | null): Promise<{ decision: ReviewDecision; goal: NutritionGoal | null }>;
};

export function createNutritionRepository(accountId: string | number, storage: Pick<Storage, "getItem" | "setItem"> | null = defaultStorage()): NutritionRepository {
  const client = cloudClient();
  return client ? cloudRepository(client, String(accountId)) : localRepository(String(accountId), storage);
}

function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function nutritionStorageKey(accountId: string) {
  return `growth.nutrition.v1:${encodeURIComponent(accountId)}`;
}

export function groupRoutines(versions: SupplementRoutineVersion[]): SupplementRoutine[] {
  const routines = new Map<string, SupplementRoutineVersion[]>();
  for (const version of versions) routines.set(version.routineId, [...(routines.get(version.routineId) ?? []), version]);
  return [...routines].map(([id, items]) => ({ id, versions: items.sort((left, right) => left.effectiveDate.localeCompare(right.effectiveDate)) }));
}

function datesBetween(start: CalendarDate, end: CalendarDate) {
  const dates: CalendarDate[] = [];
  for (let date = start; date <= end; date = addCalendarDays(date, 1)) dates.push(date);
  return dates;
}

function summarize(start: CalendarDate, end: CalendarDate, entries: FoodEntry[], completions: DayCompletion[], drinks: Drink[], events: SupplementEvent[]) {
  return datesBetween(start, end).map((date) => summarizeDay(date, entries.filter((entry) => entry.date === date), completions.find((item) => item.date === date) ?? null,
    drinks.filter((drink) => drink.date === date), events.filter((event) => event.date === date)))
    .filter((day) => day.entryCount || day.drinkCount || day.supplementEvents.length);
}

// ---------------------------------------------------------------- local preview

function localRepository(accountId: string, storage: Pick<Storage, "getItem" | "setItem"> | null): NutritionRepository {
  const memory = new Map<string, string>();
  const store = storage ?? { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => void memory.set(key, value) };
  const key = nutritionStorageKey(accountId);
  const read = () => parseNutritionDocument(store.getItem(key));
  // Device storage is synchronous, so each read-change-write runs without interleaving.
  async function change<T>(action: (doc: NutritionDocument, now: string) => T): Promise<T> {
    const doc = read();
    const result = action(doc, new Date().toISOString());
    store.setItem(key, JSON.stringify(doc));
    return result;
  }
  return {
    accountId,
    async loadSetup() {
      const doc = read();
      return { goals: doc.goals, preferences: doc.preferences, favorites: doc.favorites, routines: groupRoutines(doc.routineVersions), decisions: doc.decisions };
    },
    async loadDay(date) {
      const doc = read();
      return { date, entries: doc.entries.filter((entry) => entry.date === date).sort((left, right) => left.createdAt.localeCompare(right.createdAt)),
        completion: doc.completions.find((item) => item.date === date) ?? null, drinks: doc.drinks.filter((drink) => drink.date === date),
        supplementEvents: doc.supplementEvents.filter((event) => event.date === date) };
    },
    async loadRange(start, end) {
      assertCalendarRange(start, end);
      const doc = read();
      const inRange = <T extends { date: string }>(items: T[]) => items.filter((item) => item.date >= start && item.date <= end);
      return summarize(start, end, inRange(doc.entries), inRange(doc.completions), inRange(doc.drinks), inRange(doc.supplementEvents));
    },
    async earliestDate() {
      const doc = read();
      return [...doc.entries, ...doc.drinks, ...doc.supplementEvents].map((item) => item.date).sort()[0] ?? null;
    },
    async recentEntries(limit) {
      return [...read().entries].sort((left, right) => right.createdAt.localeCompare(left.createdAt)).slice(0, limit);
    },
    saveFoodEntry: (input) => change((doc, now) => local.saveFoodEntry(doc, input, now)),
    deleteFoodEntry: (id, expectedRevision) => change((doc) => void local.deleteFoodEntry(doc, id, expectedRevision)),
    restoreFoodEntry: (entry) => change((doc, now) => local.restoreFoodEntry(doc, entry, now)),
    setCompletion: (date, patch) => change((doc, now) => local.setCompletion(doc, date, patch, now)),
    addDrink: (drink) => change((doc) => local.addDrink(doc, drink)),
    updateDrink: (id, volumeMl) => change((doc) => void local.updateDrink(doc, id, volumeMl)),
    deleteDrink: (id) => change((doc) => local.deleteDrink(doc, id)),
    saveFavorite: (favorite) => change((doc, now) => local.saveFavorite(doc, favorite, now)),
    deleteFavorite: (id) => change((doc) => local.deleteFavorite(doc, id)),
    saveGoal: (input, expectedRevision) => change((doc, now) => local.saveGoal(doc, input, expectedRevision, now)),
    savePreferences: (preferences, expectedRevision) => change((doc) => local.savePreferences(doc, preferences, expectedRevision)),
    saveRoutineVersion: (version) => change((doc) => void local.saveRoutineVersion(doc, version)),
    recordSupplement: (event) => change((doc) => local.recordSupplement(doc, event)),
    clearSupplement: (id) => change((doc) => local.clearSupplement(doc, id)),
    decideReview: (decision, newGoal, expectedGoal) => change((doc, now) => local.decideReview(doc, decision, newGoal, expectedGoal, now))
  };
}

// ---------------------------------------------------------------- Supabase

type Row = Record<string, unknown>;
const num = (value: unknown) => value === null || value === undefined ? null : Number(value);

const toGoal = (row: Row): NutritionGoal => ({
  id: String(row.id), effectiveDate: String(row.effective_date), mode: row.mode as NutritionGoal["mode"], calorieTarget: num(row.calorie_target),
  proteinTargetG: num(row.protein_target_g), waterTargetMl: num(row.water_target_ml), weeklyRateMinLb: num(row.weekly_rate_min_lb),
  weeklyRateMaxLb: num(row.weekly_rate_max_lb), calorieStepKcal: num(row.calorie_step_kcal), revision: Number(row.revision), createdAt: String(row.created_at)
});
const fromGoal = (goal: NutritionGoalInput & { id: string }) => ({
  id: goal.id, effective_date: goal.effectiveDate, mode: goal.mode, calorie_target: goal.calorieTarget, protein_target_g: goal.proteinTargetG,
  water_target_ml: goal.waterTargetMl, weekly_rate_min_lb: goal.weeklyRateMinLb, weekly_rate_max_lb: goal.weeklyRateMaxLb, calorie_step_kcal: goal.calorieStepKcal
});
const toEntry = (row: Row): FoodEntry => ({
  id: String(row.id), date: String(row.entry_date), name: (row.name as string | null) ?? null, kcal: num(row.kcal), proteinG: num(row.protein_g),
  createdAt: String(row.created_at), updatedAt: String(row.updated_at), revision: Number(row.revision)
});
const toCompletion = (row: Row): DayCompletion => ({ date: String(row.entry_date), caloriesComplete: Boolean(row.calories_complete), proteinComplete: Boolean(row.protein_complete), revision: Number(row.revision) });
const toDrink = (row: Row): Drink => ({ id: String(row.id), date: String(row.drink_date), loggedAt: String(row.logged_at), volumeMl: Number(row.volume_ml) });
const toEvent = (row: Row): SupplementEvent => ({
  id: String(row.id), date: String(row.event_date), routineId: (row.routine_id as string | null) ?? null, slot: (row.slot as string | null) ?? null,
  status: row.status as SupplementEvent["status"], recordedAt: String(row.recorded_at), name: String(row.name), amount: (row.amount as string | null) ?? null, unit: (row.unit as string | null) ?? null
});
const toVersion = (row: Row): SupplementRoutineVersion => ({
  routineId: String(row.routine_id), effectiveDate: String(row.effective_date), name: String(row.name), amount: (row.amount as string | null) ?? null,
  unit: (row.unit as string | null) ?? null, weekdays: (row.weekdays as CalendarWeekday[]) ?? [], slots: (row.slots as string[]) ?? [], note: (row.note as string | null) ?? null,
  archived: Boolean(row.archived), createdAt: String(row.created_at)
});
const toDecision = (row: Row): ReviewDecision => ({
  weekStart: String(row.week_start), algorithmVersion: String(row.algorithm_version), goalId: (row.goal_id as string | null) ?? null, goalRevision: num(row.goal_revision),
  evidenceKey: String(row.evidence_key), action: String(row.action), decision: row.decision as ReviewDecision["decision"], decidedAt: String(row.decided_at)
});
const toPreferences = (row: Row | null): NutritionPreferences => row ? {
  waterUnit: (row.water_unit as NutritionPreferences["waterUnit"]) ?? "ml", bottleMl: num(row.bottle_ml), guidanceEnabled: Boolean(row.guidance_enabled), revision: Number(row.revision)
} : { ...defaultNutritionPreferences };

function fail(error: { message: string; code?: string } | null) {
  if (!error) return;
  if (error.code === "42P01" || error.code === "PGRST205" || error.code === "PGRST202") throw new Error("Nutrition needs the latest database migration. Your workouts are unaffected.");
  if (/changed elsewhere|already applied|newer goal|no longer exists/i.test(error.message)) throw new NutritionConflictError(error.message);
  throw new Error(error.message);
}

type Paged = { range(from: number, to: number): PromiseLike<{ data: Row[] | null; error: { message: string; code?: string } | null }> };
async function selectAll(query: () => Paged, pageSize = 1000) {
  const rows: Row[] = [];
  for (;;) {
    const result = await query().range(rows.length, rows.length + pageSize - 1);
    fail(result.error);
    if (!result.data?.length) return rows;
    rows.push(...result.data);
    if (result.data.length < pageSize) return rows;
  }
}

function cloudRepository(client: SupabaseClient, accountId: string): NutritionRepository {
  /** Every write is bound to the account the caller started with; a switched session is refused. */
  async function owner() {
    const { data, error } = await client.auth.getSession();
    fail(error);
    if (data.session?.user.id !== accountId) throw new Error("Your account changed. Your entry is kept here; switch back to save it.");
    return accountId;
  }
  async function single<T>(promise: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>, map: (row: Row) => T) {
    const result = await promise;
    fail(result.error);
    const rows = (Array.isArray(result.data) ? result.data : result.data ? [result.data] : []) as Row[];
    if (!rows.length) throw new NutritionConflictError("This record changed elsewhere. Reload before saving; your values are still here.");
    return map(rows[0]);
  }
  return {
    accountId,
    async loadSetup() {
      await owner();
      const [goals, preferences, favorites, versions, decisions] = await Promise.all([
        client.from("nutrition_goals").select("*").order("effective_date"),
        client.from("nutrition_preferences").select("*").maybeSingle(),
        client.from("food_favorites").select("*").order("name"),
        client.from("supplement_routine_versions").select("*").order("effective_date"),
        client.from("nutrition_review_decisions").select("*").order("week_start", { ascending: false }).limit(60)
      ]);
      [goals, preferences, favorites, versions, decisions].forEach((result) => fail(result.error));
      return {
        goals: (goals.data ?? []).map(toGoal), preferences: toPreferences(preferences.data as Row | null),
        favorites: (favorites.data ?? []).map((row: Row) => ({ id: String(row.id), name: String(row.name), kcal: num(row.kcal), proteinG: num(row.protein_g), updatedAt: String(row.updated_at), revision: Number(row.revision) })),
        routines: groupRoutines((versions.data ?? []).map(toVersion)), decisions: (decisions.data ?? []).map(toDecision)
      };
    },
    async loadDay(date) {
      await owner();
      const [entries, completion, drinks, events] = await Promise.all([
        client.from("food_entries").select("*").eq("entry_date", date).order("created_at"),
        client.from("nutrition_day_completions").select("*").eq("entry_date", date).maybeSingle(),
        client.from("water_drinks").select("*").eq("drink_date", date).order("logged_at"),
        client.from("supplement_events").select("*").eq("event_date", date)
      ]);
      [entries, completion, drinks, events].forEach((result) => fail(result.error));
      return { date, entries: (entries.data ?? []).map(toEntry), completion: completion.data ? toCompletion(completion.data) : null,
        drinks: (drinks.data ?? []).map(toDrink), supplementEvents: (events.data ?? []).map(toEvent) };
    },
    async loadRange(start, end) {
      assertCalendarRange(start, end);
      await owner();
      // Only the columns the aggregates need, a page at a time, so "All" never loads a lifetime at once.
      const [entries, completions, drinks, events] = await Promise.all([
        selectAll(() => client.from("food_entries").select("id,entry_date,kcal,protein_g,created_at,updated_at,revision,name").gte("entry_date", start).lte("entry_date", end).order("entry_date").order("id")),
        selectAll(() => client.from("nutrition_day_completions").select("*").gte("entry_date", start).lte("entry_date", end).order("entry_date")),
        selectAll(() => client.from("water_drinks").select("id,drink_date,logged_at,volume_ml").gte("drink_date", start).lte("drink_date", end).order("drink_date").order("id")),
        selectAll(() => client.from("supplement_events").select("*").gte("event_date", start).lte("event_date", end).order("event_date").order("id"))
      ]);
      return summarize(start, end, entries.map(toEntry), completions.map(toCompletion), drinks.map(toDrink), events.map(toEvent));
    },
    async earliestDate() {
      await owner();
      const results = await Promise.all([
        client.from("food_entries").select("entry_date").order("entry_date").limit(1),
        client.from("water_drinks").select("drink_date").order("drink_date").limit(1),
        client.from("supplement_events").select("event_date").order("event_date").limit(1)
      ]);
      results.forEach((result) => fail(result.error));
      return results.flatMap((result) => (result.data ?? []).map((row: Row) => String(row.entry_date ?? row.drink_date ?? row.event_date))).sort()[0] ?? null;
    },
    async recentEntries(limit) {
      await owner();
      const result = await client.from("food_entries").select("*").order("created_at", { ascending: false }).limit(limit);
      fail(result.error);
      return (result.data ?? []).map(toEntry);
    },
    async saveFoodEntry(input) {
      await owner();
      const values = { entry_date: input.date, name: input.name, kcal: input.kcal, protein_g: input.proteinG };
      if (input.expectedRevision === null) {
        // A retry of the same id returns the stored entry instead of adding a second one.
        const inserted = await client.from("food_entries").upsert({ id: input.id, ...values }, { onConflict: "id", ignoreDuplicates: true }).select();
        fail(inserted.error);
        if (inserted.data?.length) return toEntry(inserted.data[0]);
        return single(client.from("food_entries").select("*").eq("id", input.id), toEntry);
      }
      return single(client.from("food_entries").update(values).eq("id", input.id).eq("revision", input.expectedRevision).select(), toEntry);
    },
    async deleteFoodEntry(id, expectedRevision) {
      await owner();
      const result = await client.from("food_entries").delete().eq("id", id).eq("revision", expectedRevision).select("id");
      fail(result.error);
      if (!result.data?.length) {
        const still = await client.from("food_entries").select("id").eq("id", id);
        fail(still.error);
        if (still.data?.length) throw new NutritionConflictError("This entry changed elsewhere. Reload before deleting it.");
      }
    },
    async restoreFoodEntry(entry) {
      await owner();
      const result = await client.from("food_entries").upsert({ id: entry.id, entry_date: entry.date, name: entry.name, kcal: entry.kcal, protein_g: entry.proteinG, created_at: entry.createdAt }, { onConflict: "id", ignoreDuplicates: true });
      fail(result.error);
    },
    async setCompletion(date, patch) {
      await owner();
      const values: Row = { entry_date: date };
      if (patch.calories !== undefined) values.calories_complete = patch.calories;
      if (patch.protein !== undefined) values.protein_complete = patch.protein;
      return single(client.from("nutrition_day_completions").upsert(values, { onConflict: "user_id,entry_date" }).select(), toCompletion);
    },
    async addDrink(drink) {
      await owner();
      const inserted = await client.from("water_drinks").upsert({ id: drink.id, drink_date: drink.date, logged_at: drink.loggedAt, volume_ml: drink.volumeMl }, { onConflict: "id", ignoreDuplicates: true }).select();
      fail(inserted.error);
      if (inserted.data?.length) return toDrink(inserted.data[0]);
      return single(client.from("water_drinks").select("*").eq("id", drink.id), toDrink);
    },
    async updateDrink(id, volumeMl) {
      await owner();
      await single(client.from("water_drinks").update({ volume_ml: volumeMl }).eq("id", id).select("id"), (row) => row);
    },
    async deleteDrink(id) {
      await owner();
      fail((await client.from("water_drinks").delete().eq("id", id)).error);
    },
    async saveFavorite(favorite) {
      await owner();
      return single(client.from("food_favorites").upsert({ id: favorite.id, name: favorite.name, kcal: favorite.kcal, protein_g: favorite.proteinG }, { onConflict: "id" }).select(),
        (row) => ({ id: String(row.id), name: String(row.name), kcal: num(row.kcal), proteinG: num(row.protein_g), updatedAt: String(row.updated_at), revision: Number(row.revision) }));
    },
    async deleteFavorite(id) {
      await owner();
      fail((await client.from("food_favorites").delete().eq("id", id)).error);
    },
    async saveGoal(input, expectedRevision) {
      await owner();
      if (expectedRevision === null) return single(client.from("nutrition_goals").insert(fromGoal(input)).select(), toGoal);
      const { id: _id, ...values } = fromGoal(input);
      return single(client.from("nutrition_goals").update(values).eq("effective_date", input.effectiveDate).eq("revision", expectedRevision).select(), toGoal);
    },
    async savePreferences(preferences, expectedRevision) {
      await owner();
      const values = { water_unit: preferences.waterUnit, bottle_ml: preferences.bottleMl, guidance_enabled: preferences.guidanceEnabled };
      if (expectedRevision === 0) {
        const inserted = await client.from("nutrition_preferences").insert(values).select();
        if (!inserted.error) return toPreferences(inserted.data?.[0] ?? null);
        if (inserted.error.code !== "23505") fail(inserted.error);
        throw new NutritionConflictError("Your nutrition settings changed elsewhere. Reload them before saving.");
      }
      return single(client.from("nutrition_preferences").update(values).eq("revision", expectedRevision).select(), (row) => toPreferences(row));
    },
    async saveRoutineVersion(version) {
      await owner();
      fail((await client.from("supplement_routine_versions").upsert({
        routine_id: version.routineId, effective_date: version.effectiveDate, name: version.name, amount: version.amount, unit: version.unit,
        weekdays: version.weekdays, slots: version.slots, note: version.note, archived: version.archived
      }, { onConflict: "user_id,routine_id,effective_date" })).error);
    },
    async recordSupplement(event) {
      await owner();
      const result = await client.rpc("record_supplement_event", { p_event: {
        id: event.id, event_date: event.date, routine_id: event.routineId, slot: event.slot, status: event.status, recorded_at: event.recordedAt, name: event.name, amount: event.amount, unit: event.unit
      } });
      fail(result.error);
      return toEvent(result.data as Row);
    },
    async clearSupplement(id) {
      await owner();
      fail((await client.from("supplement_events").delete().eq("id", id)).error);
    },
    async decideReview(decision, newGoal, expectedGoal) {
      await owner();
      const result = await client.rpc("decide_nutrition_review", {
        p_decision: { week_start: decision.weekStart, algorithm_version: decision.algorithmVersion, goal_id: decision.goalId, goal_revision: decision.goalRevision,
          evidence_key: decision.evidenceKey, action: decision.action, decision: decision.decision },
        p_new_goal: newGoal ? fromGoal(newGoal) : null,
        p_expected_goal: expectedGoal ? { id: expectedGoal.id, revision: expectedGoal.revision } : null
      });
      fail(result.error);
      const data = result.data as { decision: Row; goal: Row | null };
      return { decision: toDecision(data.decision), goal: data.goal ? toGoal(data.goal) : null };
    }
  };
}
