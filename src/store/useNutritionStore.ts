import { create } from "zustand";

import { createNutritionRepository, type NutritionRepository } from "@/database/nutrition";
import type { CalendarDate } from "@/domain/types";
import type { DayCompletion, Drink, FoodEntry, FoodFavorite, NutritionDay, NutritionDaySummary, NutritionGoal, NutritionGoalInput, NutritionPreferences, NutritionSetup, ReviewDecision, SupplementEvent, SupplementRoutineVersion } from "@/services/nutrition/types";
import { createRequestId } from "@/utils/requestId";

/**
 * Nutrition state lives apart from the fitness store, so a water tap never re-derives strength
 * points and a nutrition failure never blocks workouts. Everything is scoped to one account:
 * switching accounts clears it, and a late response for another account is ignored.
 */
type NutritionState = {
  accountId: string | null;
  setup: NutritionSetup | null;
  setupError: string | null;
  days: Record<CalendarDate, NutritionDay>;
  dayErrors: Record<CalendarDate, string>;
  /** Bumped after any change, so history views know to reload their range. */
  dataVersion: number;
  bindAccount: (accountId: string | number | null | undefined) => void;
  loadSetup: (force?: boolean) => Promise<void>;
  loadDay: (date: CalendarDate, force?: boolean) => Promise<void>;
  loadRange: (start: CalendarDate, end: CalendarDate) => Promise<NutritionDaySummary[]>;
  earliestDate: () => Promise<CalendarDate | null>;
  /** Recent entries across days, loaded on demand for "log again". */
  recentEntries: FoodEntry[];
  loadRecentEntries: () => Promise<void>;
  saveFood: (input: { id: string; date: CalendarDate; name: string | null; kcal: number | null; proteinG: number | null; expected: FoodEntry | null }) => Promise<FoodEntry>;
  deleteFood: (entry: FoodEntry) => Promise<void>;
  restoreFood: (entry: FoodEntry) => Promise<void>;
  setCompletion: (date: CalendarDate, patch: { calories?: boolean; protein?: boolean }) => Promise<DayCompletion>;
  addDrink: (drink: Drink) => Promise<void>;
  updateDrink: (drink: Drink, volumeMl: number) => Promise<void>;
  deleteDrink: (drink: Drink) => Promise<void>;
  saveFavorite: (favorite: Omit<FoodFavorite, "revision" | "updatedAt">) => Promise<void>;
  deleteFavorite: (id: string) => Promise<void>;
  saveGoal: (input: NutritionGoalInput) => Promise<NutritionGoal>;
  savePreferences: (preferences: Omit<NutritionPreferences, "revision">) => Promise<void>;
  saveRoutineVersion: (version: SupplementRoutineVersion) => Promise<void>;
  recordSupplement: (event: SupplementEvent) => Promise<void>;
  clearSupplement: (event: SupplementEvent) => Promise<void>;
  decideReview: (decision: ReviewDecision, newGoal: NutritionGoalInput | null, expectedGoal: { id: string; revision: number } | null) => Promise<void>;
};

let repository: NutritionRepository | null = null;
let generation = 0;

function emptyState() {
  return { setup: null, setupError: null, days: {}, dayErrors: {}, dataVersion: 0, recentEntries: [] as FoodEntry[] };
}

