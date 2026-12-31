import { addCalendarDays } from "@/domain/calendar";
import type { BodyMeasurementLog } from "@/types";
import { formatCompactDate } from "@/utils/date";
import { bodyWeightFromStorageUnit } from "@/utils/units";
import { tapeFieldCount, type BodyCheckInDraft } from "./bodyCheckInForm";

/** A typed "81.9" or "81,9"; null while it isn't a number. */
export function typedWeight(text: string) {
  const clean = text.trim().replace(",", ".");
  const value = Number(clean);
  return clean && Number.isFinite(value) ? value : null;
}

/** One tap of − or + on the weigh-in: a tenth, as fine as the box shows and most scales read. */
export const weighInStep = 0.1;

/** The weight after one step, to one decimal and never below zero. */
export function steppedWeight(from: number, direction: 1 | -1) {
  return Math.max(0, Math.round((from + direction * weighInStep) * 10) / 10);
}

/** How the weight compares with the last weigh-in, and the week's average. Differences use the weights as shown. */
export function weighInNote(draft: Pick<BodyCheckInDraft, "loggedDate" | "weight" | "expected" | "inputUnits">, logs: readonly BodyMeasurementLog[]) {
  const unit = draft.inputUnits.weight;
  const shown = (log: BodyMeasurementLog) => Math.round(bodyWeightFromStorageUnit(log.weight!, unit) * 10) / 10;
  const weighed = logs.filter((log) => log.weight !== null && log.id !== draft.expected?.id && log.logged_date <= draft.loggedDate).sort((left, right) => right.logged_date.localeCompare(left.logged_date));
  const before = weighed.find((log) => log.logged_date < draft.loggedDate);
  const typed = typedWeight(draft.weight);
  const change = before && typed !== null ? Math.round((typed - shown(before)) * 10) / 10 : null;
  const week = weighed.filter((log) => log.logged_date > addCalendarDays(draft.loggedDate, -7));
  return {
    previous: before ? shown(before) : null,
    text: [
      !before ? null : change === null ? `Last ${shown(before).toFixed(1)} ${unit} · ${formatCompactDate(before.logged_date)}`
        : change === 0 ? `Same as ${formatCompactDate(before.logged_date)}` : `${change > 0 ? "+" : "−"}${Math.abs(change).toFixed(1)} ${unit} from ${formatCompactDate(before.logged_date)}`,
      week.length > 1 ? `last 7 days average ${(week.reduce((sum, log) => sum + shown(log), 0) / week.length).toFixed(1)}` : null
    ].filter(Boolean).join(" · ")
  };
}

/** A restored form that only shows another day, with nothing typed: opening Check-in again should mean today. */
export function isLeftoverDay(draft: BodyCheckInDraft, original: BodyCheckInDraft | null, today: string) {
  return !draft.pending && draft.loggedDate !== today && !hasUnsavedInput(draft, original);
}

/** True once something differs from the saved check-in, so opening another one only asks when there is something to lose. */
export function hasUnsavedInput(draft: BodyCheckInDraft, original: BodyCheckInDraft | null) {
  const facts = (value: BodyCheckInDraft) => JSON.stringify([value.loggedDate, value.weight.trim(), value.notes.trim(), value.fields]);
  if (original) return facts(draft) !== facts(original);
  return Boolean(draft.weight.trim() || draft.notes.trim() || tapeFieldCount(draft.fields));
}
