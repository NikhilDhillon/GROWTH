import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { ChevronRight, Plus } from "lucide-react-native";

import { Body, Label } from "@/components/Text";
import { foodTotals, formatNumber } from "@/services/nutrition/food";
import { goalOn } from "@/services/nutrition/goals";
import { adherence, dueSlots } from "@/services/nutrition/supplements";
import { defaultNutritionPreferences } from "@/services/nutrition/types";
import { formatWater, waterTotal } from "@/services/nutrition/water";
import { useNutritionStore } from "@/store/useNutritionStore";
import { iron, hybridType, isIron } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { fastTouchStyle, pressableFeedback, touchHitSlop } from "@/utils/touch";
import { useToday } from "@/utils/useToday";

/**
 * Today's nutrition in one compact row on Today (Hybrid) or Home (Classic). The row opens the day;
 * the plus opens Add food directly. It loads only today's records, and a failure leaves the
 * rest of the screen alone.
 */
export function NutritionRow({ inList = false }: { inList?: boolean }) {
  const { palette, styles } = useStyles();
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void }>();
  const focused = useIsFocused();
  const today = useToday();
  const accountId = useNutritionStore((state) => state.accountId);
  const setup = useNutritionStore((state) => state.setup);
  const day = useNutritionStore((state) => state.days[today]);
  const loadSetup = useNutritionStore((state) => state.loadSetup);
  const loadDay = useNutritionStore((state) => state.loadDay);

  useEffect(() => {
    if (!focused || !accountId) return;
    void loadSetup().catch(() => undefined);
    void loadDay(today).catch(() => undefined);
  }, [accountId, focused, loadDay, loadSetup, today]);

  const summary = rowSummary();
  function rowSummary() {
    const goal = setup ? goalOn(setup.goals, today) : null;
    const entries = day?.entries ?? [];
    const totals = foodTotals(entries);
    const drinks = day?.drinks ?? [];
    const unit = setup?.preferences.waterUnit ?? defaultNutritionPreferences.waterUnit;
    const slots = setup ? dueSlots(setup.routines, day?.supplementEvents ?? [], today) : [];
    const counts = adherence(slots, today, today);
    const parts: string[] = [];
    const tracksFood = entries.length > 0 || Boolean(goal?.calorieTarget || goal?.proteinTargetG);
    if (tracksFood) {
      parts.push(totals.kcal === null ? "— kcal" : `${formatNumber(totals.kcal)}${goal?.calorieTarget ? ` / ${formatNumber(goal.calorieTarget)}` : ""} kcal`);
      parts.push(totals.proteinG === null ? "— g" : `${formatNumber(totals.proteinG)} g`);
    } else {
      if (drinks.length || goal?.waterTargetMl) parts.push(`${formatWater(waterTotal(drinks), unit)} water`);
      if (counts.scheduled) parts.push(`${counts.taken}/${counts.scheduled} supplements`);
    }
    return parts.length ? { text: parts.join(" · "), empty: false } : { text: "Log food, water or supplements", empty: true };
  }

  return (
    <View style={[styles.row, inList && styles.inList]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Nutrition today, ${summary.text}`} accessibilityHint="Opens today's nutrition" onPress={() => navigation.navigate("Nutrition")} style={pressableFeedback(styles.main)}>
        <View style={styles.copy}>
          {isIron ? <Body style={styles.title}>Nutrition</Body> : <Label>Nutrition</Label>}
          <Body numberOfLines={1} style={summary.empty ? styles.empty : styles.value}>{summary.text}</Body>
        </View>
        <ChevronRight size={20} color={isIron ? palette.tertiary : palette.muted} strokeWidth={2.2} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Add food" hitSlop={touchHitSlop} onPress={() => navigation.navigate("Nutrition", { add: "food" })} style={pressableFeedback(styles.add)}>
        <Plus size={20} color={palette.accent} strokeWidth={2.4} />
      </Pressable>
    </View>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  row: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm,
    ...(isIron
      // A grouped-list row: the card around it belongs to the screen.
      ? { minHeight: 56, paddingLeft: spacing.lg, paddingRight: spacing.sm, backgroundColor: palette.surface }
      : { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, borderRadius: 18, paddingLeft: spacing.lg, paddingRight: spacing.sm })
  },
  inList: { borderTopWidth: 0 },
  main: { flex: 1, minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm, ...fastTouchStyle },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: palette.ink, ...hybridType.body },
  value: { color: palette.ink, fontWeight: "700", fontVariant: ["tabular-nums"], ...iron({ ...hybridType.footnote, color: palette.muted, fontVariant: ["tabular-nums" as const] }) },
  empty: { color: palette.muted, ...iron({ ...hybridType.footnote }) },
  add: {
    width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: isIron ? 22 : 12,
    borderWidth: isIron ? 0 : 1, borderColor: palette.border, ...iron({ backgroundColor: palette.accentSoft }), ...fastTouchStyle
  }
}));
