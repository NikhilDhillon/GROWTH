import { describe, expect, it } from "vitest";

import { compareAnswer, completeHeadline, formatLoad, liftAnswer, loadReps, progressAnswer, restReason, sessionRecordIndex, todaySentence, weightAnswer } from "./answers";

describe("Today", () => {
  it("names the lift, the target and last time's reps", () => {
    expect(todaySentence({ exerciseName: "Bench Press", target: { weight: 215, reps: 8 }, last: { weight: 215, reps: 7 } }))
      .toBe("Bench Press is ready for 215 × 8. You hit 7 reps last time.");
  });
  it("quotes last time's set when the weight changed", () => {
    expect(todaySentence({ exerciseName: "Bench Press", target: { weight: 215, reps: 8 }, last: { weight: 210, reps: 8 } }))
      .toBe("Bench Press is ready for 215 × 8. Last time was 210 × 8.");
  });
  it("asks for a cleaner repeat when nothing changed", () => {
    expect(todaySentence({ exerciseName: "Squat", target: { weight: 300, reps: 5 }, last: { weight: 300, reps: 5 } })).toBe("Squat is ready for 300 × 5. Same as last time, so make it cleaner.");
  });
  it("says one rep, not one reps", () => {
    expect(todaySentence({ exerciseName: "Deadlift", target: { weight: 405, reps: 2 }, last: { weight: 405, reps: 1 } })).toContain("You hit 1 rep last time.");
  });
  it("handles a target with no history, history with no target, and neither", () => {
    expect(todaySentence({ exerciseName: "Row", target: { weight: 135, reps: 10 }, last: null })).toBe("Row is ready for 135 × 10.");
    expect(todaySentence({ exerciseName: "Row", target: null, last: { weight: 135, reps: 10 } })).toBe("Row last went 135 × 10. Match it or beat it.");
    expect(todaySentence({ exerciseName: "Row", target: null, last: null })).toContain("First time on Row");
  });
  it("writes bodyweight sets as reps", () => {
    expect(todaySentence({ exerciseName: "Pull-up", target: { weight: 0, reps: 10 }, last: { weight: 0, reps: 9 }, bodyweight: true }))
      .toBe("Pull-up is ready for 10 reps. You hit 9 reps last time.");
  });
});

describe("Rest", () => {
  const base = { setNumber: 2, unit: "lb" };
  it("explains a lighter set from a drop against the set before", () => {
    expect(restReason({ ...base, logged: { weight: 215, reps: 6 }, previous: { weight: 215, reps: 8 }, targetReps: 8, next: { weight: 210, reps: 6 } }))
      .toBe("5 lb lighter because set 2 came in 2 reps under set 1.");
  });
  it("falls back to the target when the set before differs", () => {
    expect(restReason({ ...base, setNumber: 1, logged: { weight: 215, reps: 6 }, previous: null, targetReps: 8, next: { weight: 210, reps: 8 } }))
      .toBe("5 lb lighter because set 1 came in 2 reps under target.");
    expect(restReason({ ...base, logged: { weight: 215, reps: 8 }, previous: null, targetReps: null, next: { weight: 195, reps: 10 } }))
      .toBe("20 lb lighter than set 2, as planned.");
  });
  it("explains a heavier set", () => {
    expect(restReason({ ...base, logged: { weight: 215, reps: 10 }, previous: null, targetReps: 8, next: { weight: 220, reps: 8 } }))
      .toBe("5 lb heavier because set 2 beat its target by 2 reps.");
    expect(restReason({ ...base, logged: { weight: 215, reps: 8 }, previous: null, targetReps: 8, next: { weight: 220, reps: 8 } }))
      .toBe("5 lb heavier because set 2 hit every rep.");
  });
  it("explains a rep change at the same weight, and says Same as when nothing changes", () => {
    expect(restReason({ ...base, logged: { weight: 215, reps: 8 }, previous: null, targetReps: 8, next: { weight: 215, reps: 7 } })).toBe("Same weight, 7 reps: set 2 took 8 reps and the next usually drops one.");
    expect(restReason({ ...base, setNumber: 1, logged: { weight: 360, reps: 12 }, previous: null, targetReps: null, next: { weight: 360, reps: 10 }, lastTime: { weight: 360, reps: 10 } })).toBe("What you did on set 2 last time.");
    expect(restReason({ ...base, setNumber: 1, logged: { weight: 360, reps: 12 }, previous: null, targetReps: null, next: { weight: 360, reps: 10 } })).toBe("Same weight, 10 reps after 12 on set 1.");
    expect(restReason({ ...base, logged: { weight: 215, reps: 6 }, previous: null, targetReps: 8, next: { weight: 215, reps: 8 } })).toBe("Same weight, aiming for 8 reps after 6 reps on set 2.");
    expect(restReason({ ...base, logged: { weight: 215, reps: 8 }, previous: null, targetReps: 8, next: { weight: 215, reps: 8 } })).toBe("Same as set 2");
  });
  it("keeps half-kilo steps readable", () => {
    expect(restReason({ ...base, unit: "kg", logged: { weight: 100, reps: 5 }, previous: { weight: 100, reps: 6 }, targetReps: 6, next: { weight: 97.5, reps: 5 } }))
      .toBe("2.5 kg lighter because set 2 came in 1 rep under set 1.");
  });
});

