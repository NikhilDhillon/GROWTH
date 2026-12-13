import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useFitnessStore } from "@/store/useFitnessStore";
import { isLoggedSet } from "@/services/workouts/setCapture";
import { ironFont, ironMetrics, ironType } from "@/utils/ironTheme";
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
 * Phones only: while a workout runs and another tab is open, a strip above the tab bar
 * names the lift, the set and the rest left, and returns to the workout on tap. Read only.
 */
export function WorkoutStrip({ onOpen }: { onOpen: () => void }) {
  const { palette, styles } = useStyles();
  const workout = useFitnessStore((state) => state.activeWorkout);
  const exercises = useFitnessStore((state) => state.exercises);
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
  const name = exercises.find((exercise) => exercise.id === current.exerciseId)?.name ?? workout.workoutLabel ?? "Workout";
  const logged = current.sets.filter(isLoggedSet);
  const last = logged[logged.length - 1];
  const setNumber = Math.min(current.sets.length || 1, logged.length + 1);
  const rest = workout.rest;
  const restLeft = rest ? (new Date(rest.startedAt).getTime() + rest.seconds * 1000 - now) / 1000 : 0;
  const resting = rest && restLeft > 0;
  const slots = workout.slots ?? [];
  const progress = resting ? 1 - restLeft / Math.max(1, rest!.seconds)
    : slots.length ? Math.min(1, workout.completedExercises.length / slots.length) : 0;
  const summary = [name, `Set ${setNumber}`, last ? `${last.weight} × ${last.reps}` : null].filter(Boolean).join(" · ");
  const spoken = `Return to workout. ${name}, set ${setNumber}${last ? `, last ${last.weight} pounds for ${last.reps} reps` : ""}${resting ? `. Rest, ${spokenDuration(restLeft)} remaining` : ""}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken} onPress={onOpen} style={pressableFeedback(styles.strip)}>
      <View style={[styles.progress, { width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%` }]} />
      <Text numberOfLines={1} style={styles.summary}>{summary}</Text>
      {resting ? <Text style={[styles.rest, { color: palette.accent }]}>{restClock(restLeft)}</Text> : null}
    </Pressable>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  strip: {
    height: 44, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: ironMetrics.margin,
    backgroundColor: palette.surface, borderTopWidth: 1, borderTopColor: palette.border
  },
  progress: { position: "absolute", top: -1, left: 0, height: 2, backgroundColor: palette.action },
  summary: { flex: 1, minWidth: 0, color: palette.ink, ...ironType.label, fontSize: 15, lineHeight: 18 },
  rest: { ...ironFont.bold, fontSize: 20, lineHeight: 22, fontVariant: ["tabular-nums"] }
}));
