import { useEffect, useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { ChevronRight } from "lucide-react-native";

import { GroupedList, ListRow, SectionFooter } from "@/components/GroupedList";
import { Panel } from "@/components/Panel";
import { Body, SectionTitle } from "@/components/Text";
import { formatNumber } from "@/services/nutrition/food";
import { goalModeLabels, goalOn } from "@/services/nutrition/goals";
import { currentRoutineVersion } from "@/services/nutrition/supplements";
import { waterUnitLabels } from "@/services/nutrition/water";
import { useNutritionStore } from "@/store/useNutritionStore";
import { isIron } from "@/utils/ironTheme";
import { pressableFeedback } from "@/utils/touch";
import { useToday } from "@/utils/useToday";
import { RoutinesSheet } from "./DaySheets";
import { GoalSheet } from "./GoalSheet";
import { useNutritionStyles } from "./nutritionUi";

/** Settings → Nutrition: the same goal and routine editors the daily screen uses. */
export function NutritionSettingsPanel() {
  const { palette, styles } = useNutritionStyles();
  const today = useToday();
  const accountId = useNutritionStore((state) => state.accountId);
  const setup = useNutritionStore((state) => state.setup);
  const setupError = useNutritionStore((state) => state.setupError);
  const loadSetup = useNutritionStore((state) => state.loadSetup);
  const [sheet, setSheet] = useState<"goals" | "routines" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => { if (accountId) void loadSetup().catch(() => undefined); }, [accountId, loadSetup]);

  const goal = setup ? goalOn(setup.goals, today) : null;
  const goalText = goal ? [goalModeLabels[goal.mode], goal.calorieTarget ? `${formatNumber(goal.calorieTarget)} kcal` : null, goal.proteinTargetG ? `${formatNumber(goal.proteinTargetG)} g${isIron ? " protein" : ""}` : null].filter(Boolean).join(" · ") : "No goals";
  const active = setup?.routines.filter((routine) => !currentRoutineVersion(routine)?.archived).length ?? 0;
  const saved = (message: string) => { setSheet(null); setNotice(message); };
  const sheets = (
    <Modal visible={Boolean(sheet)} transparent animationType="none" statusBarTranslucent onRequestClose={() => setSheet(null)}>
      {sheet === "goals" && setup ? <GoalSheet setup={setup} today={today} onClose={() => setSheet(null)} onSaved={saved} />
        : sheet === "routines" && setup ? <RoutinesSheet routines={setup.routines} today={today} onClose={() => setSheet(null)} onSaved={saved} /> : null}
    </Modal>
  );
  if (isIron) {
    return <>
      {setupError ? <Body accessibilityRole="alert" style={styles.error}>{setupError}</Body> : null}
      {notice ? <Body accessibilityRole="alert" style={styles.notice}>{notice}</Body> : null}
      <GroupedList>
        <ListRow title="Daily goals" subtitle={`${goalText}. Weekly suggestions ${setup?.preferences.guidanceEnabled ? "on" : "off"}. Water in ${waterUnitLabels[setup?.preferences.waterUnit ?? "ml"]}.`} disabled={!setup} onPress={() => setSheet("goals")} />
        <ListRow title="Supplements" value={active ? `${active} active` : "None"} disabled={!setup} onPress={() => setSheet("routines")} />
      </GroupedList>
      <SectionFooter>Goals are optional. Food, water and supplements are private to you.</SectionFooter>
      {sheets}
    </>;
  }
  return (
    <Panel>
      <SectionTitle>Nutrition</SectionTitle>
      <Body style={styles.note}>Optional goals, weekly suggestions, water units and supplement routines. Private to your account.</Body>
      {setupError ? <Body style={styles.error}>{setupError}</Body> : null}
      {notice ? <Body accessibilityRole="alert" style={styles.notice}>{notice}</Body> : null}
      <View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Nutrition goals and suggestions: ${goalText}`} disabled={!setup} onPress={() => setSheet("goals")} style={pressableFeedback(styles.row)}>
          <View style={styles.rowCopy}>
            <Body style={styles.rowTitle}>Goals and suggestions</Body>
            <Body style={styles.rowDetail}>{`${goalText} · ${setup?.preferences.guidanceEnabled ? "Suggestions on" : "Suggestions off"} · ${waterUnitLabels[setup?.preferences.waterUnit ?? "ml"]}`}</Body>
          </View>
          <ChevronRight size={18} color={palette.muted} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Supplement routines: ${active}`} disabled={!setup} onPress={() => setSheet("routines")} style={pressableFeedback(styles.row)}>
          <View style={styles.rowCopy}>
            <Body style={styles.rowTitle}>Supplement routines</Body>
            <Body style={styles.rowDetail}>{active ? `${active} active` : "None"}</Body>
          </View>
          <ChevronRight size={18} color={palette.muted} />
        </Pressable>
      </View>
      {sheets}
    </Panel>
  );
}