describe("Complete", () => {
  it("leads with the new best and counts the rest that moved up", () => {
    expect(completeHeadline([
      { exerciseName: "Bench Press", kind: "new_best" }, { exerciseName: "Incline Press", kind: "improved" },
      { exerciseName: "Cable Fly", kind: "new_best" }, { exerciseName: "Pushdown", kind: "improved" }, { exerciseName: "Skull Crusher", kind: "steady" }
    ])).toBe("Your best bench press yet, and three more lifts moved up.");
  });
  it("leads with a lone new best", () => {
    expect(completeHeadline([{ exerciseName: "RDL", kind: "new_best" }, { exerciseName: "Curl", kind: "steady" }])).toBe("Your best RDL yet.");
    expect(completeHeadline([{ exerciseName: "Squat", kind: "new_best" }, { exerciseName: "Lunge", kind: "improved" }])).toBe("Your best squat yet, and one more lift moved up.");
  });
  it("counts improvements without a best", () => {
    expect(completeHeadline([{ exerciseName: "Row", kind: "improved" }, { exerciseName: "Curl", kind: "steady" }])).toBe("One lift moved up, and the rest held their line.");
    expect(completeHeadline([{ exerciseName: "Row", kind: "improved" }, { exerciseName: "Curl", kind: "improved" }])).toBe("Every lift moved up: all two beat your recent average.");
    expect(completeHeadline([{ exerciseName: "Row", kind: "improved" }])).toBe("Row moved up on your last three sessions.");
  });
  it("says steady when nothing moved, and names a lighter day", () => {
    expect(completeHeadline([{ exerciseName: "Cable Fly", kind: "steady" }])).toBe("Cable Fly held steady on your last three sessions.");
    expect(completeHeadline([{ exerciseName: "Row", kind: "steady" }, { exerciseName: "Curl", kind: "steady" }])).toBe("Steady session. Every lift held its line.");
    expect(completeHeadline([{ exerciseName: "Row", kind: "steady" }, { exerciseName: "Curl", kind: "under" }])).toBe("Steady session. One lift came in a little under.");
    expect(completeHeadline([{ exerciseName: "Row", kind: "under" }])).toBe("A lighter day: one lift came in under your recent average.");
  });
  it("marks a first session", () => {
    expect(completeHeadline([])).toBe("First session logged. Next time has targets.");
    expect(completeHeadline([{ exerciseName: "Row", kind: "first" }])).toBe("First session logged. Next time has targets.");
  });
});

describe("Progress", () => {
  const lifts = [{ name: "Bench", change: 18 }, { name: "Squat", change: 10 }, { name: "Row", change: 4 }, { name: "Press", change: 2 }, { name: "Deadlift", change: -5 }];
  it("answers yes, mostly or not this period", () => {
    expect(progressAnswer({ lifts, pointsChangePercent: 6.4, sessions: 12, period: "month" })).toBe("Yes. 4 of 5 main lifts are up, and points rose 6.4%.");
    expect(progressAnswer({ lifts: lifts.slice(2), pointsChangePercent: -1.2, sessions: 12, period: "month" })).toBe("Mostly. 2 of 3 main lifts are up, and points fell 1.2%.");
    expect(progressAnswer({ lifts: [{ name: "Bench", change: -1 }, { name: "Row", change: 0 }], pointsChangePercent: 0, sessions: 8, period: "week" })).toBe("Not this week. 0 of 2 main lifts are up, and points held steady.");
  });
  it("waits for three sessions", () => {
    expect(progressAnswer({ lifts, pointsChangePercent: 6.4, sessions: 1, period: "month" })).toBe("Too early to tell: log 2 more sessions this month.");
    expect(progressAnswer({ lifts: [], pointsChangePercent: null, sessions: 5, period: "year" })).toContain("Too early to tell");
  });
});

