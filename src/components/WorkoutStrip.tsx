import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useFitnessStore } from "@/store/useFitnessStore";
import { getExerciseLoadType, isBodyweightLoadType } from "@/constants/exercises";
import { loadReps } from "@/services/strength/answers";
import { isLoggedSet } from "@/services/workouts/setCapture";
import { PlateGlyph } from "@/components/PlateGlyph";
import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { pressableFeedback } from "@/utils/touch";

/** "1:16" for a rest countdown. */
export function restClock(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** "1 minute 16 seconds" so VoiceOver reads the countdown in words. */
export function spokenDuration(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(whole / 60), rest = whole % 60;
  const parts = [minutes ? `${minutes} ${minutes === 1 ? "minute" : "minutes"}` : "", rest || !minutes ? `${rest} ${rest === 1 ? "second" : "seconds"}` : ""];
  return parts.filter(Boolean).join(" ");
}

/**
 * Phones only, the Hybrid's workout accessory: while a workout runs it rides above the tab bar on
 * every tab, naming the lift, the set and the rest left, and opens the logger on tap. Read only.
 */
export function WorkoutStrip({ onOpen }: { onOpen: () => void }) {
  const { palette, styles } = useStyles();
  const workout = useFitnessStore((state) => state.activeWorkout);
  const exercises = useFitnessStore((state) => state.exercises);
  const unitSystem = useFitnessStore((state) => state.unitSystem) ?? "lb";
  const [now, setNow] = useState(Date.now());
  const running = Boolean(workout);
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [running]);
  if (!workout) return null;

  const current = workout.currentExercise;
  const exercise = exercises.find((item) => item.id === current.exerciseId);
  const name = exercise?.name ?? workout.workoutLabel ?? "Workout";
  const logged = current.sets.filter(isLoggedSet);
  const last = logged[logged.length - 1];
  const unit = current.requestUnit ?? unitSystem;
  const bodyweight = exercise ? isBodyweightLoadType(getExerciseLoadType(exercise)) : false;
  const lastWeight = Number(last?.weight) || 0;
  const lastText = last ? `${loadReps({ weight: lastWeight, reps: Number(last.reps) || 0 }, bodyweight)}` : null;
  const lastSpoken = last ? `${bodyweight && !lastWeight ? "" : `${lastWeight} ${unit === "kg" ? "kilograms" : "pounds"} for `}${last.reps} reps` : null;
  const setsDone = current.sets.length > 0 && logged.length >= current.sets.length;
  const place = !exercise ? "Workout running" : setsDone ? "All sets done" : `Set ${logged.length + 1} of ${current.sets.length || 1}`;
  const rest = workout.rest;
  const restLeft = rest ? (new Date(rest.startedAt).getTime() + rest.seconds * 1000 - now) / 1000 : 0;
  const resting = rest && restLeft > 0;
  const slots = workout.slots ?? [];
  const progress = resting ? 1 - restLeft / Math.max(1, rest!.seconds)
    : slots.length ? Math.min(1, workout.completedExercises.length / slots.length) : 0;
  const spoken = `Return to workout. ${name}, ${place.toLowerCase()}${lastSpoken ? `, last ${lastSpoken}` : ""}${resting ? `. Rest, ${spokenDuration(restLeft)} remaining` : ""}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken} onPress={onOpen} style={pressableFeedback(styles.strip)}>
      <View style={[styles.progress, { width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%` }]} />
      <View style={styles.glyph}><PlateGlyph size={16} /></View>
      <View style={styles.copy}>
        <Text numberOfLines={1} style={styles.summary}>{name}</Text>
        <Text numberOfLines={1} style={styles.detail}>{[place, lastText ? `last ${lastText}` : null].filter(Boolean).join(" · ")}</Text>
      </View>
      {resting ? <View style={styles.restBlock}>
        <Text maxFontSizeMultiplier={1.3} style={[styles.rest, { color: palette.accent }]}>{restClock(restLeft)}</Text>
        <Text maxFontSizeMultiplier={1.3} style={styles.restLabel}>Rest</Text>
      </View> : <Text maxFontSizeMultiplier={1.3} style={styles.resume}>Resume</Text>}
    </Pressable>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  strip: {
    minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg,
    borderRadius: hybridMetrics.radius, backgroundColor: palette.surface, overflow: "hidden",
    shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4
  },
  progress: { position: "absolute", bottom: 0, left: 0, height: 3, backgroundColor: palette.accent },
  glyph: { width: 18, alignItems: "center" },
  copy: { flex: 1, minWidth: 0 },
  summary: { color: palette.ink, ...hybridType.headline, fontSize: 15, lineHeight: 20 },
  detail: { color: palette.muted, ...hybridType.footnote, fontVariant: ["tabular-nums"] },
  restBlock: { alignItems: "flex-end" },
  restLabel: { color: palette.muted, fontSize: 11, lineHeight: 14 },
  resume: { color: palette.accent, ...hybridType.callout, fontWeight: "600" },
  rest: { ...hybridType.headline, fontSize: 20, lineHeight: 24, fontWeight: "700", fontVariant: ["tabular-nums"] }
}));
