import { afterEach, expect, it } from "vitest";
import { exactWeightText, formatWeightInput, showExactWeights } from "@/utils/units";

afterEach(() => showExactWeights(false));

it("shows quarter plates in full and unit conversions to one decimal", () => {
  expect([282.5, 185, 61.25, 83.9146, 80.00000001].map(exactWeightText)).toEqual(["282.5", "185", "61.25", "83.9", "80"]);
});

it("rounds pounds only for Classic and the website", () => {
  expect(formatWeightInput(282.5, "lb")).toBe("283");
  showExactWeights();
  expect(formatWeightInput(282.5, "lb")).toBe("282.5");
});
