import { describe, expect, it } from "vitest";

import { barFraction, completionEligibility, effectiveCompletion, foodTotals, invalidateCompletion, parseAmount, parseFoodInput, recentFoods, remainingLabel, reopenedMetrics } from "./food";
import { describeRate, emptyGoalDraft, goalOn, parseGoalDraft } from "./goals";
import { adherence, adherenceForRange, dueSlots, formatDose, validateRoutineDraft } from "./supplements";
import { formatWater, fromMillilitres, lastDrink, mlPerUsFluidOunce, parseWaterAmount, toMillilitres, waterPresets, waterTotal } from "./water";
import type { FoodEntry, NutritionGoal, SupplementEvent, SupplementRoutine } from "./types";
import { dateToVancouverIso } from "@/utils/date";

const entry = (id: string, kcal: number | null, proteinG: number | null, date = "2026-12-19", createdAt = `2026-12-19T1${id}:00:00.000Z`): FoodEntry =>
  ({ id, date, name: null, kcal, proteinG, createdAt, updatedAt: createdAt, revision: 1 });

describe("food input", () => {
  it("reads decimal commas, grouped thousands and blanks", () => {
    expect(parseAmount("12,5")).toBe(12.5);
    expect(parseAmount("1,840")).toBe(1840);
    expect(parseAmount("1 840")).toBe(1840);
    expect(parseAmount("  ")).toBeNull();
    expect(parseAmount("abc")).toBeNaN();
    expect(parseAmount("1e5")).toBeNaN();
    expect(parseAmount("Infinity")).toBeNaN();
  });

  it("accepts calories alone, protein alone, both, and one explicit zero", () => {
    expect(parseFoodInput({ kcal: "500", proteinG: "" })).toEqual({ ok: true, value: { name: null, kcal: 500, proteinG: null } });
    expect(parseFoodInput({ kcal: "", proteinG: "35" })).toEqual({ ok: true, value: { name: null, kcal: null, proteinG: 35 } });
    expect(parseFoodInput({ kcal: "0", proteinG: "25", name: "  Whey  shake " })).toEqual({ ok: true, value: { name: "Whey shake", kcal: 0, proteinG: 25 } });
  });

  it("rejects negatives, non-numbers, blanks, all-zero saves and invalid dates", () => {
    expect(parseFoodInput({ kcal: "-5", proteinG: "" })).toMatchObject({ ok: false, errors: { kcal: expect.stringContaining("negative") } });
    expect(parseFoodInput({ kcal: "abc", proteinG: "" })).toMatchObject({ ok: false, errors: { kcal: expect.any(String) } });
    expect(parseFoodInput({ kcal: "", proteinG: "" })).toMatchObject({ ok: false, errors: { form: expect.any(String) } });
    expect(parseFoodInput({ kcal: "0", proteinG: "0" })).toMatchObject({ ok: false, errors: { form: expect.stringContaining("zero") } });
    expect(parseFoodInput({ kcal: "0", proteinG: "" })).toMatchObject({ ok: false });
    expect(parseFoodInput({ kcal: "500", proteinG: "", date: "2026-02-30" })).toMatchObject({ ok: false, errors: { date: expect.any(String) } });
    expect(parseFoodInput({ kcal: "50000", proteinG: "" })).toMatchObject({ ok: false });
  });

  it("adds entries and edits by replacement: 500/35 + 700/51 = 1,200/86, then 650 → 1,150", () => {
    const first = entry("1", 500, 35);
    const second = entry("2", 700, 51);
    expect(foodTotals([first, second])).toMatchObject({ kcal: 1200, proteinG: 86, kcalUnknown: 0 });
    expect(foodTotals([first, { ...second, kcal: 650 }])).toMatchObject({ kcal: 1150, proteinG: 86 });
    expect(foodTotals([first])).toMatchObject({ kcal: 500, proteinG: 35 });
  });

  it("keeps unknown amounts unknown rather than zero", () => {
    expect(foodTotals([])).toEqual({ entryCount: 0, kcal: null, proteinG: null, kcalUnknown: 0, proteinUnknown: 0 });
    expect(foodTotals([entry("1", 500, null)])).toMatchObject({ kcal: 500, proteinG: null, proteinUnknown: 1 });
  });

  it("confirms a metric only with at least one entry and every value known", () => {
    expect(completionEligibility([], "kcal").eligible).toBe(false);
    const missing = completionEligibility([entry("1", 500, 30), entry("2", null, 20)], "kcal");
    expect(missing.eligible).toBe(false);
    expect(missing.missing.map((item) => item.id)).toEqual(["2"]);
    expect(completionEligibility([entry("1", 500, 30), entry("2", null, 20)], "proteinG").eligible).toBe(true);
  });

  it("reopens only the metrics an edit changed, and both for add or delete", () => {
    expect(reopenedMetrics(null, entry("1", 1, 1))).toEqual({ calories: true, protein: true });
    expect(reopenedMetrics(entry("1", 500, 30), entry("1", 650, 30))).toEqual({ calories: true, protein: false });
    const completion = { date: "2026-12-19", caloriesComplete: true, proteinComplete: true, revision: 1 };
    expect(invalidateCompletion(completion, { calories: true, protein: false })).toEqual({ ...completion, caloriesComplete: false, revision: 2 });
    expect(invalidateCompletion(completion, { calories: false, protein: false })).toBe(completion);
  });

  it("never trusts a stored completion that no longer matches its entries", () => {
    const completion = { date: "2026-12-19", caloriesComplete: true, proteinComplete: true, revision: 1 };
    expect(effectiveCompletion([entry("1", 500, null)], completion)).toEqual({ caloriesComplete: true, proteinComplete: false });
  });

  it("labels remaining amounts and overages neutrally and caps only the bar", () => {
    expect(remainingLabel(1840, 2500, "kcal")).toBe("660 kcal left");
    expect(remainingLabel(2580, 2500, "kcal")).toBe("80 kcal over");
    expect(remainingLabel(1840, null, "kcal")).toBeNull();
    expect(barFraction(2580, 2500)).toBe(1);
    expect(barFraction(1250, 2500)).toBe(0.5);
  });

  it("offers recent foods newest first, once each", () => {
    const foods = recentFoods([{ ...entry("1", 500, 35), name: "Shake" }, { ...entry("2", 500, 35), name: "shake" }, { ...entry("3", 640, 42), name: "Lunch" }]);
    expect(foods.map((food) => food.name)).toEqual(["Lunch", "shake"]);
  });
});

