import { addCalendarDays, calendarWeekday } from "@/domain/calendar";
import type { CalendarDate } from "@/domain/types";
import { emptyNutritionDocument, type NutritionDocument } from "@/services/nutrition/localDocument";
import type { FoodEntry, SupplementEvent } from "@/services/nutrition/types";
import { weekStartOf } from "@/services/nutrition/weeklyReview";

/**
 * Development-only nutrition fixtures for the local preview and tests. They are deterministic,
 * built relative to a given day, and written only into the local demo document: never into a
 * cloud project or a real account. None of these numbers is a default for anyone.
 */
export type NutritionScenario = "realistic" | "sparse" | "conflicting";

function noise(seed: number) {
  const value = Math.sin(seed * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

const meals: Array<{ name: string; kcal: number; protein: number }> = [
  { name: "Breakfast", kcal: 640, protein: 42 },
  { name: "Lunch", kcal: 780, protein: 48 },
  { name: "Dinner", kcal: 820, protein: 52 },
  { name: "Shake", kcal: 280, protein: 30 }
];

export function buildNutritionFixture(scenario: NutritionScenario, today: CalendarDate, weeks = 9): NutritionDocument {
  const doc = emptyNutritionDocument();
  const start = addCalendarDays(weekStartOf(today), -weeks * 7);
  const lastWeek = addCalendarDays(weekStartOf(today), -7);
  const stamp = (date: CalendarDate, hour: number) => `${date}T${String(hour).padStart(2, "0")}:00:00.000Z`;
  doc.goals.push({ id: "fixture-goal-1", effectiveDate: start, mode: "gain", calorieTarget: 2500, proteinTargetG: 160, waterTargetMl: 3000,
    weeklyRateMinLb: 0.44, weeklyRateMaxLb: 0.66, calorieStepKcal: 100, revision: 1, createdAt: stamp(start, 12) });
  if (scenario === "conflicting") {
    // The plan changes in the middle of the latest complete week, so that week can't be judged against one plan.
    const changed = addCalendarDays(lastWeek, 2);
    doc.goals.push({ id: "fixture-goal-2", effectiveDate: changed, mode: "gain", calorieTarget: 2700, proteinTargetG: 170, waterTargetMl: 3000,
      weeklyRateMinLb: 0.5, weeklyRateMaxLb: 0.75, calorieStepKcal: 100, revision: 1, createdAt: stamp(changed, 12) });
  }
  doc.preferences = { waterUnit: "ml", bottleMl: 750, guidanceEnabled: true, revision: 1 };
  doc.routineVersions.push(
    { routineId: "fixture-fish-oil", effectiveDate: start, name: "Fish oil", amount: "1000", unit: "mg", weekdays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], slots: ["Morning", "Evening"], note: null, archived: false, createdAt: stamp(start, 12) },
    { routineId: "fixture-vitamin-d", effectiveDate: start, name: "Vitamin D", amount: "1000", unit: "IU", weekdays: ["mon", "tue", "wed", "thu", "fri"], slots: [], note: "With breakfast", archived: false, createdAt: stamp(start, 12) }
  );
  doc.favorites.push({ id: "fixture-favourite-shake", name: "Shake", kcal: 280, proteinG: 30, updatedAt: stamp(start, 12), revision: 1 });

  for (let offset = 0; offset < weeks * 7 + 7; offset += 1) {
    const date = addCalendarDays(start, offset);
    if (date >= today) break;
    const weekday = calendarWeekday(date);
    const seed = offset + 1;
    if (scenario === "sparse" && !["mon", "wed", "sat"].includes(weekday)) continue;
    const entries: FoodEntry[] = meals.map((meal, index) => {
      const kcal = Math.round(meal.kcal * (0.92 + noise(seed * 11 + index) * 0.16));
      const unknownProtein = scenario === "conflicting" && date >= lastWeek && index === 3 && noise(seed * 3) < 0.5;
      return { id: `fixture-food-${date}-${index}`, date, name: meal.name, kcal, proteinG: unknownProtein ? null : Math.round(meal.protein * (0.9 + noise(seed * 13 + index) * 0.2)),
        createdAt: stamp(date, 14 + index * 3), updatedAt: stamp(date, 14 + index * 3), revision: 1 };
    });
    doc.entries.push(...entries);
    // About one day in eight is left unfinished, as in a real log.
    const finished = noise(seed * 17) > 0.12;
    if (finished) {
      const proteinKnown = entries.every((entry) => entry.proteinG !== null);
      doc.completions.push({ date, caloriesComplete: true, proteinComplete: proteinKnown, revision: 1 });
    }
    const drinks = 3 + Math.floor(noise(seed * 19) * 3);
    for (let index = 0; index < drinks; index += 1) {
      doc.drinks.push({ id: `fixture-drink-${date}-${index}`, date, loggedAt: stamp(date, 15 + index * 2), volumeMl: index === 0 ? 750 : 500 });
    }
    const events: SupplementEvent[] = [];
    for (const slot of ["Morning", "Evening"]) {
      const roll = noise(seed * 23 + slot.length);
      if (roll < 0.08) continue;
      events.push({ id: `fixture-fish-${date}-${slot}`, date, routineId: "fixture-fish-oil", slot, status: roll < 0.15 ? "skipped" : "taken", recordedAt: stamp(date, slot === "Morning" ? 15 : 3), name: "Fish oil", amount: "1000", unit: "mg" });
    }
    if (!["sat", "sun"].includes(weekday) && noise(seed * 29) > 0.1) {
      events.push({ id: `fixture-vitd-${date}`, date, routineId: "fixture-vitamin-d", slot: "", status: "taken", recordedAt: stamp(date, 15), name: "Vitamin D", amount: "1000", unit: "IU" });
    }
    doc.supplementEvents.push(...events);
  }
  return doc;
}

/** Fixture weigh-ins, in pounds, for tests that need a matching body-weight series. */
export function fixtureWeighIns(today: CalendarDate, weeklyGainLb: number, weeks = 9) {
  const start = addCalendarDays(weekStartOf(today), -weeks * 7);
  const result: Array<{ date: CalendarDate; weightLb: number }> = [];
  for (let offset = 0; offset < weeks * 7; offset += 1) {
    const date = addCalendarDays(start, offset);
    if (date >= today || noise(offset + 401) < 0.3) continue;
    result.push({ date, weightLb: 176 + (offset / 7) * weeklyGainLb + (noise(offset + 907) - 0.5) * 0.4 });
  }
  return result;
}
