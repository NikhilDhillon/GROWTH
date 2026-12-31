/** A stepper's value held to its range, without floating-point tails. */
export function clampStep(value: number, min: number, max: number) {
  return Math.round(Math.min(max, Math.max(min, value)) * 100) / 100;
}

/** "102,5" or "102.5" as a number; null while the text is not a number yet. Reps are whole. */
export function parseTyped(text: string, whole: boolean) {
  const clean = text.trim().replace(",", ".");
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(clean)) return null;
  const value = Number(clean);
  if (!Number.isFinite(value)) return null;
  return whole ? Math.round(value) : value;
}
