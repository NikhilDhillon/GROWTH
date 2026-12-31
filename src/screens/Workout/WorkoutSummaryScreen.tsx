import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import { ArrowRight, CheckCircle2, Dumbbell, Flame, ListChecks, Sparkles } from "lucide-react-native";

import { Panel } from "@/components/Panel";
import { Screen } from "@/components/Screen";
import { DetailsDisclosure } from "@/components/DetailsDisclosure";
import { Body, Label, SectionTitle, Title } from "@/components/Text";
import { guidedCategoryLabels } from "@/constants/guidedWorkout";
import { getExerciseLoadType } from "@/constants/exercises";
import { guidanceForRecordedEntry } from "@/services/workouts/recordedGuidance";
import { bodyweightEvidenceMessage } from "@/services/workouts/recordingContext";
import { growthMetricVersion } from "@/services/strength/strengthService";
import { SessionVerdict, sessionVerdict, verdictExplanation, verdictMessage, verdictRecentSessions } from "@/services/strength/sessionVerdict";
import { hasStrengthScore } from "@/services/workouts/customExercises";
import { savedWorkoutSummary, SavedWorkoutSummaryParams } from "@/services/workouts/savedWorkoutSummary";
import { ExerciseEntry } from "@/domain/types";
import { useFitnessStore } from "@/store/useFitnessStore";
import { Exercise, ExerciseScorePoint, UnitSystem } from "@/types";
import { groupSetsForDisplay } from "@/utils/sessionDisplay";
import { createThemedStyles } from "@/utils/themedStyles";
import { Button } from "@/components/Button";
import { useCountUp } from "@/components/ironMotion";
import { GroupedList, ListRow, SectionFooter, SectionHeader } from "@/components/GroupedList";
import { PlateGlyph } from "@/components/PlateGlyph";
import { useOpenRoute } from "@/navigation/useOpenRoute";
import { completeHeadline } from "@/services/strength/answers";
import { calculateEstimated1RM } from "@/services/strength/strengthService";
import { formatElapsedWorkoutTime } from "@/utils/workout";
import { formatDay } from "@/utils/date";
import { newBestHaptic, successHaptic } from "@/utils/haptics";
import { hybridMetrics, ironNumberScaleCap, hybridType, isIron } from "@/utils/ironTheme";
import { spacing } from "@/utils/theme";
import { pressableFeedback } from "@/utils/touch";
import { formatWeight, weightFromStorageUnit } from "@/utils/units";
import { finishedWorkoutTitle } from "@/utils/workoutTitle";
import { EntrySheet } from "@/screens/Logs/EntrySheet";
import { setsLine } from "@/screens/Logs/historyModel";

const celebrationColors = ["#34a878", "#84b5ff", "#ffd079", "#b19bff", "#fb8eac", "#b4b4b4"];

