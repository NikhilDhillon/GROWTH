import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Check, ChevronDown, ChevronUp } from "lucide-react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { DatePickerField } from "@/components/DatePickerField";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Body, Label } from "@/components/Text";
import { isCalendarDate } from "@/domain/calendar";
import type { CalendarDate } from "@/domain/types";
import { emptyGoalDraft, goalModeLabels, goalOn, parseGoalDraft, sameTargets, type GoalDraft } from "@/services/nutrition/goals";
import { defaultNutritionPreferences, type NutritionGoalMode, type NutritionSetup, type WaterUnit } from "@/services/nutrition/types";
import { fromMillilitres, parseWaterAmount, waterUnitLabels } from "@/services/nutrition/water";
import { useFitnessStore } from "@/store/useFitnessStore";
import { useNutritionStore } from "@/store/useNutritionStore";
import { formatShortDate } from "@/utils/date";
import { successHaptic, tickHaptic } from "@/utils/haptics";
import { keyboardDismissProps } from "@/utils/keyboard";
import { isIron } from "@/utils/ironTheme";
import { pressableFeedback } from "@/utils/touch";
import { Chip, decimalKeyboard, Field, useNutritionStyles } from "./nutritionUi";

const modes: NutritionGoalMode[] = ["track", "gain", "maintain", "lose"];

/**
 * Optional goals, guidance consent and water units. Every target may stay blank. A changed plan
 * starts on its own date, so earlier days keep being compared with the plan they had.
 */
