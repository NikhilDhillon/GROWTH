const weekdays = /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*$/i;

/**
 * A finished workout's name. One started empty had no plan, so what was trained names it, not the
 * muscles that happened to be scheduled.
 */
export function finishedWorkoutTitle(label: string | null | undefined, planned: readonly string[] | null | undefined, trained: readonly string[]) {
  if (label?.trim() === "Empty workout") return trained.length ? trained.slice(0, 3).join(" / ") : "Workout";
  return workoutTitle(label, planned?.length ? planned : trained);
}

/**
 * What the phones call a workout. A split day is saved under its weekday ("Tue"), which says
 * nothing in a list of dates, so its muscles stand in: "Legs / Shoulders".
 */
export function workoutTitle(label: string | null | undefined, muscles: readonly string[] | null | undefined, fallback = "Workout") {
  const name = label?.trim() ?? "";
  if (name && !weekdays.test(name)) return name;
  return muscles?.length ? muscles.join(" / ") : name || fallback;
}
