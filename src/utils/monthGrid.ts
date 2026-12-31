import { addCalendarDays, calendarWeekday } from "@/domain/calendar";
import type { CalendarDate } from "@/domain/types";

const weekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** "2026-12" → the days of that month, padded to whole Monday-first weeks with nulls. */
export function monthGrid(month: string): Array<CalendarDate | null> {
  const first = `${month}-01` as CalendarDate;
  const lead = weekdays.indexOf(calendarWeekday(first));
  const days: Array<CalendarDate | null> = Array.from({ length: lead }, () => null);
  for (let date = first; date.slice(0, 7) === month; date = addCalendarDays(date, 1)) days.push(date);
  while (days.length % 7) days.push(null);
  return days;
}

export function shiftMonth(month: string, by: number) {
  const [year, index] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, index - 1 + by, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}