describe("numbers", () => {
  it("formats loads", () => {
    expect(formatLoad(215)).toBe("215");
    expect(formatLoad(102.5)).toBe("102.5");
    expect(loadReps({ weight: 0, reps: 12 }, true)).toBe("12 reps");
  });
});

describe("the record mark", () => {
  it("goes to the best set only, not to every set above the old best", () => {
    expect(sessionRecordIndex([350, 340, 330], 320)).toBe(0);
    expect(sessionRecordIndex([330, 350], 320)).toBe(1);
    expect(sessionRecordIndex([350, 350], 320)).toBe(0);
  });
  it("needs an old best to beat and skips warm-ups", () => {
    expect(sessionRecordIndex([350], null)).toBeNull();
    expect(sessionRecordIndex([null, 319], 320)).toBeNull();
  });
});

describe("Complete, told truthfully", () => {
  it("only calls it a first session for someone who has never trained", () => {
    expect(completeHeadline([])).toBe("First session logged. Next time has targets.");
    expect(completeHeadline([], true)).toBe("Workout saved.");
    expect(completeHeadline([{ exerciseName: "Leg Press", kind: "first" }], true)).toBe("Saved. Next time you can see how these compare.");
  });
  it("says so when some lifts moved up and others came in under", () => {
    expect(completeHeadline([{ exerciseName: "Row", kind: "improved" }, { exerciseName: "Curl", kind: "under" }, { exerciseName: "Press", kind: "steady" }], true))
      .toBe("One lift moved up, and one came in under.");
  });
});

describe("phone answers for one lift, bodyweight and the two together", () => {
  it("says which way a lift went, or why it can't", () => {
    expect(liftAnswer({ change: 44.2, unit: "lb", since: "Sep 22", sessions: 9 })).toBe("Yes. Up 44 lb since Sep 22.");
    expect(liftAnswer({ change: -5, unit: "lb", since: "Sep 22", sessions: 9 })).toBe("Not in this period. Down 5 lb since Sep 22.");
    expect(liftAnswer({ change: 0.3, unit: "kg", since: "Sep 22", sessions: 9 })).toBe("Holding steady since Sep 22.");
    expect(liftAnswer({ change: null, unit: "lb", since: null, sessions: 1 })).toContain("Too early to tell");
    expect(liftAnswer({ change: null, unit: "lb", since: null, sessions: 0 })).toBe("Nothing logged in this period.");
  });
  it("reports bodyweight without calling either direction good", () => {
    expect(weightAnswer({ change: 0.4, unit: "kg", since: "Nov 24", weighIns: 21 })).toBe("Up 0.4 kg since Nov 24.");
    expect(weightAnswer({ change: -1, unit: "kg", since: "Nov 24", weighIns: 21 })).toBe("Down 1.0 kg since Nov 24.");
    expect(weightAnswer({ change: 0, unit: "kg", since: "Nov 24", weighIns: 2 })).toBe("The same as Nov 24.");
    expect(weightAnswer({ change: null, unit: "kg", since: null, weighIns: 0 })).toBe("No weigh-ins in this period.");
  });
  it("compares strength with bodyweight only when both are known", () => {
    expect(compareAnswer({ strength: 2.7, bodyweight: 0.5, hasStrength: true, hasBodyweight: true })).toBe("Yes. Points rose 2.7% and bodyweight rose 0.5%.");
    expect(compareAnswer({ strength: -1, bodyweight: 0, hasStrength: true, hasBodyweight: true })).toBe("Not in this period. Points fell 1.0% and bodyweight held steady.");
    expect(compareAnswer({ strength: null, bodyweight: 1, hasStrength: true, hasBodyweight: true })).toBe("Nothing earlier to compare with yet.");
    expect(compareAnswer({ strength: null, bodyweight: null, hasStrength: false, hasBodyweight: true })).toContain("Not enough recent training");
  });
});
