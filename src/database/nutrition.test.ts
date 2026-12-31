import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/database/database", () => ({ cloudClient: () => null }));

import { createNutritionRepository, nutritionStorageKey } from "@/database/nutrition";
import { dueSlots, adherence } from "@/services/nutrition/supplements";
import { lastDrink, waterTotal } from "@/services/nutrition/water";
import { foodTotals } from "@/services/nutrition/food";
import type { NutritionGoalInput, ReviewDecision } from "@/services/nutrition/types";

function memoryStorage() {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
}

const date = "2026-12-19";
let storage = memoryStorage();
beforeEach(() => { storage = memoryStorage(); });

describe("food log persistence (local preview)", () => {
  it("adds, edits, deletes and restores with correct totals across reloads", async () => {
    const repo = createNutritionRepository("a", storage);
    await repo.saveFoodEntry({ id: "f1", date, name: "Shake", kcal: 500, proteinG: 35, expectedRevision: null });
    const second = await repo.saveFoodEntry({ id: "f2", date, name: "Breakfast", kcal: 700, proteinG: 51, expectedRevision: null });
    expect(foodTotals((await repo.loadDay(date)).entries)).toMatchObject({ kcal: 1200, proteinG: 86 });
    const edited = await repo.saveFoodEntry({ id: "f2", date, name: "Breakfast", kcal: 650, proteinG: 51, expectedRevision: second.revision });
    // A fresh repository reads only what was stored: a reload.
    const reloaded = createNutritionRepository("a", storage);
    expect(foodTotals((await reloaded.loadDay(date)).entries)).toMatchObject({ kcal: 1150, proteinG: 86 });
    await reloaded.deleteFoodEntry("f2", edited.revision);
    expect(foodTotals((await reloaded.loadDay(date)).entries)).toMatchObject({ kcal: 500, proteinG: 35 });
    await reloaded.restoreFoodEntry(edited);
    expect(foodTotals((await reloaded.loadDay(date)).entries)).toMatchObject({ kcal: 1150 });
  });

  it("a retried create returns the stored entry instead of adding another", async () => {
    const repo = createNutritionRepository("a", storage);
    await repo.saveFoodEntry({ id: "f1", date, name: null, kcal: 500, proteinG: null, expectedRevision: null });
    await repo.saveFoodEntry({ id: "f1", date, name: null, kcal: 500, proteinG: null, expectedRevision: null });
    expect((await repo.loadDay(date)).entries).toHaveLength(1);
  });

  it("rejects a stale edit and keeps the stored value", async () => {
    const repo = createNutritionRepository("a", storage);
    const entry = await repo.saveFoodEntry({ id: "f1", date, name: null, kcal: 500, proteinG: 30, expectedRevision: null });
    await repo.saveFoodEntry({ id: "f1", date, name: null, kcal: 550, proteinG: 30, expectedRevision: entry.revision });
    await expect(repo.saveFoodEntry({ id: "f1", date, name: null, kcal: 999, proteinG: 30, expectedRevision: entry.revision })).rejects.toThrow(/changed elsewhere/);
    expect((await repo.loadDay(date)).entries[0].kcal).toBe(550);
  });

  it("backdating moves the entry and reopens both days", async () => {
    const repo = createNutritionRepository("a", storage);
    const entry = await repo.saveFoodEntry({ id: "f1", date, name: null, kcal: 500, proteinG: 30, expectedRevision: null });
    await repo.setCompletion(date, { calories: true, protein: true });
    await repo.saveFoodEntry({ id: "f1", date: "2026-12-18", name: null, kcal: 500, proteinG: 30, expectedRevision: entry.revision });
    expect((await repo.loadDay(date)).entries).toEqual([]);
    expect((await repo.loadDay(date)).completion).toMatchObject({ caloriesComplete: false, proteinComplete: false });
    expect((await repo.loadDay("2026-12-18")).entries).toHaveLength(1);
  });

  it("confirms only complete metrics and reopens them when food changes, not when water does", async () => {
    const repo = createNutritionRepository("a", storage);
    await expect(repo.setCompletion(date, { calories: true })).rejects.toThrow(/every food entry/);
    const lunch = await repo.saveFoodEntry({ id: "f1", date, name: "Lunch", kcal: 640, proteinG: 42, expectedRevision: null });
    await repo.saveFoodEntry({ id: "f2", date, name: "Snack", kcal: 200, proteinG: null, expectedRevision: null });
    await expect(repo.setCompletion(date, { protein: true })).rejects.toThrow(/every food entry has protein/);
    await repo.setCompletion(date, { calories: true });
    await repo.addDrink({ id: "d1", date, loggedAt: "2026-12-19T10:00:00Z", volumeMl: 250 });
    expect((await repo.loadDay(date)).completion?.caloriesComplete).toBe(true);
    await repo.saveFoodEntry({ id: "f1", date, name: "Lunch", kcal: 640, proteinG: 45, expectedRevision: lunch.revision });
    expect((await repo.loadDay(date)).completion?.caloriesComplete).toBe(true);
    await repo.saveFoodEntry({ id: "f3", date, name: null, kcal: 100, proteinG: 5, expectedRevision: null });
    expect((await repo.loadDay(date)).completion?.caloriesComplete).toBe(false);
  });
});

