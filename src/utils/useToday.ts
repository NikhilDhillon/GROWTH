import { useEffect, useState } from "react";
import { AppState } from "react-native";

import type { CalendarDate } from "@/domain/types";
import { todayIso } from "@/utils/date";

/**
 * Today's Vancouver calendar date, kept current across midnight (including DST nights) and
 * when the app returns to the foreground. Checks once a minute rather than computing the
 * next midnight, so a clock or time-zone change is picked up too.
 */
export function useToday(): CalendarDate {
  const [today, setToday] = useState(() => todayIso() as CalendarDate);
  useEffect(() => {
    const refresh = () => setToday((current) => {
      const next = todayIso() as CalendarDate;
      return next === current ? current : next;
    });
    const interval = setInterval(refresh, 60_000);
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") refresh(); });
    return () => { clearInterval(interval); subscription.remove(); };
  }, []);
  return today;
}