describe("water", () => {
  it("stores millilitres and converts only for display, with no drift", () => {
    expect(toMillilitres(1.25, "l")).toBe(1250);
    expect(toMillilitres(8, "floz")).toBeCloseTo(236.59, 2);
    const drinks = Array.from({ length: 100 }, (_, index) => ({ id: String(index), date: "2026-12-19", loggedAt: "", volumeMl: toMillilitres(8, "floz") }));
    expect(fromMillilitres(waterTotal(drinks), "floz")).toBeCloseTo(800, 1);
    expect(formatWater(1250, "l")).toBe("1.25 L");
    expect(formatWater(1000, "l")).toBe("1 L");
    expect(formatWater(mlPerUsFluidOunce * 16, "floz")).toBe("16 fl oz");
  });

  it("offers presets in the chosen unit and validates a custom amount", () => {
    expect(waterPresets("ml").map((preset) => preset.ml)).toEqual([250, 500]);
    expect(waterPresets("floz")[0].label).toBe("+8 fl oz");
    expect(parseWaterAmount("0,5", "l")).toEqual({ ok: true, ml: 500 });
    expect(parseWaterAmount("0", "ml")).toMatchObject({ ok: false });
    expect(parseWaterAmount("9000", "ml")).toMatchObject({ ok: false });
  });

  it("undo removes the newest drink", () => {
    expect(lastDrink([{ id: "a", date: "d", loggedAt: "2026-12-19T10:00:00Z", volumeMl: 250 }, { id: "b", date: "d", loggedAt: "2026-12-19T11:00:00Z", volumeMl: 500 }])?.id).toBe("b");
  });
});

