import { describe, expect, it } from "vitest";
import { calculateSessionPerformance } from "./strengthService";
import { sessionVerdict, verdictMarginPoints, verdictMessage } from "./sessionVerdict";

function point(sessionId: number, date: string, sets: Array<[number, number]>) {
  const metrics = calculateSessionPerformance(sets.map(([weight, reps], index) => ({ weight, reps, set_number: index + 1 })))!;
  return { sessionId, date, baselineSessionId: 1, ...metrics, workingSets: sets.map(([weight, reps]) => ({ weight, reps })) };
}

const three = (weight: number, reps: [number, number, number]) => reps.map((rep) => [weight, rep] as [number, number]);

describe("session verdict", () => {
  it("calls the first session in a context a first scored session", () => {
    const verdict = sessionVerdict(point(1, "2026-11-01", three(100, [8, 8, 8])), []);
    expect(verdict.kind).toBe("first");
    expect(verdictMessage(verdict)).toBe("First scored session.");
  });

  it("does not call a tiny gain improved", () => {
    // One more rep on the last set only: well inside normal day-to-day noise.
    const prior = [point(1, "2026-11-01", three(100, [8, 8, 7]))];
    const verdict = sessionVerdict(point(2, "2026-11-04", three(100, [8, 8, 8])), prior);
    expect(verdict.kind).toBe("steady");
    expect(verdict.pointChange).toBeGreaterThan(0);
    expect(verdict.pointChange).toBeLessThan(verdictMarginPoints);
    expect(verdictMessage(verdict)).toBe("In line with your recent average.");
  });

  it("calls a clear gain over the recent average improved, with the points", () => {
    // Same top set (so not a new best), but clearly more work in the later sets.
    const prior = [point(1, "2026-11-01", three(100, [8, 6, 6])), point(2, "2026-11-04", three(100, [8, 6, 6]))];
    const verdict = sessionVerdict(point(3, "2026-11-08", three(100, [8, 8, 8])), prior);
    expect(verdict.kind).toBe("improved");
    expect(verdict.pointChange).toBeGreaterThanOrEqual(verdictMarginPoints);
    expect(verdictMessage(verdict)).toMatch(/^Improved by \d+\.\d points on your recent average\.$/);
  });

  it("does not let an extra set of weaker work count as improved", () => {
    const prior = [point(1, "2026-11-01", three(100, [8, 8, 8]))];
    const verdict = sessionVerdict(point(2, "2026-11-04", [[100, 8], [100, 7], [100, 7], [100, 7]]), prior);
    // Total volume went up (2800 vs 2400), but each set was weaker.
    expect(verdict.kind).not.toBe("improved");
  });

  it("compares with the average of the last 3 sessions, so a bounce back from one bad day is not progress", () => {
    const prior = [
      point(1, "2026-11-01", three(100, [8, 8, 8])),
      point(2, "2026-11-04", three(100, [8, 8, 8])),
      point(3, "2026-11-08", three(100, [8, 8, 8])),
      point(4, "2026-11-11", three(100, [8, 6, 6]))
    ];
    const verdict = sessionVerdict(point(5, "2026-11-15", three(100, [8, 8, 8])), prior);
    expect(verdict.comparedSessions).toBe(3);
    expect(verdict.kind).toBe("steady");
    // Against only the last session it would have looked like a big gain.
    expect(sessionVerdict(point(5, "2026-11-15", three(100, [8, 8, 8])), prior.slice(-1)).kind).toBe("improved");
  });

  it("uses the sessions it has when there are fewer than 3", () => {
    const prior = [point(1, "2026-11-01", three(100, [8, 8, 8])), point(2, "2026-11-04", three(100, [10, 10, 10]))];
    const verdict = sessionVerdict(point(3, "2026-11-08", three(100, [9, 9, 9])), prior);
    expect(verdict.comparedSessions).toBe(2);
    expect(verdict.kind).toBe("steady");
  });

  it("says gently when a session is clearly under the recent average", () => {
    const prior = [point(1, "2026-11-01", three(100, [8, 8, 8])), point(2, "2026-11-04", three(100, [8, 8, 8]))];
    const verdict = sessionVerdict(point(3, "2026-11-08", three(100, [7, 6, 6])), prior);
    expect(verdict.kind).toBe("under");
    expect(verdictMessage(verdict)).toBe("A bit under your recent average.");
  });

  it("keeps new best ahead of every other verdict, even on a weaker-volume day", () => {
    const prior = [point(1, "2026-11-01", three(100, [8, 8, 8]))];
    const verdict = sessionVerdict(point(2, "2026-11-04", [[110, 8], [100, 5]]), prior);
    expect(verdict.kind).toBe("new_best");
    expect(verdictMessage(verdict)).toBe("New best estimated 1RM.");
  });

  it("does not count a tie with the best as a new best", () => {
    const prior = [point(1, "2026-11-01", three(100, [8, 8, 8]))];
    expect(sessionVerdict(point(2, "2026-11-04", three(100, [8, 8, 8])), prior).newBest).toBe(false);
  });
});