export function WorkoutSummaryScreen() {
  const { palette, styles } = useStyles();
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void }>();
  const openRoute = useOpenRoute();
  const route = useRoute<{ key: string; name: string; params: SavedWorkoutSummaryParams & { complete?: boolean } }>();
  const exercises = useFitnessStore((state) => state.exercises);
  const sessions = useFitnessStore((state) => state.sessions);
  const sets = useFitnessStore((state) => state.sets);
  const archives = useFitnessStore((state) => state.completedGuidedWorkouts);
  const workoutArchiveEvidence = useFitnessStore((state) => state.workoutArchiveEvidence);
  const workoutRecords = useFitnessStore((state) => state.workoutRecords);
  const workoutReferences = useFitnessStore((state) => state.workoutReferences);
  const preferences = useFitnessStore((state) => state.guidedWorkoutPreferences);
  const activeWorkout = useFitnessStore((state) => state.activeWorkout);
  const machineProfiles = useFitnessStore((state) => state.machineProfiles);
  const dataError = useFitnessStore((state) => state.dataError);
  const hydrate = useFitnessStore((state) => state.hydrate);
  const exercisePoints = useFitnessStore((state) => state.exercisePoints);
  const unitSystem = useFitnessStore((state) => state.unitSystem);
  const [openEntry, setOpenEntry] = useState<number | null>(null);
  const intro = useRef(new Animated.Value(0)).current;
  const confetti = useRef(celebrationColors.map(() => new Animated.Value(0))).current;

  const resolved = useMemo(() => savedWorkoutSummary({
    sessions, sets, exercises, activeWorkout, completedGuidedWorkouts: archives, workoutArchiveEvidence, workoutRecords, workoutReferences
  }, route.params ?? {}),
  [sessions, sets, exercises, activeWorkout, archives, workoutArchiveEvidence, workoutRecords, workoutReferences, route.params]);
  const workout = resolved?.workout;
  const savedArchive = archives.find((archive) => archive.workoutId === workout?.id
    || workoutRecords?.some((record) => record.id === workout?.id && record.legacyId === archive.startedAt));
  // Phones list the exercises in the order they were done.
  const entries = isIron ? [...(resolved?.entries ?? [])].sort((a, b) => a.id - b.id) : resolved?.entries ?? [];
  const summaries = entries.map((entry) => ({
    entry,
    catalogExercise: exercises.find((item) => item.id === entry.exerciseId),
    guidance: guidanceForRecordedEntry(entry, workoutReferences?.find((reference) => reference.sessionId === entry.id)?.prescription,
      exercises.find((item) => item.id === entry.exerciseId), preferences)
      ?? savedArchive?.completedExercises.find((item) => item.sessionId === entry.id && item.exerciseId === entry.exerciseId)?.guidedOutcome,
    scored: performanceForEntry(entry, exercisePoints)
  }));
  const personalBests = summaries.filter((summary) => summary.scored?.newBest).length;
  const { workingSets, warmups, volumeLb } = resolved?.totals ?? { workingSets: 0, warmups: 0, volumeLb: 0 };
  const extraMuscles = [...new Set(summaries.flatMap(({ catalogExercise }) => {
    if (!catalogExercise) return [];
    const muscle = catalogExercise.primary_muscle === "Core" ? "Abs" : catalogExercise.primary_muscle;
    return workout?.plannedMuscles.includes(muscle) ? [] : [muscle];
  }))];
  const celebrated = personalBests > 0;
  // Iron's record number: the session's biggest new best, counted up from the previous best.
  const record = summaries.filter((summary) => summary.scored?.newBest).map((summary) => {
    const current = summary.scored!.current;
    const previous = exercisePoints.filter((point) => point.exerciseId === current.exerciseId && point.sessionId !== current.sessionId
      && (point.date < current.date || (point.date === current.date && point.sessionId < current.sessionId)))
      .reduce((best, point) => Math.max(best, point.estimated1RM), 0);
    return { name: summary.catalogExercise?.name ?? "Lift", e1RM: current.estimated1RM, previous, gain: previous ? current.estimated1RM - previous : 0 };
  }).sort((a, b) => b.gain - a.gain || b.e1RM - a.e1RM)[0] ?? null;
  const recordShown = useCountUp(record ? weightFromStorageUnit(record.previous || record.e1RM, unitSystem) : 0, record ? weightFromStorageUnit(record.e1RM, unitSystem) : 0, isIron && Boolean(record));
  const justFinished = Boolean(workout?.finishedAt && Date.now() - Date.parse(workout.finishedAt) < 120000);
  useEffect(() => {
    if (!isIron || !justFinished) return;
    successHaptic();
    if (celebrated) setTimeout(newBestHaptic, 400);
  }, [celebrated, justFinished]);

  useEffect(() => {
    Animated.spring(intro, { toValue: 1, damping: 13, stiffness: 110, useNativeDriver: true }).start();
    if (!celebrated) return;
    Animated.stagger(55, confetti.map((value) => Animated.timing(value, { toValue: 1, duration: 850, useNativeDriver: true }))).start();
  }, [celebrated, confetti, intro]);

  if (isIron && (!resolved || !workout)) return <Screen>
    <GroupedList><ListRow title="This workout isn't here" subtitle="It may have been deleted, or it hasn't loaded yet." /></GroupedList>
    <Button label="Try again" variant="primary" size="lg" fullWidth onPress={() => void hydrate()} />
    <Button label="Go to History" fullWidth onPress={() => navigation.navigate("Logs")} />
  </Screen>;
  if (!resolved || !workout) return <Screen><Panel>
    <Title>Workout unavailable</Title>
    <Body accessibilityRole="alert">This link does not identify a saved workout. Reload recorded data or open History to find it.</Body>
    <Pressable accessibilityRole="button" onPress={() => void hydrate()} style={pressableFeedback(styles.secondaryButton)}><Body style={{ color: palette.ink, fontWeight: "700" }}>Retry loading recorded work</Body></Pressable>
    <Pressable accessibilityRole="button" onPress={() => navigation.navigate("Logs")} style={pressableFeedback(styles.secondaryButton)}><Body style={{ color: palette.ink, fontWeight: "700" }}>View logs</Body></Pressable>
  </Panel></Screen>;

  if (isIron) {
    const volume = formatVolume(Math.round(weightFromStorageUnit(volumeLb, unitSystem)));
    const complete = Boolean(route.params?.complete);
    const duration = workout.startedAt && workout.finishedAt && Date.parse(workout.finishedAt) >= Date.parse(workout.startedAt)
      ? formatElapsedWorkoutTime(workout.startedAt, Date.parse(workout.finishedAt)).replace(/^00:/, "") : "—";
    const day = workout.workoutDate ?? workout.finishedAt?.slice(0, 10) ?? null;
    const dayText = day ? formatDay(day.slice(0, 10), { weekday: "long", month: "short", day: "numeric" }) : null;
    // A day of exercises logged on their own is named by what was trained, and a single one by its name.
    const trained = [...new Set(summaries.map(({ catalogExercise }) => catalogExercise?.primary_muscle).filter(Boolean) as string[])].slice(0, 3);
    const name = workout.kind === "standalone" && summaries.length === 1 && summaries[0].catalogExercise ? summaries[0].catalogExercise.name
      : finishedWorkoutTitle(workout.label, workout.plannedMuscles, trained);
    const ids = new Set(summaries.map(({ entry }) => entry.id));
    const trainedBefore = sessions.some((session) => !ids.has(session.id) && (!day || session.workout_date <= day));
    const headline = completeHeadline(summaries.filter((summary) => summary.scored).map((summary) => ({ exerciseName: summary.catalogExercise?.name ?? "Lift", kind: summary.scored!.verdict.kind })), trainedBefore);
    const comparable = summaries.some((summary) => summary.scored && summary.scored.verdict.kind !== "first");
    // Deleting an exercise leaves the workout's own record pointing at it. That isn't a fault.
    const onlyRemoved = resolved.issues.length > 0 && resolved.issues.every((issue) => issue.code === "missing_session");
    // "Workout saved" is news once. Opened again later with nothing to compare, the workout leads with its name.
    const plain = !comparable && !complete && !justFinished && workout.status !== "active";
    const overline = [plain ? null : name, dayText].filter(Boolean).join(" · ");
    // The record card: the top set that set the best, and the best it beat.
    const recordSummary = record ? summaries.find((summary) => summary.scored?.newBest && (summary.catalogExercise?.name ?? "Lift") === record.name) : null;
    const topSet = recordSummary?.entry.sets.filter((set) => !set.isWarmup && set.reps > 0)
      .reduce<ExerciseEntry["sets"][number] | null>((best, set) => !best || calculateEstimated1RM(set.loadLb, set.reps) > calculateEstimated1RM(best.loadLb, best.reps) ? set : best, null) ?? null;
    const previousPoint = record && recordSummary?.scored ? exercisePoints.filter((point) => point.exerciseId === recordSummary.scored!.current.exerciseId && point.sessionId !== recordSummary.scored!.current.sessionId
      && point.date <= recordSummary.scored!.current.date).sort((x, y) => y.estimated1RM - x.estimated1RM)[0] ?? null : null;
    const recordLine = record && topSet ? `${Math.round(weightFromStorageUnit(topSet.loadLb, unitSystem) * 10) / 10} × ${topSet.reps}${previousPoint
      ? ` beat your ${Math.round(weightFromStorageUnit(previousPoint.estimated1RM, unitSystem))} from ${formatDay(previousPoint.date, { month: "short", day: "numeric" })}` : ""}` : null;
    const share = () => void Share.share({ message: [[name, dayText, duration === "—" ? null : duration].filter(Boolean).join(" · "), comparable ? headline : null,
      record ? `New record: ${record.name}, estimated max ${formatWeight(record.e1RM, unitSystem)}` : null,
      `${workingSets} sets · ${volume} ${unitSystem}`,
      ...summaries.map(({ entry, catalogExercise }) => `${catalogExercise?.name ?? "Exercise"}: ${phoneSets(entry, catalogExercise, unitSystem)}`)].filter(Boolean).join("\n") }).catch(() => undefined);
    const page = (
      <Screen>
        <View style={[styles.ironHead, complete && styles.sheetTop]}>
          <Text style={styles.overline}>{overline}</Text>
          <Text accessibilityRole="header" style={styles.headline}>{workout.status === "active" ? "Still in progress" : plain ? name : headline}</Text>
        </View>
        {record ? (
          <View style={styles.recordCard} accessible accessibilityLabel={`New record, ${record.name}. ${formatWeight(record.e1RM, unitSystem)} estimated one rep max.${recordLine ? ` ${recordLine}.` : ""}`}>
            <Text style={styles.recordName}>{`New record · ${record.name}`}</Text>
            <View style={styles.recordRow}>
              <Text maxFontSizeMultiplier={ironNumberScaleCap} style={styles.ironRecord}>{Math.round(recordShown)}</Text>
              <Text style={styles.recordUnit}>{`${unitSystem} estimated max`}</Text>
              <View style={styles.flexEnd}><PlateGlyph size={26} /></View>
            </View>
            {recordLine ? <Text style={styles.recordLine}>{recordLine}</Text> : null}
          </View>
        ) : null}
        <View style={styles.statsCard}>
          {[...(duration === "—" ? [] : [[duration, "Duration"]]), [String(workingSets), workingSets === 1 ? "Set" : "Sets"], [volume, `${unitSystem} lifted`]].map(([value, label]) => (
            <View key={label} style={styles.ironStat}>
              <Text maxFontSizeMultiplier={ironNumberScaleCap} adjustsFontSizeToFit numberOfLines={1} style={styles.ironStatValue}>{value}</Text>
              <Text style={styles.statLabel}>{label}</Text>
            </View>
          ))}
        </View>
        {resolved.resolution !== "complete" ? <Body accessibilityRole={onlyRemoved ? undefined : "alert"} style={onlyRemoved ? styles.removedNote : undefined}>{onlyRemoved
          ? "An exercise that was in this workout isn't here any more, so the totals leave it out."
          : "Part of this workout couldn't be matched to its sets. The totals only count what could."}</Body> : null}
        {dataError ? <Body accessibilityRole="alert">Couldn't refresh just now. These are the numbers from last time.</Body> : null}
        {dataError ? <Button label="Try again" fullWidth onPress={() => void hydrate()} /> : null}
        {summaries.length ? <>
          <SectionHeader title="Exercises" />
          <GroupedList>
            {summaries.map(({ entry, catalogExercise, scored }) => {
              const kind = scored?.verdict.kind;
              const verdict = kind === "new_best" ? "Record" : kind === "improved" ? "Better" : kind === "steady" ? "Steady" : kind === "under" ? "Below" : kind === "first" ? "First time" : null;
              return <ListRow key={entry.id} title={catalogExercise?.name ?? `Exercise ${entry.exerciseId ?? "unknown"}`} subtitle={phoneSets(entry, catalogExercise, unitSystem)}
                value={verdict} valueTone={kind === "new_best" || kind === "improved" ? "accent" : "muted"}
                trailing={kind === "new_best" ? <PlateGlyph size={16} /> : null}
                accessibilityHint="Shows its sets, to check or correct" onPress={() => setOpenEntry(entry.id)} />;
            })}
          </GroupedList>
          <SectionFooter>{comparable ? `Compared with your last ${verdictRecentSessions} sessions of each exercise.${summaries.some(({ entry, scored }) => !scored && entry.sets.filter((set) => !set.isWarmup).length === 1) ? " An exercise needs two sets to be compared." : ""}` : summaries.some(({ catalogExercise }) => hasStrengthScore(catalogExercise)) ? "GROWTH compares an exercise once you've done two or more sets of it in two sessions." : "Exercises you add keep their history but aren't scored or compared."}</SectionFooter>
        </> : null}
        {warmups ? <Text style={styles.footnote}>{`Plus ${warmups} warm-up ${warmups === 1 ? "set" : "sets"}, which ${warmups === 1 ? "doesn't" : "don't"} count towards these numbers.`}</Text> : null}
        {complete ? null : <Button label="Share" size="lg" fullWidth onPress={share} />}
        <EntrySheet sessionId={openEntry} onClose={() => setOpenEntry(null)} onOpenLift={complete ? undefined : (exerciseId) => navigation.navigate("ProgressDetail", { tab: "strength", exerciseId })}
          onDeleted={summaries.length > 1 ? undefined : () => openRoute(complete ? "Home" : "Logs")} />
      </Screen>
    );
    if (!complete) return page;
    return (
      <View style={styles.completePage}>
        {page}
        <SafeAreaView edges={["bottom"]} style={styles.completeBar}>
          <Button label="Share" size="lg" style={styles.ironAction} onPress={share} />
          <Button label="Done" variant="primary" size="lg" style={styles.ironAction} onPress={() => openRoute("Home")} />
        </SafeAreaView>
      </View>
    );
  }

  return (
    <Screen>
      <Animated.View style={[styles.hero, {
        opacity: intro,
        transform: [{ translateY: intro.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }, { scale: intro.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }]
      }]}>
        {celebrated ? <CelebrationPieces values={confetti} /> : null}
        <View style={[styles.heroIcon, celebrated ? styles.heroIconAchieved : styles.heroIconProgress]}>
          {celebrated ? <Sparkles size={30} color={palette.success} /> : <Flame size={30} color={palette.warning} />}
        </View>
        <Label>{workout.status === "active" ? "Workout in progress" : celebrated ? "Progress earned" : "Session complete"}</Label>
        <Title>{celebrated ? "New best." : "Work logged."}</Title>
        <Body style={styles.heroMessage}>
          {celebrated
            ? `${personalBests} new ${personalBests === 1 ? "best" : "bests"} recorded.`
            : "Recorded session details below."}
        </Body>
      </Animated.View>

      <Panel>
        <SectionTitle>Workout summary</SectionTitle>
        <View style={styles.metrics}>
          <Metric label="Duration" value={formatDuration(workout.startedAt, workout.finishedAt)} />
          <Metric label="Exercises" value={String(resolved.totals.exercises)} />
          <Metric label="Working sets" value={String(workingSets)} />
          <Metric label="Volume" value={`${formatVolume(weightFromStorageUnit(volumeLb, unitSystem))} ${unitSystem}`} />
        </View>
        <DetailsDisclosure title="How volume is calculated">
          <Body>Totals use entered load, including added weight or assistance. They exclude estimated bodyweight load and are not comparisons between exercises.</Body>
        </DetailsDisclosure>
        {resolved.resolution !== "complete" ? <Body accessibilityRole="alert">Some archived exercises have no verified recording link or contain unresolved observations. Their original values are preserved for review; only verified observations contribute to these totals.</Body> : null}
        {dataError ? <Body accessibilityRole="alert">Recorded data could not refresh. This summary uses the last loaded observations until loading succeeds.</Body> : null}
        {dataError ? <Pressable onPress={() => void hydrate()} style={pressableFeedback(styles.secondaryButton)}><Body style={{ color: palette.ink, fontWeight: "700" }}>Retry loading recorded work</Body></Pressable> : null}
        {resolved.workout.workoutDate === null && resolved.entries.length ? <Body>The recorded entries span different dates or contain an unresolved date. See Logs for the individual entries.</Body> : null}
        {warmups ? <Body>{warmups} warm-up {warmups === 1 ? "set" : "sets"} recorded and excluded from progression.</Body> : null}
        {savedArchive && savedArchive.sourceDayKey !== savedArchive.todayDayKey ? <Body>This session followed an alternate scheduled training day.</Body> : null}
        {extraMuscles.length ? <Body>Off-plan muscle groups trained: {extraMuscles.join(", ")}.</Body> : null}
        {workout.scheduleChanges.map((change) => <Body key={change}>{change}</Body>)}
      </Panel>

      {summaries.map(({ entry, catalogExercise, guidance, scored }, index) => (
        <Panel key={entry.id}>
          <View style={styles.exerciseHeader}>
            <View style={styles.exerciseTitle}>
              {scored?.newBest ? <CheckCircle2 size={20} color={palette.success} /> : <Dumbbell size={20} color={palette.accent} />}
              <SectionTitle>{catalogExercise?.name ?? `Exercise ${entry.exerciseId ?? "unknown"}`}</SectionTitle>
            </View>
            {guidance ? <Label>{guidedCategoryLabels[guidance.category]}</Label> : null}
          </View>
          <Body style={styles.setsText}>{formatSets(entry, unitSystem, catalogExercise)}</Body>
          {entry.machineProfileId ? <Label>{machineProfiles.find((profile) => profile.id === entry.machineProfileId)?.label ?? "Recorded machine"}</Label> : null}
          {guidance?.messages.length ? <View><Label>{workoutReferences?.some((reference) => reference.sessionId === entry.id && reference.prescription) ? "Recorded target comparison" : "Guidance at completion"}</Label>{guidance.messages.map((message) => <Body key={message}>{message}</Body>)}</View> : null}
          {scored ? <PerformanceLine result={scored} unitSystem={unitSystem} /> : null}
          {index < summaries.length - 1 ? null : <Body style={styles.finalEncouragement}>{celebrated ? "Carry that progress into the next session." : "One more rep next time is still progress."}</Body>}
        </Panel>
      ))}

      <View style={styles.actions}>
        <Pressable onPress={() => navigation.navigate("Logs")} style={pressableFeedback(styles.secondaryButton)}>
          <ListChecks size={18} color={palette.ink} />
          <Body style={styles.secondaryText}>View logs</Body>
        </Pressable>
        <Pressable onPress={() => navigation.navigate("Home")} style={pressableFeedback(styles.primaryButton)}>
          <Body style={styles.primaryText}>Done</Body>
          <ArrowRight size={18} color={palette.onAction} />
        </Pressable>
      </View>
    </Screen>
  );
}