describe("supplements", () => {
  const morningEvening: SupplementRoutine = { id: "r1", versions: [
    { routineId: "r1", effectiveDate: "2026-12-01", name: "Fish oil", amount: "1000", unit: "mg", weekdays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], slots: ["Morning", "Evening"], note: null, archived: false, createdAt: "2026-12-01T00:00:00Z" },
    { routineId: "r1", effectiveDate: "2026-12-19", name: "Fish oil", amount: "1000", unit: "mg", weekdays: ["mon"], slots: ["Morning", "Evening"], note: null, archived: true, createdAt: "2026-12-19T00:00:00Z" }
  ] };
  const event = (date: string, slot: string, status: "taken" | "skipped"): SupplementEvent => ({ id: `${date}-${slot}`, date, routineId: "r1", slot, status, recordedAt: `${date}T08:00:00Z`, name: "Fish oil", amount: "1000", unit: "mg" });

  it("counts taken over scheduled, keeps skips visible and marks past unmarked slots unknown", () => {
    const yesterday = "2026-12-18";
    const events = [event(yesterday, "Morning", "taken"), event(yesterday, "Evening", "skipped")];
    expect(adherence(dueSlots([morningEvening], events, yesterday), yesterday, "2026-12-19")).toEqual({ scheduled: 2, taken: 1, skipped: 1, unknown: 0, pending: 0 });
    expect(adherence(dueSlots([morningEvening], [], "2026-12-17"), "2026-12-17", "2026-12-19")).toMatchObject({ scheduled: 2, unknown: 2 });
  });

  it("archiving today leaves yesterday's count unchanged and keeps a dose already recorded today", () => {
    const today = "2026-12-19";
    expect(dueSlots([morningEvening], [], today)).toEqual([]);
    const kept = dueSlots([morningEvening], [event(today, "Morning", "taken")], today);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ retained: true, slot: "Morning" });
    expect(adherence(dueSlots([morningEvening], [event("2026-12-18", "Morning", "taken")], "2026-12-18"), "2026-12-18", today)).toMatchObject({ scheduled: 2, taken: 1 });
  });

  it("never counts one-off intakes toward the schedule and separates days without a schedule", () => {
    const oneOff: SupplementEvent = { id: "x", date: "2026-12-18", routineId: null, slot: null, status: "taken", recordedAt: "", name: "Creatine", amount: null, unit: null };
    expect(adherence(dueSlots([morningEvening], [oneOff], "2026-12-18"), "2026-12-18", "2026-12-19").taken).toBe(0);
    expect(adherenceForRange([morningEvening], [], ["2026-11-30", "2026-12-01"], "2026-12-19")).toMatchObject({ daysWithSchedule: 1, daysWithoutSchedule: 1, scheduled: 2 });
  });

  it("preserves units as entered and validates routines", () => {
    expect(formatDose("5000", "IU")).toBe("5000 IU");
    expect(validateRoutineDraft({ name: "", amount: "", unit: "", weekdays: ["mon"], slots: [], note: "" })).toMatchObject({ ok: false });
    expect(validateRoutineDraft({ name: "Vitamin D", amount: "", unit: "", weekdays: [], slots: [], note: "" })).toMatchObject({ ok: false });
    expect(validateRoutineDraft({ name: "Vitamin D", amount: "25", unit: "µg", weekdays: ["sun", "mon"], slots: ["Morning", "Morning"], note: "" }))
      .toEqual({ ok: true, value: { name: "Vitamin D", amount: "25", unit: "µg", weekdays: ["mon", "sun"], slots: ["Morning"], note: null } });
  });
});

