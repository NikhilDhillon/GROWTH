import { parseAmount } from "./food";
import type { Drink, WaterUnit } from "./types";

/** US customary fluid ounce in millilitres (exact by definition). */
export const mlPerUsFluidOunce = 29.5735295625;
export const waterLimits = { maxDrinkMl: 5000, maxTargetMl: 10000 } as const;

export const waterUnitLabels: Record<WaterUnit, string> = { ml: "mL", l: "L", floz: "fl oz" };

/**
 * Amounts are stored once, in millilitres, and only converted for display. Converting the
 * stored total each time (never a running converted sum) keeps a day free of drift.
 */
export function toMillilitres(value: number, unit: WaterUnit) {
  const ml = unit === "l" ? value * 1000 : unit === "floz" ? value * mlPerUsFluidOunce : value;
  return Math.round(ml * 100) / 100;
}

export function fromMillilitres(ml: number, unit: WaterUnit) {
  return unit === "l" ? ml / 1000 : unit === "floz" ? ml / mlPerUsFluidOunce : ml;
}

export function formatWater(ml: number, unit: WaterUnit, withUnit = true) {
  const value = fromMillilitres(ml, unit);
  const text = unit === "ml" ? Math.round(value).toLocaleString()
    : unit === "l" ? trimZeros(value.toFixed(2))
      : trimZeros(value.toFixed(1));
  return withUnit ? `${text} ${waterUnitLabels[unit]}` : text;
}

function trimZeros(text: string) {
  return text.includes(".") ? text.replace(/0+$/, "").replace(/\.$/, "") : text;
}

/** One-tap pours in the chosen unit, stored as millilitres. */
export function waterPresets(unit: WaterUnit): Array<{ ml: number; label: string }> {
  if (unit === "floz") return [8, 16].map((oz) => ({ ml: toMillilitres(oz, "floz"), label: `+${oz} fl oz` }));
  return [250, 500].map((ml) => ({ ml, label: unit === "l" ? `+${ml / 1000} L` : `+${ml} mL` }));
}

export function parseWaterAmount(raw: string, unit: WaterUnit): { ok: true; ml: number } | { ok: false; error: string } {
  const value = parseAmount(raw);
  if (value === null) return { ok: false, error: "Enter an amount." };
  if (!Number.isFinite(value)) return { ok: false, error: "Enter the amount as a number." };
  if (value <= 0) return { ok: false, error: "Enter an amount above zero." };
  const ml = toMillilitres(value, unit);
  if (ml > waterLimits.maxDrinkMl) return { ok: false, error: `That's more than ${formatWater(waterLimits.maxDrinkMl, unit)} in one drink. Check the number.` };
  return { ok: true, ml };
}

export function waterTotal(drinks: Array<Pick<Drink, "volumeMl">>) {
  return Math.round(drinks.reduce((sum, drink) => sum + drink.volumeMl, 0) * 100) / 100;
}

/** The newest drink, which Undo removes. */
export function lastDrink(drinks: Drink[]) {
  return [...drinks].sort((left, right) => right.loggedAt.localeCompare(left.loggedAt) || right.id.localeCompare(left.id))[0] ?? null;
}
