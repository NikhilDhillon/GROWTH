import type { SessionVerdictKind } from "@/services/strength/sessionVerdict";

/**
 * The Hybrid's plain-sentence answers (the Coach direction). Every sentence is built by fixed rules
 * from numbers the app already has: verdicts, Performance Points, e1RM, targets and rest. No AI and
 * no network. Each one names the lift, quotes a real number, and fits in two lines.
 */

export type LoadReps = { weight: number; reps: number };

const numberWords = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
function countWord(count: number) {
  return numberWords[count] ?? String(count);
}

/** "215", "102.5": loads keep at most one decimal and drop a trailing zero. */
export function formatLoad(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** "215 × 8", or "8 reps" for a bodyweight set with no load. */
export function loadReps(set: LoadReps, bodyweight = false) {
  return bodyweight && set.weight === 0 ? `${set.reps} reps` : `${formatLoad(set.weight)} × ${set.reps}`;
}

/** "Bench Press" → "bench press", but keeps all-caps abbreviations ("RDL") as written. */
function lower(name: string) {
  return name.split(" ").map((word) => word.length > 1 && word === word.toUpperCase() ? word : word.toLowerCase()).join(" ");
}

/**
 * Today: "Bench Press is ready for 215 × 8. You hit 7 reps last time."
 * The target is the guided prescription's first working set; "last time" is that set in the previous session.
 */
export function todaySentence(input: { exerciseName: string; target: LoadReps | null; last: LoadReps | null; bodyweight?: boolean }) {
  const { exerciseName: name, target, last, bodyweight = false } = input;
  if (!target && !last) return `First time on ${name}: pick a starting weight and the app sets targets from there.`;
  if (!target) return `${name} last went ${loadReps(last!, bodyweight)}. Match it or beat it.`;
  const ready = `${name} is ready for ${loadReps(target, bodyweight)}.`;
  if (!last) return ready;
  if (last.weight === target.weight) {
    if (last.reps === target.reps) return `${ready} Same as last time, so make it cleaner.`;
    return `${ready} You hit ${last.reps} ${last.reps === 1 ? "rep" : "reps"} last time.`;
  }
  return `${ready} Last time was ${loadReps(last, bodyweight)}.`;
}

/**
 * Rest: why the next set's numbers are what they are, from the target recalculation after the set
 * just logged. "5 lb lighter because set 2 came in 2 reps under set 1." With no change, "Same as set 2".
 */
export function restReason(input: {
  /** 1-based working set number just logged. */
  setNumber: number;
  logged: LoadReps;
  /** The working set before it, if any. */
  previous: LoadReps | null;
  /** The reps the logged set aimed for. */
  targetReps: number | null;
  next: LoadReps;
  /** What the next set was last time, if known. */
  lastTime?: LoadReps | null;
  unit: string;
}) {
  const { lastTime, setNumber, logged, previous, targetReps, next, unit } = input;
  const change = Math.round((next.weight - logged.weight) * 10) / 10;
  const shortOfTarget = targetReps !== null ? targetReps - logged.reps : 0;
  const shortOfPrevious = previous ? previous.reps - logged.reps : 0;
  const reps = (count: number) => `${count} ${count === 1 ? "rep" : "reps"}`;
  if (change < 0) {
    if (previous && shortOfPrevious > 0 && previous.weight === logged.weight) return `${formatLoad(-change)} ${unit} lighter because set ${setNumber} came in ${reps(shortOfPrevious)} under set ${setNumber - 1}.`;
    if (shortOfTarget > 0) return `${formatLoad(-change)} ${unit} lighter because set ${setNumber} came in ${reps(shortOfTarget)} under target.`;
    return `${formatLoad(-change)} ${unit} lighter than set ${setNumber}, as planned.`;
  }
  if (change > 0) {
    if (targetReps !== null && logged.reps > targetReps) return `${formatLoad(change)} ${unit} heavier because set ${setNumber} beat its target by ${reps(logged.reps - targetReps)}.`;
    return `${formatLoad(change)} ${unit} heavier because set ${setNumber} hit every rep.`;
  }
  if (next.reps < logged.reps && lastTime && lastTime.weight === next.weight && lastTime.reps === next.reps) return `What you did on set ${setNumber + 1} last time.`;
  if (next.reps < logged.reps - 1) return `Same weight, ${reps(next.reps)} after ${logged.reps} on set ${setNumber}.`;
  if (next.reps < logged.reps) return `Same weight, ${reps(next.reps)}: set ${setNumber} took ${reps(logged.reps)} and the next usually drops one.`;
  if (next.reps > logged.reps) return `Same weight, aiming for ${reps(next.reps)} after ${reps(logged.reps)} on set ${setNumber}.`;
  return `Same as set ${setNumber}`;
}

export type CompleteVerdict = { exerciseName: string; kind: SessionVerdictKind };

/**
 * Complete: the headline after Finish. Leads with the top new best, then counts the lifts that moved up.
 * "Your best bench press yet, and three more lifts moved up."
 */
export function completeHeadline(verdicts: readonly CompleteVerdict[], trainedBefore = false) {
  if (!verdicts.length || verdicts.every((verdict) => verdict.kind === "first")) {
    // Nothing to compare: a first workout ever, or a lifter's short or new-exercise session.
    if (!trainedBefore) return "First session logged. Next time has targets.";
    return verdicts.length ? "Saved. Next time you can see how these compare." : "Workout saved.";
  }
  const best = verdicts.find((verdict) => verdict.kind === "new_best");
  const moved = verdicts.filter((verdict) => verdict !== best && (verdict.kind === "new_best" || verdict.kind === "improved")).length;
  if (best) {
    const lead = `Your best ${lower(best.exerciseName)} yet`;
    return moved ? `${lead}, and ${countWord(moved)} more ${moved === 1 ? "lift" : "lifts"} moved up.` : `${lead}.`;
  }
  if (moved) {
    if (verdicts.length === 1) return `${verdicts[0].exerciseName} moved up on your last three sessions.`;
    const down = verdicts.filter((verdict) => verdict.kind === "under").length;
    if (moved === verdicts.length) return `Every lift moved up: all ${countWord(moved)} beat your recent average.`;
    if (down) return `${capitalise(countWord(moved))} ${moved === 1 ? "lift" : "lifts"} moved up, and ${countWord(down)} came in under.`;
    return `${capitalise(countWord(moved))} ${moved === 1 ? "lift" : "lifts"} moved up, and the rest held their line.`;
  }
  const under = verdicts.filter((verdict) => verdict.kind === "under").length;
  if (under === verdicts.length) return `A lighter day: ${countWord(under)} ${under === 1 ? "lift" : "lifts"} came in under your recent average.`;
  if (under) return `Steady session. ${capitalise(countWord(under))} ${under === 1 ? "lift" : "lifts"} came in a little under.`;
  return verdicts.length === 1 ? `${verdicts[0].exerciseName} held steady on your last three sessions.` : "Steady session. Every lift held its line.";
}

function capitalise(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export type ProgressLift = { name: string; change: number };

/**
 * Progress: "Am I getting stronger?" over the chosen period against the one before.
 * "Yes. 4 of 5 main lifts are up, and points rose 6.4%."
 */
export function progressAnswer(input: { lifts: readonly ProgressLift[]; pointsChangePercent: number | null; sessions: number; period: "week" | "month" | "year" }) {
  const { lifts, pointsChangePercent, sessions, period } = input;
  const needed = 3;
  if (sessions < needed || !lifts.length) return `Too early to tell: log ${Math.max(1, needed - sessions)} more ${needed - sessions === 1 ? "session" : "sessions"} this ${period}.`;
  const up = lifts.filter((lift) => lift.change > 0).length;
  const points = pointsChangePercent === null ? ""
    : Math.abs(pointsChangePercent) < 0.05 ? ", and points held steady"
    : `, and points ${pointsChangePercent > 0 ? "rose" : "fell"} ${Math.abs(pointsChangePercent).toFixed(1)}%`;
  const count = `${up} of ${lifts.length} main ${lifts.length === 1 ? "lift" : "lifts"} ${up === 1 ? "is" : "are"} up${points}.`;
  const ratio = up / lifts.length;
  if (ratio >= 0.75 && (pointsChangePercent ?? 0) >= 0) return `Yes. ${count}`;
  if (ratio >= 0.5) return `Mostly. ${count}`;
  return `Not this ${period}. ${count}`;
}

/** One lift over a period: its latest estimated max against the one the period is measured from. `change` is in the shown unit. */
export function liftAnswer(input: { change: number | null; unit: string; since: string | null; sessions: number }) {
  const { change, unit, since, sessions } = input;
  if (!sessions) return "Nothing logged in this period.";
  if (change === null || !since) return "Too early to tell. One more session gives you a comparison.";
  const rounded = Math.round(Math.abs(change));
  if (!rounded) return `Holding steady since ${since}.`;
  return change > 0 ? `Yes. Up ${rounded} ${unit} since ${since}.` : `Not in this period. Down ${rounded} ${unit} since ${since}.`;
}

/** Bodyweight over a period, without judging the direction: gaining and losing are both goals. */
export function weightAnswer(input: { change: number | null; unit: string; since: string | null; weighIns: number }) {
  const { change, unit, since, weighIns } = input;
  if (!weighIns) return "No weigh-ins in this period.";
  if (change === null || !since) return "One weigh-in so far. Another shows which way it's going.";
  if (Math.abs(change) < 0.05) return `The same as ${since}.`;
  return `${change > 0 ? "Up" : "Down"} ${Math.abs(change).toFixed(1)} ${unit} since ${since}.`;
}

/** Strength next to bodyweight, both as a change on the period before. */
export function compareAnswer(input: { strength: number | null; bodyweight: number | null; hasStrength: boolean; hasBodyweight: boolean }) {
  const { strength, bodyweight, hasStrength, hasBodyweight } = input;
  if (!hasStrength && !hasBodyweight) return "Log some training and a weigh-in to compare them.";
  if (!hasStrength) return "Not enough recent training to compare yet.";
  if (!hasBodyweight) return "Not enough weigh-ins to compare yet.";
  if (strength === null || bodyweight === null) return "Nothing earlier to compare with yet.";
  const say = (value: number, up: string, down: string, level: string) => Math.abs(value) < 0.05 ? level : `${value > 0 ? up : down} ${Math.abs(value).toFixed(1)}%`;
  const verdict = Math.abs(strength - bodyweight) < 0.05 ? "Level." : strength > bodyweight ? "Yes." : "Not in this period.";
  return `${verdict} Points ${say(strength, "rose", "fell", "held steady")} and bodyweight ${say(bodyweight, "rose", "fell", "held steady")}.`;
}

/** Which of today's sets is the record: the best one, if it beats the old best. Null where a set doesn't count, or with no history to beat. */
export function sessionRecordIndex(estimates: Array<number | null>, best: number | null): number | null {
  if (best === null) return null;
  let winner: number | null = null;
  estimates.forEach((value, index) => {
    if (value !== null && value > best + 1e-9 && (winner === null || value > estimates[winner]! + 1e-9)) winner = index;
  });
  return winner;
}
