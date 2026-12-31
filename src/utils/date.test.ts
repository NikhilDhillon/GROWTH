import { expect, it } from "vitest";
import { formatDay } from "@/utils/date";

it("prints the calendar day it was given, in summer and winter", () => {
  const options = { month: "short", day: "numeric", year: "numeric" } as const;
  for (const day of ["2026-09-02", "2026-12-31", "2026-03-08", "2026-11-01", "2027-01-01"]) {
    expect(new Date(`${formatDay(day, options)} 12:00 UTC`).toISOString().slice(0, 10)).toBe(day);
  }
});
