import { calendarWeekday } from "@/domain/calendar";
import type { CalendarDate, CalendarWeekday } from "@/domain/types";
import type { SupplementEvent, SupplementRoutine, SupplementRoutineVersion } from "./types";

export const allWeekdays: CalendarWeekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
/** Name-only starting points. Nothing is enabled, dosed or recommended by default. */
export const supplementSuggestions = ["Vitamin D", "Fish oil", "Ashwagandha", "Creatine"] as const;
export const supplementUnits = ["mg", "µg", "g", "IU", "mL", "capsules", "tablets", "scoops"] as const;
export const slotSuggestions = ["Morning", "Midday", "Evening", "Bedtime"] as const;

/** The routine as it stood on a date: the newest version effective on or before it. */
export function routineVersionOn(routine: SupplementRoutine, date: CalendarDate): SupplementRoutineVersion | null {
  let best: SupplementRoutineVersion | null = null;
  for (const version of routine.versions) {
    if (version.effectiveDate > date) continue;
    if (!best || version.effectiveDate > best.effectiveDate || (version.effectiveDate === best.effectiveDate && version.createdAt > best.createdAt)) best = version;
  }
  return best;
}

/** The newest version regardless of date, for editing. */
export function currentRoutineVersion(routine: SupplementRoutine) {
  return [...routine.versions].sort((left, right) => right.effectiveDate.localeCompare(left.effectiveDate) || right.createdAt.localeCompare(left.createdAt))[0] ?? null;
}

export type DueSlot = {
  routineId: string;
  slot: string;
  name: string;
  amount: string | null;
  unit: string | null;
  event: SupplementEvent | null;
  /** True when shown only because a dose was already recorded under an older schedule. */
  retained: boolean;
};

/**
 * Every scheduled slot on a date. A slot that was recorded under the schedule in force
 * then stays counted even if the routine has since changed or been archived, so editing
 * a routine never rewrites a past day's adherence.
 */
export function dueSlots(routines: SupplementRoutine[], events: SupplementEvent[], date: CalendarDate): DueSlot[] {
  const weekday = calendarWeekday(date);
  const scheduled = events.filter((event) => event.date === date && event.routineId !== null);
  const result: DueSlot[] = [];
  for (const routine of routines) {
    const version = routineVersionOn(routine, date);
    if (!version || version.archived || !version.weekdays.includes(weekday)) continue;
    for (const slot of version.slots.length ? version.slots : [""]) {
      result.push({ routineId: routine.id, slot, name: version.name, amount: version.amount, unit: version.unit,
        event: scheduled.find((event) => event.routineId === routine.id && event.slot === slot) ?? null, retained: false });
    }
  }
  for (const event of scheduled) {
    if (result.some((item) => item.routineId === event.routineId && item.slot === event.slot)) continue;
    result.push({ routineId: event.routineId!, slot: event.slot ?? "", name: event.name, amount: event.amount, unit: event.unit, event, retained: true });
  }
  return result;
}

export type Adherence = { scheduled: number; taken: number; skipped: number; unknown: number; pending: number };

/**
 * Taken slots over scheduled slots. A skip stays visible as its own count. An unmarked slot
 * on a past day is unknown; on today or later it is still pending. One-offs never count.
 */
export function adherence(slots: DueSlot[], date: CalendarDate, today: CalendarDate): Adherence {
  const result: Adherence = { scheduled: slots.length, taken: 0, skipped: 0, unknown: 0, pending: 0 };
  for (const slot of slots) {
    if (slot.event?.status === "taken") result.taken += 1;
    else if (slot.event?.status === "skipped") result.skipped += 1;
    else if (date < today) result.unknown += 1;
    else result.pending += 1;
  }
  return result;
}

export function adherenceForRange(routines: SupplementRoutine[], events: SupplementEvent[], dates: CalendarDate[], today: CalendarDate) {
  const total: Adherence & { daysWithSchedule: number; daysWithoutSchedule: number } = { scheduled: 0, taken: 0, skipped: 0, unknown: 0, pending: 0, daysWithSchedule: 0, daysWithoutSchedule: 0 };
  for (const date of dates) {
    const day = adherence(dueSlots(routines, events, date), date, today);
    if (day.scheduled) total.daysWithSchedule += 1; else total.daysWithoutSchedule += 1;
    total.scheduled += day.scheduled; total.taken += day.taken; total.skipped += day.skipped; total.unknown += day.unknown; total.pending += day.pending;
  }
  return total;
}

export type RoutineDraft = { name: string; amount: string; unit: string; weekdays: CalendarWeekday[]; slots: string[]; note: string };

export function validateRoutineDraft(draft: RoutineDraft): { ok: true; value: Omit<SupplementRoutineVersion, "routineId" | "effectiveDate" | "archived" | "createdAt"> } | { ok: false; error: string } {
  const name = draft.name.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "Name the supplement." };
  if (name.length > 60) return { ok: false, error: "Keep the name under 60 characters." };
  if (!draft.weekdays.length) return { ok: false, error: "Choose at least one day." };
  const slots = [...new Set(draft.slots.map((slot) => slot.trim()).filter(Boolean))];
  if (slots.length > 6) return { ok: false, error: "Use at most six times a day." };
  const amount = draft.amount.trim() || null;
  if (amount && !/^\d+([.,]\d+)?$/.test(amount)) return { ok: false, error: "Enter the amount as a number, or leave it blank." };
  return { ok: true, value: { name, amount, unit: amount ? draft.unit.trim() || null : draft.unit.trim() || null,
    weekdays: allWeekdays.filter((day) => draft.weekdays.includes(day)), slots, note: draft.note.trim() || null } };
}

/** "500 mg", "2 capsules": as entered, no conversion between units. */
export function formatDose(amount: string | null, unit: string | null) {
  return [amount, unit].filter(Boolean).join(" ");
}

export function weekdaySummary(weekdays: CalendarWeekday[]) {
  if (weekdays.length === 7) return "Every day";
  if (weekdays.length === 5 && !weekdays.includes("sat") && !weekdays.includes("sun")) return "Weekdays";
  return allWeekdays.filter((day) => weekdays.includes(day)).map((day) => day[0].toUpperCase() + day.slice(1)).join(", ");
}
