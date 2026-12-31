import { UnitSystem } from "@/types";

const poundsPerKilogram = 2.2046226218;
export const bodyWeightDisplayUnit: UnitSystem = "kg";

export function weightToStorageUnit(weight: number, unitSystem: UnitSystem) {
  return unitSystem === "kg" ? weight * poundsPerKilogram : weight;
}

export function weightFromStorageUnit(weight: number, unitSystem: UnitSystem) {
  return unitSystem === "kg" ? weight / poundsPerKilogram : weight;
}

export function formatWeight(weight: number, unitSystem: UnitSystem) {
  const converted = weightFromStorageUnit(weight, unitSystem);
  const value = unitSystem === "kg" ? converted.toFixed(1) : String(Math.round(converted));
  return `${value} ${unitSystem}`;
}

let exactWeights = false;
/** The Hybrid look shows a set's weight as it was lifted. Classic and the website round pounds. */
export function showExactWeights(exact = true) {
  exactWeights = exact;
}

/** "282.5", "185", "83.9": quarter plates in full, anything finer (a unit conversion) to one decimal. */
export function exactWeightText(value: number) {
  const quarter = Math.round(value * 4) / 4;
  return String(Math.abs(value - quarter) < 0.004 ? quarter : Math.round(value * 10) / 10);
}

export function formatWeightInput(weight: number, unitSystem: UnitSystem) {
  const converted = weightFromStorageUnit(weight, unitSystem);
  if (exactWeights) return exactWeightText(converted);
  return unitSystem === "kg" ? converted.toFixed(1) : String(Math.round(converted));
}

export function bodyWeightToStorageUnit(weight: number, unitSystem: UnitSystem = bodyWeightDisplayUnit) {
  return weightToStorageUnit(weight, unitSystem);
}

export function bodyWeightFromStorageUnit(weight: number, unitSystem: UnitSystem = bodyWeightDisplayUnit) {
  return weightFromStorageUnit(weight, unitSystem);
}

export function formatBodyWeight(weight: number, unitSystem: UnitSystem = bodyWeightDisplayUnit) {
  return formatWeight(weight, unitSystem);
}

export function formatBodyWeightInput(weight: number, unitSystem: UnitSystem = bodyWeightDisplayUnit) {
  return formatWeightInput(weight, unitSystem);
}