export function GoalSheet({ setup, today, onClose, onSaved }: { setup: NutritionSetup; today: CalendarDate; onClose: () => void; onSaved: (message: string) => void }) {
  const { palette, styles } = useNutritionStyles();
  const weightUnit = useFitnessStore((state) => state.bodyUnitPreferences?.weight ?? state.unitSystem ?? "lb");
  const saveGoal = useNutritionStore((state) => state.saveGoal);
  const savePreferences = useNutritionStore((state) => state.savePreferences);
  const preferences = setup.preferences ?? defaultNutritionPreferences;
  const currentGoal = goalOn(setup.goals, today);
  const latestGoal = [...setup.goals].sort((left, right) => right.effectiveDate.localeCompare(left.effectiveDate))[0] ?? null;
  const [waterUnit, setWaterUnit] = useState<WaterUnit>(preferences.waterUnit);
  const [draft, setDraft] = useState<GoalDraft>(() => emptyGoalDraft(latestGoal ?? currentGoal, weightUnit, preferences.waterUnit));
  const [startDate, setStartDate] = useState<CalendarDate>(latestGoal && latestGoal.effectiveDate > today ? latestGoal.effectiveDate : today);
  const [bottle, setBottle] = useState(preferences.bottleMl == null ? "" : String(Math.round(fromMillilitres(preferences.bottleMl, preferences.waterUnit) * 10) / 10));
  const [guidance, setGuidance] = useState(preferences.guidanceEnabled);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Phones show the three targets first; pace, dates and units are a tap away.
  const [more, setMore] = useState(!isIron);

  function changeUnit(next: WaterUnit) {
    // Re-express typed amounts in the new unit so nothing silently changes size.
    const convert = (raw: string) => {
      const parsed = parseWaterAmount(raw, waterUnit);
      return parsed.ok ? String(Math.round(fromMillilitres(parsed.ml, next) * (next === "ml" ? 1 : 10)) / (next === "ml" ? 1 : 10)) : raw;
    };
    setDraft({ ...draft, water: convert(draft.water) });
    setBottle(convert(bottle));
    setWaterUnit(next);
  }

  async function save() {
    const parsed = parseGoalDraft(draft, startDate, weightUnit, waterUnit);
    const bottleResult = bottle.trim() ? parseWaterAmount(bottle, waterUnit) : null;
    const nextErrors: Record<string, string> = parsed.ok ? {} : { ...parsed.errors };
    if (bottleResult && !bottleResult.ok) nextErrors.bottle = bottleResult.error;
    setErrors(nextErrors);
    if (["rateLow", "rateHigh", "step", "date", "bottle"].some((key) => nextErrors[key])) setMore(true);
    if (!parsed.ok || Object.keys(nextErrors).length) return;
    setSaving(true);
    setError(null);
    try {
      const planOn = goalOn(setup.goals, startDate);
      const unchanged = planOn && sameTargets(planOn, { ...planOn, ...parsed.value }) && planOn.waterTargetMl === parsed.value.waterTargetMl && planOn.calorieStepKcal === parsed.value.calorieStepKcal;
      const blank = !planOn && parsed.value.mode === "track" && parsed.value.calorieTarget === null && parsed.value.proteinTargetG === null && parsed.value.waterTargetMl === null;
      if (!unchanged && !blank) await saveGoal(parsed.value);
      const bottleMl = bottleResult?.ok ? bottleResult.ml : null;
      if (waterUnit !== preferences.waterUnit || bottleMl !== preferences.bottleMl || guidance !== preferences.guidanceEnabled) {
        await savePreferences({ waterUnit, bottleMl, guidanceEnabled: guidance });
      }
      successHaptic();
      onSaved(unchanged || blank ? "Settings saved" : startDate === today ? "Goals saved from today" : `Goals saved from ${formatShortDate(startDate)}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save. Your changes are still here.");
    } finally {
      setSaving(false);
    }
  }

  const set = (key: keyof GoalDraft) => (value: string) => { setDraft({ ...draft, [key]: value }); setErrors({ ...errors, [key]: "" }); };
  const saveButton = <Button label={error ? "Try again" : "Save"} variant="primary" size="lg" fullWidth loading={saving} onPress={() => void save()} style={isIron ? styles.sheetSave : undefined} />;
  return (
    <BottomSheet title="Nutrition goals" onClose={onClose} disabled={saving}>
      <ScrollView {...keyboardDismissProps} style={{ flexShrink: 1 }} contentContainerStyle={styles.sheetBody}>
        <Body style={styles.note}>All optional. Leave a target blank to just track the amount.</Body>
        <SegmentedControl accessibilityLabel="Plan" value={draft.mode} onChange={(mode) => { tickHaptic(); setDraft({ ...draft, mode }); }} options={modes.map((mode) => ({ key: mode, label: goalModeLabels[mode] }))} />
        <View style={styles.actions}>
          <Field inline label="Calories" suffix="kcal" value={draft.calories} onChangeText={set("calories")} keyboardType="number-pad" inputMode="numeric" placeholder="—" error={errors.calories} />
          <Field inline label="Protein" suffix="g" value={draft.protein} onChangeText={set("protein")} keyboardType={decimalKeyboard} inputMode="decimal" placeholder="—" error={errors.protein} />
        </View>
        <Field label="Water" suffix={waterUnitLabels[waterUnit]} value={draft.water} onChangeText={set("water")} keyboardType={decimalKeyboard} inputMode="decimal" placeholder="—" error={errors.water} />
        {isIron ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} accessibilityLabel="More options: weekly pace, start date, water units and suggestions" onPress={() => { tickHaptic(); setMore(!more); }} style={pressableFeedback(styles.more)}>
          <View style={styles.rowCopy}>
            <Body style={styles.rowTitle}>More options</Body>
            <Body style={styles.rowDetail}>{draft.mode === "track" ? "Start date, water units, suggestions" : "Weekly pace, start date, water units, suggestions"}</Body>
          </View>
          {more ? <ChevronUp size={18} color={palette.muted} /> : <ChevronDown size={18} color={palette.muted} />}
        </Pressable> : null}
        {more ? <>
        {draft.mode === "gain" || draft.mode === "lose" ? (
          <View style={styles.actions}>
            <Field inline label={draft.mode === "gain" ? "Gain a week, at least" : "Lose a week, at least"} suffix={weightUnit} value={draft.rateLow} onChangeText={set("rateLow")} keyboardType={decimalKeyboard} inputMode="decimal" placeholder="—" error={errors.rateLow} />
            <Field inline label="At most" suffix={weightUnit} value={draft.rateHigh} onChangeText={set("rateHigh")} keyboardType={decimalKeyboard} inputMode="decimal" placeholder="—" error={errors.rateHigh} />
          </View>
        ) : draft.mode === "maintain" ? (
          <Field label="Stay within ± a week" suffix={weightUnit} value={draft.rateLow} onChangeText={set("rateLow")} keyboardType={decimalKeyboard} inputMode="decimal" placeholder="—" error={errors.rateLow} />
        ) : null}
        {draft.mode === "gain" ? (
          <Field label="Calorie step for suggestions (optional)" suffix="kcal" value={draft.step} onChangeText={set("step")} keyboardType="number-pad" inputMode="numeric" placeholder="—" error={errors.step} />
        ) : null}
        <View style={{ gap: 6 }}>
          <Label>Starts</Label>
          <DatePickerField label="Goal start date" value={startDate} onChange={(value) => { if (isCalendarDate(value)) setStartDate(value); }} />
          {errors.date ? <Body accessibilityRole="alert" style={styles.error}>{errors.date}</Body> : null}
        </View>

        <Label>Water units</Label>
        <View style={styles.chips}>
          {(["ml", "l", "floz"] as WaterUnit[]).map((unit) => <Chip key={unit} label={waterUnitLabels[unit]} selected={waterUnit === unit} onPress={() => changeUnit(unit)} />)}
        </View>
        <Field label="Bottle size (optional)" suffix={waterUnitLabels[waterUnit]} value={bottle} onChangeText={(text) => { setBottle(text); setErrors({ ...errors, bottle: "" }); }} keyboardType={decimalKeyboard} inputMode="decimal" placeholder="—" error={errors.bottle} />

        <Label>Weekly suggestions</Label>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: guidance }} onPress={() => setGuidance(!guidance)} style={pressableFeedback(styles.toggleRow)}>
          <View style={[styles.checkbox, guidance && styles.checkboxOn]}>{guidance ? <Check size={16} color={palette.onAction} /> : null}</View>
          <Body style={[styles.rowTitle, { flex: 1 }]}>I'm an adult and suggestions to adjust my plan suit me</Body>
        </Pressable>
        <Body style={styles.note}>Leave this off if you're under 18, pregnant or breastfeeding, managing an eating disorder, or following a diet a clinician prescribed. The weekly review then shows observations only. Suggestions are general, not medical advice.</Body>
        </> : null}

        {error && !isIron ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
        {isIron ? null : saveButton}
      </ScrollView>
      {isIron && error ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
      {isIron ? saveButton : null}
    </BottomSheet>
  );
}
