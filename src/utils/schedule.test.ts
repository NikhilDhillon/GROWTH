import { describe, expect, it } from "vitest";
import type { TrainingSplitDay } from "@/types";
import { splitSessionDays } from "./schedule";

const split = [
  { key: "mon", label: "Mon", muscles: ["Back", "Biceps"] },
  { key: "tue", label: "Tue", muscles: ["Legs"] },
  { key: "wed", label: "Wed", muscles: ["Chest", "Triceps"] },
  { key: "thu", label: "Thu", muscles: ["Back", "Biceps"] },
  { key: "fri", label: "Fri", muscles: ["Legs"] },
  { key: "sat", label: "Sat", muscles: [] },
  { key: "sun", label: "Sun", muscles: ["Chest", "Triceps"] }
] as TrainingSplitDay[];

describe("splitSessionDays", () => {
  it("offers every training day of the saved split on a rest day, next one first", () => {
    expect(splitSessionDays(split, "sat").map((day) => day.key)).toEqual(["sun", "mon", "tue", "wed", "thu", "fri"]);
  });

  it("starts with today on a training day and wraps the week", () => {
    expect(splitSessionDays(split, "thu").map((day) => day.key)).toEqual(["thu", "fri", "sun", "mon", "tue", "wed"]);
  });

  it("keeps days that train the same muscles apart, since each has its own list", () => {
    expect(splitSessionDays(split, "sat").filter((day) => day.muscles.includes("Chest")).map((day) => day.key)).toEqual(["sun", "wed"]);
  });

  it("is empty when the split has no training days", () => {
    expect(splitSessionDays(split.map((day) => ({ ...day, muscles: [] })), "mon")).toEqual([]);
  });
});