describe("goals", () => {
  const goal = (effectiveDate: string, calorieTarget: number, revision = 1): NutritionGoal => ({
    id: effectiveDate, effectiveDate, mode: "gain", calorieTarget, proteinTargetG: 160, waterTargetMl: null, weeklyRateMinLb: 0.44, weeklyRateMaxLb: 0.66, calorieStepKcal: null, revision, createdAt: ""
  });

  it("compares each day with the plan in force then", () => {
    const goals = [goal("2026-12-01", 2500), goal("2026-12-10", 2600)];
    expect(goalOn(goals, "2026-11-30")).toBeNull();
    expect(goalOn(goals, "2026-12-09")?.calorieTarget).toBe(2500);
    expect(goalOn(goals, "2026-12-10")?.calorieTarget).toBe(2600);
  });

  it("stores ranges as signed pounds and treats kg and lb input as equivalent", () => {
    const kg = parseGoalDraft({ mode: "gain", calories: "2500", protein: "160", water: "2", rateLow: "0.2", rateHigh: "0.3", step: "100" }, "2026-12-19", "kg", "l");
    const lb = parseGoalDraft({ mode: "gain", calories: "2500", protein: "160", water: "2000", rateLow: String(0.2 * 2.2046226218), rateHigh: String(0.3 * 2.2046226218), step: "100" }, "2026-12-19", "lb", "ml");
    if (!kg.ok || !lb.ok) throw new Error("expected valid goals");
    expect(kg.value.weeklyRateMinLb).toBeCloseTo(lb.value.weeklyRateMinLb!, 9);
    expect(kg.value.waterTargetMl).toBe(2000);
    expect(describeRate({ ...kg.value }, "kg")).toBe("Gain 0.2–0.3 kg a week");
    const lose = parseGoalDraft({ mode: "lose", calories: "", protein: "", water: "", rateLow: "0.25", rateHigh: "0.5", step: "" }, "2026-12-19", "kg", "ml");
    if (!lose.ok) throw new Error("expected valid goal");
    expect(lose.value.weeklyRateMinLb).toBeLessThan(lose.value.weeklyRateMaxLb!);
    expect(lose.value.weeklyRateMaxLb).toBeLessThan(0);
    expect(describeRate(lose.value, "kg")).toBe("Lose 0.25–0.5 kg a week");
    expect(emptyGoalDraft({ ...goal("2026-12-01", 2500), ...lose.value, id: "x", revision: 1, createdAt: "" }, "kg", "ml")).toMatchObject({ rateLow: "0.25", rateHigh: "0.5" });
  });

  it("allows every target to be blank and rejects reversed or one-sided ranges", () => {
    expect(parseGoalDraft({ mode: "track", calories: "", protein: "", water: "", rateLow: "", rateHigh: "", step: "" }, "2026-12-19", "kg", "ml")).toMatchObject({ ok: true });
    expect(parseGoalDraft({ mode: "gain", calories: "", protein: "", water: "", rateLow: "0.3", rateHigh: "0.2", step: "" }, "2026-12-19", "kg", "ml")).toMatchObject({ ok: false });
    expect(parseGoalDraft({ mode: "gain", calories: "", protein: "", water: "", rateLow: "0.3", rateHigh: "", step: "" }, "2026-12-19", "kg", "ml")).toMatchObject({ ok: false });
    expect(parseGoalDraft({ mode: "gain", calories: "-1", protein: "", water: "", rateLow: "", rateHigh: "", step: "" }, "2026-12-19", "kg", "ml")).toMatchObject({ ok: false });
  });
});

describe("calendar dates", () => {
  it("uses the Vancouver calendar across midnight and DST", () => {
    expect(dateToVancouverIso(new Date("2026-12-20T07:59:00Z"))).toBe("2026-12-19");
    expect(dateToVancouverIso(new Date("2026-12-20T08:00:00Z"))).toBe("2026-12-20");
    // Fall back on 2026-11-01: 01:30 happens twice and is still the 1st.
    expect(dateToVancouverIso(new Date("2026-11-01T08:30:00Z"))).toBe("2026-11-01");
    expect(dateToVancouverIso(new Date("2026-11-01T09:30:00Z"))).toBe("2026-11-01");
    expect(dateToVancouverIso(new Date("2026-03-08T10:30:00Z"))).toBe("2026-03-08");
  });
});
