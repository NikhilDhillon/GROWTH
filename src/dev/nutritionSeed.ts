import { cloudClient } from "@/database/database";
import { nutritionStorageKey } from "@/database/nutrition";
import { buildNutritionFixture } from "@/dev/nutritionFixtures";
import { useNutritionStore } from "@/store/useNutritionStore";
import { todayIso } from "@/utils/date";

/**
 * Fills the local demo profile's nutrition log once, with the realistic fixture. Only in the
 * local preview (no cloud project configured) and only when that profile has no nutrition
 * records yet, so it can never touch a real account or overwrite anything typed by hand.
 */
export function seedDemoNutrition(accountId: string | number | null | undefined) {
  if (accountId == null || cloudClient()) return false;
  const storage = globalThis.localStorage;
  const key = nutritionStorageKey(String(accountId));
  if (!storage || storage.getItem(key)) return false;
  storage.setItem(key, JSON.stringify(buildNutritionFixture("realistic", todayIso())));
  // Drop anything loaded before the seed, so screens read it fresh.
  useNutritionStore.getState().bindAccount(null);
  useNutritionStore.getState().bindAccount(accountId);
  return true;
}
