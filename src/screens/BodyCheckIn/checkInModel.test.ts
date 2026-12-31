import { expect, it } from "vitest";
import type { BodyMeasurementLog } from "@/types";
import { createBodyCheckInDraft } from "./bodyCheckInForm";
import { hasUnsavedInput, isLeftoverDay, steppedWeight, typedWeight, weighInNote } from "./checkInModel";

const log = (id: number, logged_date: string, weight: number | null) => ({ id, logged_date, weight }) as unknown as BodyMeasurementLog;
const draft = (weight: string) => ({ ...createBodyCheckInDraft("2026-12-20", { weight: "lb", length: "in" } as never), weight });

it("reads a typed weight with a point or a comma", () => {
  expect(typedWeight("181.4")).toBe(181.4);
  expect(typedWeight("181,4")).toBe(181.4);
  expect(typedWeight("")).toBeNull();
  expect(typedWeight("abc")).toBeNull();
});

it("steps the weight by a tenth, so every reading can be reached", () => {
  expect(steppedWeight(80.2, 1)).toBe(80.3);
  expect(steppedWeight(80.2, -1)).toBe(80.1);
  expect(steppedWeight(80.25, 1)).toBe(80.4);
  expect(steppedWeight(0, -1)).toBe(0);
  let weight = 80;
  for (let tap = 0; tap < 10; tap += 1) weight = steppedWeight(weight, 1);
  expect(weight).toBe(81);
});

it("compares with the last weigh-in and averages only the past week", () => {
  const logs = [log(1, "2026-12-01", 190), log(2, "2026-12-16", 182), log(3, "2026-12-18", 180), log(4, "2026-12-19", null)];
  expect(weighInNote(draft("181"), logs)).toMatchObject({ previous: 180 });
  expect(weighInNote(draft("181"), logs).text).toMatch(/^\+1\.0 lb from .* · last 7 days average 181\.0$/);
  expect(weighInNote(draft("180"), logs).text).toMatch(/^Same as /);
  expect(weighInNote(draft("180"), []).previous).toBeNull();
  expect(weighInNote(draft("180"), []).text).not.toMatch(/from|average/);
});

it("knows whether leaving would lose anything", () => {
  const blank = draft("");
  expect(hasUnsavedInput(blank, null)).toBe(false);
  expect(hasUnsavedInput(draft("181"), null)).toBe(true);
  expect(hasUnsavedInput(draft("181"), draft("181"))).toBe(false);
  expect(hasUnsavedInput({ ...draft("181"), notes: "after lunch" }, draft("181"))).toBe(true);
});

it("goes back to today only when an older day was merely looked at", () => {
  expect(isLeftoverDay(draft("181"), draft("181"), "2026-12-21")).toBe(true);
  expect(isLeftoverDay(draft(""), null, "2026-12-21")).toBe(true);
  expect(isLeftoverDay(draft("182"), draft("181"), "2026-12-21")).toBe(false);
  expect(isLeftoverDay(draft("181"), null, "2026-12-21")).toBe(false);
  expect(isLeftoverDay(draft("181"), draft("181"), "2026-12-20")).toBe(false);
  expect(isLeftoverDay({ ...draft("181"), pending: {} as never }, draft("181"), "2026-12-21")).toBe(false);
});
