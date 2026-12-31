import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Minus, Plus, Search } from "lucide-react-native";

import { SheetModal } from "@/components/SheetModal";
import { BottomSheet } from "@/components/BottomSheet";
import { ChoiceList, ControlRow, GroupedList, ListRow, SectionFooter, SectionHeader } from "@/components/GroupedList";
import { Screen } from "@/components/Screen";
import { Body } from "@/components/Text";
import { categoryForExercise } from "@/constants/guidedWorkout";
import { useFitnessStore } from "@/store/useFitnessStore";
import type { GuidedExerciseCategory, GuidedWorkoutPreferences } from "@/types";
import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { pressableFeedback } from "@/utils/touch";

type Target = "hypertrophyTargetReps" | "hypertrophyRepDecrement" | "strengthTargetReps" | "topSetTargetReps" | "backoffPercentage" | "inactivityDays";

/** What each way of progressing means, in the lifter's words. The stored keys stay as they are. */
const plans: ReadonlyArray<{ key: GuidedExerciseCategory; label: string; detail: string }> = [
  { key: "hypertrophy", label: "Muscle", detail: "Higher reps, a few fewer each set" },
  { key: "strength", label: "Strength", detail: "The same reps every set" },
  { key: "top_set", label: "Heavy set first", detail: "One hard set, then lighter ones" },
  { key: "unguided", label: "No target", detail: "Just shows what you did last time" }
];
const saveDelayMs = 600;

/** Rep targets and how each exercise progresses. Changes save themselves, like every other preference. */
export function HybridTargetsScreen() {
  const { palette, styles } = useStyles();
  const exercises = useFitnessStore((state) => state.exercises);
  const saved = useFitnessStore((state) => state.guidedWorkoutPreferences);
  const save = useFitnessStore((state) => state.saveGuidedWorkoutPreferences);
  const [changes, setChanges] = useState<Partial<GuidedWorkoutPreferences>>({});
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; run: () => void } | null>(null);
  const shown = { ...saved, ...changes };

  // Leaving the page saves what the delay was still holding.
  useEffect(() => () => {
    if (!waiting.current) return;
    clearTimeout(waiting.current.timer);
    waiting.current.run();
  }, []);

  function change(patch: Partial<GuidedWorkoutPreferences>) {
    const next = { ...changes, ...patch };
    setChanges(next);
    setError(null);
    if (waiting.current) clearTimeout(waiting.current.timer);
    const run = () => {
      waiting.current = null;
      void save({ ...useFitnessStore.getState().guidedWorkoutPreferences, ...next })
        .then(() => setChanges((current) => current === next ? {} : current))
        .catch((caught) => setError(caught instanceof Error ? caught.message : "That wasn't saved. Try again."));
    };
    waiting.current = { run, timer: setTimeout(run, saveDelayMs) };
  }

  const row = (key: Target, title: string, unit: (value: number) => string, min: number, max: number, step = 1, subtitle?: string) => {
    const value = shown[key];
    const set = (next: number) => change({ [key]: Math.min(max, Math.max(min, next)) });
    return (
      <ControlRow key={key} title={title} subtitle={subtitle}>
        <View accessible accessibilityRole="adjustable" accessibilityLabel={title} accessibilityValue={{ text: unit(value) }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={({ nativeEvent }) => set(value + (nativeEvent.actionName === "increment" ? step : -step))} style={styles.stepper}>
          <Pressable disabled={value <= min} onPress={() => set(value - step)} style={pressableFeedback([styles.stepButton, value <= min && styles.off])}><Minus size={18} color={palette.ink} strokeWidth={2.4} /></Pressable>
          <Text maxFontSizeMultiplier={1.4} style={styles.stepValue}>{unit(value)}</Text>
          <Pressable disabled={value >= max} onPress={() => set(value + step)} style={pressableFeedback([styles.stepButton, value >= max && styles.off])}><Plus size={18} color={palette.ink} strokeWidth={2.4} /></Pressable>
        </View>
      </ControlRow>
    );
  };
  const reps = (value: number) => `${value}`;
  const words = query.trim().toLowerCase();
  const listed = exercises.filter((exercise) => !words || `${exercise.name} ${exercise.primary_muscle}`.toLowerCase().includes(words));
  const planLabel = (key: GuidedExerciseCategory) => plans.find((plan) => plan.key === key)!.label;

  return (
    <Screen>
      <Body style={styles.intro}>GROWTH suggests a weight and reps for each set. Reach the target and it suggests going up next time.</Body>
      {error ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}

      <SectionHeader title="Muscle" />
      <GroupedList>
        {row("hypertrophyTargetReps", "Reps in the first set", reps, 1, 50)}
        {row("hypertrophyRepDecrement", "Fewer reps each set", reps, 1, 10)}
      </GroupedList>
      <SectionHeader title="Strength" />
      <GroupedList>{row("strengthTargetReps", "Reps every set", reps, 1, 50)}</GroupedList>
      <SectionHeader title="Heavy set first" />
      <GroupedList>
        {row("topSetTargetReps", "Reps in the heavy set", reps, 1, 50)}
        {row("backoffPercentage", "Weight after it", (value) => `${value}%`, 5, 100, 5)}
      </GroupedList>
      <SectionHeader title="After time off" />
      <GroupedList>{row("inactivityDays", "Hold the weight after", (value) => `${value} days`, 1, 120)}</GroupedList>
      <SectionFooter>If you haven't done an exercise for this long, GROWTH repeats your last weight instead of adding more.</SectionFooter>

      <SectionHeader title="Exercises" />
      <View style={styles.search}>
        <Search size={18} color={palette.muted} />
        <TextInput accessibilityLabel="Search exercises" value={query} onChangeText={setQuery} placeholder="Search by name or muscle" placeholderTextColor={palette.muted} autoCorrect={false} autoCapitalize="none"
          returnKeyType="search" clearButtonMode="while-editing" style={styles.searchInput} />
      </View>
      {listed.length ? <GroupedList>
        {listed.map((exercise) => <ListRow key={exercise.id} title={exercise.name} value={planLabel(categoryForExercise(exercise.name, shown))} onPress={() => setEditing(exercise.name)} />)}
      </GroupedList> : <Body style={styles.intro}>{`Nothing called “${query.trim()}”.`}</Body>}

      <SheetModal visible={Boolean(editing)} transparent animationType="none" statusBarTranslucent onRequestClose={() => setEditing(null)}>
        {editing ? <BottomSheet title={editing} eyebrow="How it progresses" closeLabel="Done" onClose={() => setEditing(null)}>
          <ChoiceList label={`How ${editing} progresses`} value={categoryForExercise(editing, shown)} options={plans}
            onChange={(category) => { change({ exerciseCategories: { ...shown.exerciseCategories, [editing]: category } }); setEditing(null); }} />
        </BottomSheet> : null}
      </SheetModal>
    </Screen>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  intro: { color: palette.muted, ...hybridType.callout },
  error: { color: palette.danger, ...hybridType.callout, fontWeight: "600" },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: spacing.xs },
  stepButton: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: palette.surfaceAlt },
  stepValue: { minWidth: 58, textAlign: "center", color: palette.ink, ...hybridType.headline, fontVariant: ["tabular-nums"] },
  off: { opacity: 0.4 },
  search: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: 10, backgroundColor: palette.surfaceAlt },
  searchInput: { flex: 1, minWidth: 0, minHeight: 44, color: palette.ink, fontSize: 17 }
}));
