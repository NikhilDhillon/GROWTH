import { addCalendarDays } from "@/domain/calendar";
import type { CalendarDate } from "@/domain/types";
import type { BodyWeightLog, ExerciseScorePoint, UnitSystem } from "@/types";
import { bodyWeightFromStorage } from "@/utils/bodyMeasurements";
import { formatCompactDate } from "@/utils/date";
import { formatNumber } from "./food";
import { formatWater, fromMillilitres } from "./water";
import type { NutritionDaySummary, WaterUnit } from "./types";

export type TrendMetric = "calories" | "protein" | "water";

/** The first date a chart range covers; null days means all logged history. */
export function rangeStart(today: CalendarDate, days: number | null, earliest: CalendarDate | null) {
  if (days === null) return earliest ?? today;
  return addCalendarDays(today, -(days - 1));
}

/**
 * One chart point per logged day. Gaps stay gaps: a day with nothing logged has no point,
 * and a partial day keeps its point but is labeled partial in its details.
 */
export function trendPoints(summaries: NutritionDaySummary[], metric: TrendMetric, waterUnit: WaterUnit) {
  return summaries.flatMap((day) => {
    if (metric === "water") {
      if (!day.drinkCount) return [];
      return [{ key: `water:${day.date}`, date: day.date, label: formatCompactDate(day.date), value: fromMillilitres(day.waterMl, waterUnit), details: [formatWater(day.waterMl, waterUnit)] }];
    }
    const value = metric === "calories" ? day.kcal : day.proteinG;
    if (value === null) return [];
    const complete = metric === "calories" ? day.caloriesComplete : day.proteinComplete;
    return [{ key: `${metric}:${day.date}`, date: day.date, label: formatCompactDate(day.date), value,
      details: [`${formatNumber(value)} ${metric === "calories" ? "kcal" : "g"}`, complete ? "Complete" : "Partial day"] }];
  });
}

/** Context for one inspected date: the weigh-in and matched lifts logged that day, each in its own unit. */
export function dateContext(date: CalendarDate, weights: BodyWeightLog[], points: ExerciseScorePoint[], bodyUnit: UnitSystem) {
  const weight = weights.find((log) => log.logged_date === date);
  return {
    weight: weight ? `${bodyWeightFromStorage(weight.weight, bodyUnit).toFixed(1)} ${bodyUnit}` : null,
    lifts: points.filter((point) => point.date === date && point.comparability === "comparable").map((point) => point.exerciseName)
  };
}

export function averageOf(summaries: NutritionDaySummary[], metric: TrendMetric, completeOnly = true) {
  const values = summaries.flatMap((day) => {
    if (metric === "water") return day.drinkCount ? [day.waterMl] : [];
    const value = metric === "calories" ? day.kcal : day.proteinG;
    const complete = metric === "calories" ? day.caloriesComplete : day.proteinComplete;
    return value !== null && (!completeOnly || complete) ? [value] : [];
  });
  return { count: values.length, mean: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null };
}