function CelebrationPieces({ values }: { values: Animated.Value[] }) {
  const { palette, styles } = useStyles();
  return (
    <View pointerEvents="none" style={styles.confettiLayer}>
      {values.map((value, index) => (
        <Animated.View
          key={celebrationColors[index]}
          style={[styles.confetti, {
            left: `${10 + (index * 15)}%`,
            backgroundColor: celebrationColors[index],
            opacity: value.interpolate({ inputRange: [0, 0.75, 1], outputRange: [0, 1, 0] }),
            transform: [
              { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [30, -54 - (index % 2) * 18] }) },
              { rotate: value.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${index % 2 ? -150 : 170}deg`] }) }
            ]
          }]}
        />
      ))}
    </View>
  );
}


function Metric({ label, value }: { label: string; value: string }) {
  const { palette, styles } = useStyles();
  return (
    <View style={styles.metric}>
      <Label>{label}</Label>
      <SectionTitle>{value}</SectionTitle>
    </View>
  );
}

function PerformanceLine({ result, unitSystem }: { result: PerformanceResult; unitSystem: UnitSystem }) {
  const { palette, styles } = useStyles();
  const { kind } = result.verdict;
  const tone = kind === "new_best" || kind === "improved" ? styles.achievedText : kind === "under" ? styles.softText : undefined;
  return <View style={styles.performanceResult}>
    <Body style={tone}>Growth {result.current.performancePoints.toFixed(1)} · e1RM {formatWeight(result.current.estimated1RM, unitSystem)} · {verdictMessage(result.verdict)}</Body>
    {result.current.metricVersion ? <DetailsDisclosure title="Score method and baseline">
      <Body>{result.current.metricVersion === growthMetricVersion ? "First eligible baseline (v1)" : result.current.metricVersion}. Starting observation: {result.baselineDate ?? "unavailable"}.</Body>
      <Body>{verdictExplanation}</Body>
    </DetailsDisclosure> : null}
    {result.current.bodyWeightEstimate ? <Body>{bodyweightEvidenceMessage(result.current.bodyWeightEstimate, unitSystem)}</Body> : null}
  </View>;
}

type PerformanceResult = { current: ExerciseScorePoint; verdict: SessionVerdict; newBest: boolean; baselineDate: string | null };

function performanceForEntry(entry: ExerciseEntry, points: ExerciseScorePoint[]): PerformanceResult | null {
  const matching = points.filter((point) => point.exerciseId === entry.exerciseId);
  const current = matching.find((point) => point.sessionId === entry.id);
  if (!current) return null;
  const prior = matching.filter((point) => point.comparisonKey === current.comparisonKey && point.metricVersion === current.metricVersion
    && (point.date < current.date || (point.date === current.date && point.sessionId < current.sessionId)));
  const verdict = sessionVerdict(current, prior);
  return {
    current,
    verdict,
    newBest: verdict.newBest,
    baselineDate: matching.find((point) => point.sessionId === current.baselineSessionId && point.comparisonKey === current.comparisonKey)?.date ?? null
  };
}

function formatSets(entry: ExerciseEntry, unitSystem: UnitSystem, exercise?: Exercise) {
  const loadType = exercise ? getExerciseLoadType(exercise) : null;
  const loadLabel = loadType === "bodyweight_plus_load" ? "added " : loadType === "bodyweight_minus_assistance" ? "assistance " : "";
  return groupSetsForDisplay(entry.sets.map((set) => ({ reps: set.reps, weight: set.loadLb, isWarmup: set.isWarmup })), (load) => `${loadLabel}${formatWeight(load, unitSystem)}`)
    .map((group) => `${group.warmup ? "Warm-up " : ""}${group.load} × ${group.reps.join(" · ")}`).join(", ");
}

/** "215 × 8, 6 · 210 × 6": every counted set, warm-ups left out. */
function phoneSets(entry: ExerciseEntry, exercise: Exercise | undefined, unitSystem: UnitSystem) {
  return setsLine(entry.sets.map((set) => ({ weight: set.loadLb, reps: set.reps, isWarmup: set.isWarmup })), getExerciseLoadType(exercise ?? ""), unitSystem) || "Warm-ups only";
}

function formatDuration(startedAt: string | null, finishedAt: string | null) {
  if (!startedAt || !finishedAt || !Number.isFinite(Date.parse(startedAt)) || !Number.isFinite(Date.parse(finishedAt)) || Date.parse(finishedAt) < Date.parse(startedAt)) return "Unavailable";
  const minutes = Math.max(1, Math.round((new Date(finishedAt).getTime() - new Date(startedAt).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function formatVolume(value: number) {
  return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  setsText: { color: palette.ink, fontWeight: "600", fontVariant: ["tabular-nums"] },
  hero: {
    position: "relative",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: isIron ? hybridMetrics.radius : 12,
    padding: spacing.xl,
    overflow: "hidden"
  },
  heroIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xs
  },
  heroIconAchieved: {
    backgroundColor: palette.accentSoft
  },
  heroIconProgress: {
    backgroundColor: palette.accentSoft
  },
  heroMessage: {
    maxWidth: 510,
    textAlign: "center",
    color: palette.ink,
    fontWeight: "700"
  },
  confettiLayer: {
    ...StyleSheet.absoluteFillObject
  },
  confetti: {
    position: "absolute",
    top: 62,
    width: 8,
    height: 18,
    borderRadius: 3
  },
  metrics: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  metric: {
    flex: 1,
    minWidth: 126,
    gap: spacing.xs,
    backgroundColor: palette.surfaceAlt,
    padding: spacing.md,
    borderRadius: isIron ? hybridMetrics.radius : 8
  },
  exerciseHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  exerciseTitle: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm
  },
  achievedText: {
    color: palette.success,
    fontWeight: "800"
  },
  softText: {
    color: palette.muted
  },
  performanceResult: { gap: spacing.xs, paddingTop: spacing.xs },
  finalEncouragement: {
    color: palette.ink,
    fontWeight: "800"
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  secondaryButton: {
    flex: 1,
    minHeight: 48,
    minWidth: 140,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: isIron ? hybridMetrics.radius : 12,
    backgroundColor: palette.surfaceAlt
  },
  secondaryText: {
    color: palette.ink,
    fontWeight: "900"
  },
  primaryButton: {
    flex: 1,
    minHeight: 48,
    minWidth: 140,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: palette.action,
    borderRadius: isIron ? hybridMetrics.radius : 8
  },
  primaryText: {
    color: palette.onAction,
    fontWeight: "900"
  },
  ironHead: { gap: spacing.sm, paddingTop: spacing.sm },
  sheetTop: { paddingTop: spacing.xl },
  removedNote: { color: palette.muted, fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
  overline: { color: palette.muted, ...hybridType.callout, fontWeight: "600" },
  headline: { color: palette.ink, ...hybridType.title1 },
  recordCard: { backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, padding: spacing.lg, gap: spacing.xs },
  recordRow: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
  ironRecord: { color: palette.ink, ...hybridType.record, flexShrink: 1 },
  recordUnit: { color: palette.muted, ...hybridType.body },
  flexEnd: { flex: 1, alignItems: "flex-end", alignSelf: "center" },
  recordLine: { color: palette.muted, ...hybridType.callout, fontVariant: ["tabular-nums"] },
  statsCard: { flexDirection: "row", backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, paddingHorizontal: spacing.lg },
  ironStat: { flex: 1, gap: 2, paddingVertical: spacing.md },
  ironStatValue: { color: palette.ink, fontSize: 20, lineHeight: 25, fontWeight: "700", fontVariant: ["tabular-nums"] },
  statLabel: { color: palette.muted, ...hybridType.footnote },
  footnote: { color: palette.muted, ...hybridType.footnote, paddingHorizontal: 4 },
  recordName: { color: palette.accent, ...hybridType.callout, fontWeight: "600" },
  completePage: { flex: 1, backgroundColor: palette.background },
  completeBar: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: hybridMetrics.margin, paddingTop: spacing.md, paddingBottom: spacing.sm, backgroundColor: palette.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border },
  ironAction: { flex: 1 }
}));
