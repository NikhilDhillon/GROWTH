import { describe, expect, it } from "vitest";
import { monthGrid, shiftMonth } from "./monthGrid";

describe("monthGrid", () => {
  it("pads December 2026 to Monday-first weeks", () => {
    const grid = monthGrid("2026-12");
    expect(grid.length % 7).toBe(0);
    expect(grid.slice(0, 2)).toEqual([null, "2026-12-01"]); // Dec 1 2026 is a Tuesday
    expect(grid.filter(Boolean)).toHaveLength(31);
  });
  it("moves across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
});