export const useNutritionStore = create<NutritionState>((set, get) => {
  /** The repository for the bound account, or an error if none is bound. */
  function repo() {
    if (!repository || repository.accountId !== get().accountId) throw new Error("Sign in to log nutrition.");
    return { repo: repository, token: generation };
  }
  const current = (token: number) => token === generation;
  function patchDay(date: CalendarDate, change: (day: NutritionDay) => NutritionDay) {
    const day = get().days[date] ?? { date, entries: [], completion: null, drinks: [], supplementEvents: [] };
    set({ days: { ...get().days, [date]: change(day) } });
  }
  const touched = () => set({ dataVersion: get().dataVersion + 1 });
  async function refreshDay(date: CalendarDate, token: number) {
    try { await get().loadDay(date, true); } catch { /* the change itself succeeded */ }
    if (current(token)) touched();
  }

  return {
    accountId: null,
    ...emptyState(),
    bindAccount: (accountId) => {
      const next = accountId == null ? null : String(accountId);
      if (next === get().accountId) return;
      generation += 1;
      repository = next ? createNutritionRepository(next) : null;
      set({ accountId: next, ...emptyState() });
    },
    loadSetup: async (force = false) => {
      if (get().setup && !force) return;
      const { repo: active, token } = repo();
      try {
        const setup = await active.loadSetup();
        if (current(token)) set({ setup, setupError: null });
      } catch (error) {
        if (current(token)) set({ setupError: error instanceof Error ? error.message : "Could not load nutrition goals." });
        throw error;
      }
    },
    loadDay: async (date, force = false) => {
      if (get().days[date] && !force) return;
      const { repo: active, token } = repo();
      try {
        const day = await active.loadDay(date);
        if (!current(token)) return;
        const { [date]: _cleared, ...dayErrors } = get().dayErrors;
        set({ days: { ...get().days, [date]: day }, dayErrors });
      } catch (error) {
        if (current(token)) set({ dayErrors: { ...get().dayErrors, [date]: error instanceof Error ? error.message : "Could not load this day." } });
        throw error;
      }
    },
    loadRange: async (start, end) => {
      const { repo: active, token } = repo();
      const summaries = await active.loadRange(start, end);
      if (!current(token)) throw new Error("Your account changed.");
      return summaries;
    },
    earliestDate: async () => repo().repo.earliestDate(),
    loadRecentEntries: async () => {
      const { repo: active, token } = repo();
      const recentEntries = await active.recentEntries(60);
      if (current(token)) set({ recentEntries });
    },
    saveFood: async ({ id, date, name, kcal, proteinG, expected }) => {
      const { repo: active, token } = repo();
      const entry = await active.saveFoodEntry({ id, date, name, kcal, proteinG, expectedRevision: expected?.revision ?? null });
      if (!current(token)) return entry;
      if (expected && expected.date !== date) patchDay(expected.date, (day) => ({ ...day, entries: day.entries.filter((item) => item.id !== id) }));
      patchDay(date, (day) => ({ ...day, entries: [...day.entries.filter((item) => item.id !== id), entry].sort((left, right) => left.createdAt.localeCompare(right.createdAt)) }));
      set({ recentEntries: [entry, ...get().recentEntries.filter((item) => item.id !== entry.id)].slice(0, 60) });
      // The server reopened affected completion flags in the same write; read them back.
      await refreshDay(date, token);
      if (expected && expected.date !== date) await refreshDay(expected.date, token);
      return entry;
    },
    deleteFood: async (entry) => {
      const { repo: active, token } = repo();
      await active.deleteFoodEntry(entry.id, entry.revision);
      if (!current(token)) return;
      patchDay(entry.date, (day) => ({ ...day, entries: day.entries.filter((item) => item.id !== entry.id) }));
      await refreshDay(entry.date, token);
    },
    restoreFood: async (entry) => {
      const { repo: active, token } = repo();
      await active.restoreFoodEntry(entry);
      if (current(token)) await refreshDay(entry.date, token);
    },
    setCompletion: async (date, patch) => {
      const { repo: active, token } = repo();
      const completion = await active.setCompletion(date, patch);
      if (current(token)) { patchDay(date, (day) => ({ ...day, completion })); touched(); }
      return completion;
    },
    addDrink: async (drink) => {
      const { repo: active, token } = repo();
      // Shown at once; a failure takes it back out and the caller keeps the same id to retry.
      patchDay(drink.date, (day) => ({ ...day, drinks: [...day.drinks.filter((item) => item.id !== drink.id), drink] }));
      try {
        const saved = await active.addDrink(drink);
        if (current(token)) { patchDay(drink.date, (day) => ({ ...day, drinks: day.drinks.map((item) => item.id === saved.id ? saved : item) })); touched(); }
      } catch (error) {
        if (current(token)) patchDay(drink.date, (day) => ({ ...day, drinks: day.drinks.filter((item) => item.id !== drink.id) }));
        throw error;
      }
    },
    updateDrink: async (drink, volumeMl) => {
      const { repo: active, token } = repo();
      await active.updateDrink(drink.id, volumeMl);
      if (current(token)) { patchDay(drink.date, (day) => ({ ...day, drinks: day.drinks.map((item) => item.id === drink.id ? { ...item, volumeMl } : item) })); touched(); }
    },
    deleteDrink: async (drink) => {
      const { repo: active, token } = repo();
      await active.deleteDrink(drink.id);
      if (current(token)) { patchDay(drink.date, (day) => ({ ...day, drinks: day.drinks.filter((item) => item.id !== drink.id) })); touched(); }
    },
    saveFavorite: async (favorite) => {
      const { repo: active, token } = repo();
      const saved = await active.saveFavorite(favorite);
      const setup = get().setup;
      if (current(token) && setup) set({ setup: { ...setup, favorites: [...setup.favorites.filter((item) => item.id !== saved.id), saved].sort((left, right) => left.name.localeCompare(right.name)) } });
    },
    deleteFavorite: async (id) => {
      const { repo: active, token } = repo();
      await active.deleteFavorite(id);
      const setup = get().setup;
      if (current(token) && setup) set({ setup: { ...setup, favorites: setup.favorites.filter((item) => item.id !== id) } });
    },
    saveGoal: async (input) => {
      const { repo: active, token } = repo();
      const existing = get().setup?.goals.find((goal) => goal.effectiveDate === input.effectiveDate) ?? null;
      const goal = await active.saveGoal({ ...input, id: existing?.id ?? input.id ?? createRequestId() }, existing?.revision ?? null);
      const setup = get().setup;
      if (current(token) && setup) { set({ setup: { ...setup, goals: [...setup.goals.filter((item) => item.effectiveDate !== goal.effectiveDate), goal] } }); touched(); }
      return goal;
    },
    savePreferences: async (preferences) => {
      const { repo: active, token } = repo();
      const saved = await active.savePreferences(preferences, get().setup?.preferences.revision ?? 0);
      const setup = get().setup;
      if (current(token) && setup) { set({ setup: { ...setup, preferences: saved } }); touched(); }
    },
    saveRoutineVersion: async (version) => {
      const { repo: active, token } = repo();
      await active.saveRoutineVersion(version);
      if (current(token)) { await get().loadSetup(true); touched(); }
    },
    recordSupplement: async (event) => {
      const { repo: active, token } = repo();
      const saved = await active.recordSupplement(event);
      if (current(token)) {
        patchDay(event.date, (day) => ({ ...day, supplementEvents: [...day.supplementEvents.filter((item) => item.id !== saved.id
          && !(saved.routineId !== null && item.routineId === saved.routineId && item.slot === saved.slot)), saved] }));
        touched();
      }
    },
    clearSupplement: async (event) => {
      const { repo: active, token } = repo();
      await active.clearSupplement(event.id);
      if (current(token)) { patchDay(event.date, (day) => ({ ...day, supplementEvents: day.supplementEvents.filter((item) => item.id !== event.id) })); touched(); }
    },
    decideReview: async (decision, newGoal, expectedGoal) => {
      const { repo: active, token } = repo();
      await active.decideReview(decision, newGoal ? { ...newGoal, id: newGoal.id ?? createRequestId() } : null, expectedGoal);
      if (current(token)) { await get().loadSetup(true); touched(); }
    }
  };
});