describe("water and supplements (local preview)", () => {
  it("two 250 mL drinks, a retry of the second and one undo leave 250 mL", async () => {
    const repo = createNutritionRepository("a", storage);
    await repo.addDrink({ id: "d1", date, loggedAt: "2026-12-19T10:00:00Z", volumeMl: 250 });
    const second = { id: "d2", date, loggedAt: "2026-12-19T10:00:01Z", volumeMl: 250 };
    await repo.addDrink(second);
    await repo.addDrink(second);
    expect(waterTotal((await repo.loadDay(date)).drinks)).toBe(500);
    await repo.deleteDrink(lastDrink((await repo.loadDay(date)).drinks)!.id);
    expect(waterTotal((await repo.loadDay(date)).drinks)).toBe(250);
  });

  it("marks a morning slot taken once, skips evening, and archiving leaves yesterday's count", async () => {
    const repo = createNutritionRepository("a", storage);
    const version = { routineId: "r1", effectiveDate: "2026-12-01", name: "Fish oil", amount: "1000", unit: "mg", weekdays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const, slots: ["Morning", "Evening"], note: null, archived: false, createdAt: "2026-12-01T00:00:00Z" };
    await repo.saveRoutineVersion({ ...version, weekdays: [...version.weekdays] });
    const yesterday = "2026-12-18";
    const mark = (id: string, slot: string, status: "taken" | "skipped") => repo.recordSupplement({ id, date: yesterday, routineId: "r1", slot, status, recordedAt: "2026-12-18T08:00:00Z", name: "Fish oil", amount: "1000", unit: "mg" });
    await mark("e1", "Morning", "taken");
    await mark("e2", "Morning", "taken");
    await mark("e3", "Evening", "skipped");
    const before = (await repo.loadDay(yesterday)).supplementEvents;
    expect(before).toHaveLength(2);
    await repo.saveRoutineVersion({ ...version, weekdays: [...version.weekdays], effectiveDate: date, archived: true, createdAt: "2026-12-19T09:00:00Z" });
    const routines = (await repo.loadSetup()).routines;
    expect(adherence(dueSlots(routines, before, yesterday), yesterday, date)).toEqual({ scheduled: 2, taken: 1, skipped: 1, unknown: 0, pending: 0 });
    expect(dueSlots(routines, [], date)).toEqual([]);
  });
});

describe("goals and reviews (local preview)", () => {
  const goalInput = (patch: Partial<NutritionGoalInput> = {}): NutritionGoalInput & { id: string } => ({
    id: "g1", effectiveDate: "2026-11-01", mode: "gain", calorieTarget: 2500, proteinTargetG: 160, waterTargetMl: null, weeklyRateMinLb: 0.44, weeklyRateMaxLb: 0.66, calorieStepKcal: 100, ...patch
  });
  const decision: ReviewDecision = { weekStart: "2026-12-07", algorithmVersion: "nutrition-review.v1", goalId: "g1", goalRevision: 1, evidenceKey: "k", action: "increase_calories", decision: "applied", decidedAt: "2026-12-16T10:00:00Z" };

  it("keeps goal history effective-dated and rejects stale edits", async () => {
    const repo = createNutritionRepository("a", storage);
    const first = await repo.saveGoal(goalInput(), null);
    await repo.saveGoal(goalInput({ id: "g2", effectiveDate: "2026-12-19", calorieTarget: 2600 }), null);
    await expect(repo.saveGoal(goalInput({ calorieTarget: 9 }), first.revision + 5)).rejects.toThrow(/changed elsewhere/);
    expect((await repo.loadSetup()).goals.map((goal) => [goal.effectiveDate, goal.calorieTarget])).toEqual([["2026-11-01", 2500], ["2026-12-19", 2600]]);
  });

  it("accepting a reviewed change twice changes the target once", async () => {
    const repo = createNutritionRepository("a", storage);
    await repo.saveGoal(goalInput(), null);
    const next = goalInput({ id: "g2", effectiveDate: "2026-12-17", calorieTarget: 2600 });
    const firstApply = await repo.decideReview(decision, next, { id: "g1", revision: 1 });
    const secondApply = await repo.decideReview({ ...decision, decidedAt: "2026-12-16T10:00:05Z" }, { ...next, id: "g3" }, { id: "g1", revision: 1 });
    expect(firstApply.goal?.calorieTarget).toBe(2600);
    expect(secondApply.goal).toBeNull();
    const goals = (await repo.loadSetup()).goals;
    expect(goals).toHaveLength(2);
    expect(goals.filter((goal) => goal.calorieTarget === 2600)).toHaveLength(1);
  });

  it("refuses to apply against a goal that changed since the review", async () => {
    const repo = createNutritionRepository("a", storage);
    await repo.saveGoal(goalInput(), null);
    await expect(repo.decideReview(decision, goalInput({ id: "g2", effectiveDate: "2026-12-17", calorieTarget: 2600 }), { id: "g1", revision: 7 })).rejects.toThrow(/goal changed/);
    expect((await repo.loadSetup()).goals).toHaveLength(1);
  });
});

describe("account scoping", () => {
  it("keeps each preview account's records apart", async () => {
    const a = createNutritionRepository("a", storage);
    const b = createNutritionRepository("b", storage);
    await a.saveFoodEntry({ id: "f1", date, name: "Private", kcal: 500, proteinG: null, expectedRevision: null });
    expect((await b.loadDay(date)).entries).toEqual([]);
    expect([...storage.values.keys()]).toEqual([nutritionStorageKey("a")]);
  });

  it("loads summaries by range without empty days", async () => {
    const repo = createNutritionRepository("a", storage);
    await repo.saveFoodEntry({ id: "f1", date: "2026-12-01", name: null, kcal: 500, proteinG: 20, expectedRevision: null });
    await repo.addDrink({ id: "d1", date: "2026-12-03", loggedAt: "2026-12-03T10:00:00Z", volumeMl: 500 });
    const summaries = await repo.loadRange("2026-11-25", "2026-12-05");
    expect(summaries.map((day) => day.date)).toEqual(["2026-12-01", "2026-12-03"]);
    expect(await repo.earliestDate()).toBe("2026-12-01");
  });
});
