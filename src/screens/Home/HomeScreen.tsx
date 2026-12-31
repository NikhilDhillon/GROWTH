import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { Check, ChevronRight, Dumbbell, Pencil, Play, Timer, TrendingUp } from "lucide-react-native";

import { SheetModal } from "@/components/SheetModal";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { DetailsDisclosure } from "@/components/DetailsDisclosure";
import { Panel } from "@/components/Panel";
import { PlateGlyph } from "@/components/PlateGlyph";
import { Screen } from "@/components/Screen";
import { Body, Label, SectionTitle, Title } from "@/components/Text";
import { createActiveWorkout } from "@/constants/activeWorkout";
import { workoutRoute } from "@/navigation/appNavigation";
import { useOpenRoute } from "@/navigation/useOpenRoute";
import { useFitnessStore } from "@/store/useFitnessStore";
import { WorkoutTemplate } from "@/domain/types";
import type { ActiveWorkout, SplitMuscle, TrainingSplitDay } from "@/types";
import { projectTrainingPlan } from "@/domain/planning";
import { todaySplitDay } from "@/constants/activeWorkout";
import { workoutTemplates } from "@/constants/workoutTemplates";
import { SplitEditorSheet } from "@/screens/Home/SplitEditorSheet";
import { NutritionRow } from "@/screens/Nutrition/NutritionRow";
import { plannedTemplateExercises, templateWeekday } from "@/services/workouts/templateExercises";
import { slotsFromTemplate } from "@/services/workouts/workoutSlots";
import { dateToVancouverIso, formatCompactDate, formatShortDate } from "@/utils/date";
import { splitWasChosen } from "@/constants/trainingSplit";
import { dayName, nextTrainingDay, sameMuscles, scheduledDays, splitSessionDays } from "@/utils/schedule";
import { createThemedStyles } from "@/utils/themedStyles";
import { defaultFlowMode } from "@/constants/defaultFlowMode";
import { spacing } from "@/utils/theme";
import { pressableFeedback } from "@/utils/touch";
import { formatElapsedWorkoutTime } from "@/utils/workout";
import { keyboardDismissProps } from "@/utils/keyboard";
import { buildGuidedRecommendation } from "@/services/guidedWorkout/guidedWorkoutService";
import { estimatedMinutes, sinceLastWeek, weekSegments } from "@/screens/Home/ironHomeData";
import { GroupedList, ListRow, SectionHeader } from "@/components/GroupedList";
import { isLoggedSet } from "@/services/workouts/setCapture";
import { todaySentence } from "@/services/strength/answers";
import { getExerciseLoadType, isBodyweightLoadType } from "@/constants/exercises";
import { formatWeekdayShort } from "@/utils/date";
import { todayIso } from "@/utils/date";
import { formatBodyWeight, formatWeightInput, weightFromStorageUnit } from "@/utils/units";
import { iron, hybridMetrics, hybridType, isIron } from "@/utils/ironTheme";
import { finishedWorkoutTitle, workoutTitle } from "@/utils/workoutTitle";

/** Once per launch: Today opens a running workout's logger only the first time it sees one. */
let openedRunningWorkout = false;

export function HomeScreen() {
  const { palette, styles } = useStyles();
  const activeWorkout = useFitnessStore((state) => state.activeWorkout);
  const trainingSplit = useFitnessStore((state) => state.trainingSplit);
  const completedWorkouts = useFitnessStore((state) => state.completedGuidedWorkouts) ?? [];
  // Phones only announce a week the person chose; the built-in one is offered as a suggestion.
  const splitChosen = !isIron || splitWasChosen(trainingSplit, [activeWorkout?.workoutLabel, ...completedWorkouts.map((workout) => workout.workoutLabel)]);
  const splitDays = splitChosen ? trainingSplit.days : trainingSplit.days.map((day) => ({ ...day, muscles: [] }));
  const plannedTemplates = projectTrainingPlan(trainingSplit).templates;
  const today = todaySplitDay(splitDays);
  const todayTemplate = plannedTemplates.find((template) => template.id === `legacy-weekday:${today?.key}`) ?? null;
  const isRestDay = Boolean(today) && !today?.muscles.length;
  const nextDay = nextTrainingDay(splitDays, today?.key);
  // Offer the saved split's own sessions, today's (or the next one) first, so each keeps its weekday's exercise list.
  // The built-in workouts only stand in when the split has no training days.
  const splitOptions = splitSessionDays(splitDays, today?.key)
    .map((day) => ({ ...plannedTemplates.find((template) => template.id === `legacy-weekday:${day.key}`)!, label: day.muscles.join(" / ") }));
  const suggestedMuscles = today?.muscles.length ? today.muscles : nextDay?.muscles ?? [];
  const builtInSuggestion = workoutTemplates.find((template) => sameMuscles(template.muscles, suggestedMuscles)) ?? null;
  const suggestedTemplate = splitOptions[0] ?? builtInSuggestion;
  const workoutOptions = splitOptions.length ? splitOptions
    : builtInSuggestion ? [builtInSuggestion, ...workoutTemplates.filter((template) => template !== builtInSuggestion)] : workoutTemplates;
  /** "Sunday's session" for a split day; where a built-in workout falls in the schedule otherwise. */
  const optionDay = (option: WorkoutTemplate) => {
    const weekday = templateWeekday(option.id);
    return weekday ? `${dayName(weekday)}'s session` : scheduledDays(trainingSplit.days, option.muscles);
  };
  /** Split days can share muscles, so their spoken name carries the weekday too. */
  const optionName = (option: WorkoutTemplate) => templateWeekday(option.id) ? `${option.label}, ${optionDay(option)}` : option.label;
  const startActiveWorkout = useFitnessStore((state) => state.startActiveWorkout);
  const templateExercises = useFitnessStore((state) => state.templateExercises) ?? {};
  const exercises = useFitnessStore((state) => state.exercises);
  // A friend's exercise that is no longer shared drops out of the plan rather than showing unnamed.
  const plannedExercises = (muscles: readonly SplitMuscle[], templateId?: string) => plannedTemplateExercises(templateExercises, muscles, templateId)
    .filter((item) => exercises.some((exercise) => exercise.id === item.exerciseId));
  const todayPlanCount = today?.muscles.length ? plannedExercises(today.muscles, `legacy-weekday:${today.key}`).length : 0;
  const reloadSavedWorkoutDraft = useFitnessStore((state) => state.reloadSavedWorkoutDraft);
  const currentUser = useFitnessStore((state) => state.currentUser);
  const saveTrainingSplit = useFitnessStore((state) => state.saveTrainingSplit);
  const socialData = useFitnessStore((state) => state.socialData);
  const loadSocial = useFitnessStore((state) => state.loadSocial);
  const syncedFriendNames = socialData.friends
    .filter((friend) => friend.status === "accepted" && socialData.syncMemberIds?.includes(friend.id))
    .map((friend) => friend.name);
  const navigation = useNavigation<{ navigate: (route: string, params?: { checkInId?: number }) => void }>();
  const openRoute = useOpenRoute();
  const screenFocused = useIsFocused();
  const hasActiveWorkout = useFitnessStore((state) => Boolean(state.activeWorkout));
  const flowMode = useFitnessStore((state) => state.guidedWorkoutPreferences?.flowMode ?? defaultFlowMode);
  const [showWorkoutPicker, setShowWorkoutPicker] = useState(false);
  const [showSplitEditor, setShowSplitEditor] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const startingRef = useRef(false);
  const afterPicker = useRef<(() => void) | null>(null);
  const [startAttempt, setStartAttempt] = useState<{ accountId: string | number; optionId: string; workout: ActiveWorkout } | null>(null);
  const attemptRef = useRef<typeof startAttempt>(null);
  const accountRef = useRef(currentUser?.id);
  accountRef.current = currentUser?.id;
  const [clock, setClock] = useState(Date.now());
  const sessions = useFitnessStore((state) => state.sessions) ?? [];
  const sets = useFitnessStore((state) => state.sets) ?? [];
  const unitSystem = useFitnessStore((state) => state.unitSystem) ?? "lb";
  const guidedWorkoutPreferences = useFitnessStore((state) => state.guidedWorkoutPreferences);
  const bodyLogs = useFitnessStore((state) => state.bodyMeasurementLogs) ?? [];
  const bodyUnits = useFitnessStore((state) => state.bodyUnitPreferences);
  const exercisePoints = useFitnessStore((state) => state.exercisePoints) ?? [];

  // Phones: a workout already running when the app opens goes straight to the logger.
  useEffect(() => {
    if (!isIron || openedRunningWorkout || !hasActiveWorkout) return;
    openedRunningWorkout = true;
    openRoute(workoutRoute(flowMode, isIron));
  }, [hasActiveWorkout]);

  useEffect(() => {
    // Only while this screen shows: every screen visited stays mounted in the stack.
    // The iPhone's Resume button keeps its own clock, so the whole screen does not redraw each second.
    if (isIron || !hasActiveWorkout || !screenFocused) return;
    setClock(Date.now());
    const interval = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [hasActiveWorkout, screenFocused]);

  function openWorkout() {
    if (activeWorkout) {
      openRoute(workoutRoute(flowMode, isIron));
      return;
    }
    if (todayTemplate) {
      void startWorkout(todayTemplate);
      return;
    }
    setShowWorkoutPicker(true);
  }

  /**
   * iPhone: change screens only once the session sheet has gone. Opening the workout
   * while its Modal is still dismissing can leave this screen frozen on its last frame.
   */
  function closePickerThen(next: () => void) {
    setShowWorkoutPicker(false);
    afterPicker.current = next;
    // onDismiss should run it; this is the fallback if iOS never reports the dismissal.
    setTimeout(runAfterPicker, 600);
  }
  function runAfterPicker() {
    const next = afterPicker.current;
    afterPicker.current = null;
    next?.();
  }

  async function startWorkout(option: WorkoutTemplate, withPlan = true) {
    const pickerOpen = showWorkoutPicker;
    if (startingRef.current) return;
    const accountId = currentUser?.id;
    if (!accountId) return;
    const pending = attemptRef.current;
    if (pending && (pending.accountId !== accountId || pending.optionId !== option.id)) {
      setStartError("Retry the original start or review the saved draft before choosing a different template.");
      return;
    }
    const next = pending ?? { accountId, optionId: option.id, workout: createActiveWorkout({ key: option.id, label: option.label, muscles: option.muscles }, option.label, withPlan ? option.id : undefined,
      withPlan ? slotsFromTemplate(plannedExercises(option.muscles, option.id)) : []) };
    attemptRef.current = next;
    setStartAttempt(next);
    startingRef.current = true;
    setIsStarting(true);
    setStartError(null);
    try {
      await startActiveWorkout(next.workout);
      if (accountRef.current !== accountId) return;
      attemptRef.current = null;
      setStartAttempt(null);
      if (isIron && pickerOpen) closePickerThen(() => openRoute(workoutRoute(flowMode, isIron)));
      else {
        setShowWorkoutPicker(false);
        openRoute(workoutRoute(flowMode, isIron));
      }
    } catch (failure) {
      if (accountRef.current === accountId) setStartError(failure instanceof Error ? failure.message : "Could not start workout. Try again.");
    } finally {
      startingRef.current = false;
      setIsStarting(false);
    }
  }

  /** The "Empty workout": today's date and muscles, no planned exercises; add them as you go. */
  function startEmptyWorkout() {
    void startWorkout({ id: "empty", label: "Empty workout", muscles: today?.muscles.length ? today.muscles : nextDay?.muscles ?? [] } as unknown as WorkoutTemplate, false);
  }

  function openSplitEditor() {
    // Refresh who receives the split so the editor names the right friends.
    void loadSocial();
    setShowSplitEditor(true);
  }

  async function saveSplit(days: TrainingSplitDay[]) {
    await saveTrainingSplit(days);
    setShowSplitEditor(false);
  }

  async function reviewSavedDraft() {
    if (startingRef.current) return;
    const accountId = currentUser?.id;
    startingRef.current = true;
    setIsStarting(true);
    try {
      await reloadSavedWorkoutDraft();
      if (accountRef.current !== accountId) return;
      attemptRef.current = null;
      setStartAttempt(null);
      setShowWorkoutPicker(false);
      setStartError(null);
    } catch (failure) {
      if (accountRef.current === accountId) setStartError(failure instanceof Error ? failure.message : "Could not load the saved draft. Retry the original start.");
    } finally { startingRef.current = false; setIsStarting(false); }
  }

  if (isIron) {
    const todayDate = todayIso();
    const focusDay = isRestDay || !today?.muscles.length ? nextDay : today;
    const focusMuscles = focusDay?.muscles ?? [];
    const focusTemplateId = focusDay ? `legacy-weekday:${focusDay.key}` : undefined;
    const focusPlan = focusMuscles.length ? plannedExercises(focusMuscles, focusTemplateId) : [];
    const firstExercise = focusPlan[0] ? exercises.find((exercise) => exercise.id === focusPlan[0].exerciseId) : undefined;
    const recommendation = firstExercise && !activeWorkout ? buildGuidedRecommendation({ exercise: firstExercise, preferences: guidedWorkoutPreferences, sessions, sets, workoutDate: todayDate, draftWarmups: [false, false, false] }) : null;
    const target = recommendation?.targets.find((item) => item.priorWeight !== undefined && item.targetReps !== undefined && !item.increaseWeight);
    const display = (value: number) => Number(formatWeightInput(value, unitSystem));
    const lastSet = recommendation?.latest?.sets[0];
    const bodyweight = firstExercise ? isBodyweightLoadType(getExerciseLoadType(firstExercise)) : false;
    const sentence = activeWorkout ? null : firstExercise ? todaySentence({
      exerciseName: firstExercise.name, bodyweight,
      target: target ? { weight: display(target.priorWeight!), reps: target.targetReps! } : null,
      last: lastSet ? { weight: display(lastSet.weight), reps: lastSet.reps } : null
    }) : null;
    const plannedSets = focusPlan.reduce((total, item) => total + (item.sets ?? 3), 0);
    const footnote = focusPlan.length ? [`${focusPlan.length} ${focusPlan.length === 1 ? "exercise" : "exercises"}`, `about ${estimatedMinutes(plannedSets)} min`].join(" · ") : null;
    const hasSplit = splitDays.some((day) => day.muscles.length);
    // Today's finished workout, or today's quick entries: the day is done, so nothing asks to start it again.
    const finished = completedWorkouts.filter((workout) => workout.workoutDate === todayDate && workout.completedExercises.length)
      .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt))[0] ?? null;
    const todaySessions = sessions.filter((session) => session.workout_date === todayDate);
    const todaySessionIds = new Set(todaySessions.map((session) => session.id));
    const todaySets = sets.filter((set) => todaySessionIds.has(set.session_id) && !set.is_warmup);
    const state = activeWorkout ? "active" : todaySessions.length ? "done" : !hasSplit ? "open" : isRestDay ? "rest" : "planned";
    const plannedNames = focusPlan.map((item) => exercises.find((exercise) => exercise.id === item.exerciseId)?.name).filter((name): name is string => Boolean(name));
    const nextText = nextDay ? `${nextDay.muscles.join(" / ")} on ${dayName(nextDay.key)}` : null;
    const activeLift = activeWorkout ? exercises.find((exercise) => exercise.id === activeWorkout.currentExercise.exerciseId)?.name ?? null : null;
    const activeSets = activeWorkout ? [...activeWorkout.completedExercises, activeWorkout.currentExercise, ...activeWorkout.parkedExercises ?? []]
      .reduce((total, entry) => total + entry.sets.filter((set) => !set.isWarmup && isLoggedSet(set)).length, 0) : 0;
    const doneLifts = new Set(todaySets.map((set) => set.exercise_id));
    const doneMuscles = [...new Set([...doneLifts].flatMap((id) => exercises.find((exercise) => exercise.id === id)?.primary_muscle ?? []))];
    const overline = { active: "In progress", done: "Done today", open: "Today", rest: "Today", planned: "Today" }[state];
    const sessionName = state === "active" ? workoutTitle(activeWorkout!.workoutLabel, activeWorkout!.plannedMuscles)
      : state === "done" ? finished ? finishedWorkoutTitle(finished.workoutLabel, finished.plannedMuscles, doneMuscles) : doneLifts.size === 1 ? exercises.find((exercise) => doneLifts.has(exercise.id))?.name ?? "Logged" : `${doneLifts.size} exercises`
      : state === "rest" ? "Rest day" : state === "open" ? "Ready when you are" : focusMuscles.join(" / ");
    const stateText = state === "active" ? [activeLift, `${activeSets} ${activeSets === 1 ? "set" : "sets"} logged`].filter(Boolean).join(" · ")
      : state === "done" ? [`${todaySets.length} ${todaySets.length === 1 ? "set" : "sets"}`, `${doneLifts.size} ${doneLifts.size === 1 ? "exercise" : "exercises"}`].join(", ") + (nextText ? `. Next: ${nextText}.` : ".")
      : state === "rest" ? nextText ? `Next: ${nextText}.` : null
      : state === "open" ? "Start with an empty workout and add exercises as you go." : null;
    const trainedDates = new Set(sessions.map((session) => session.workout_date));
    const week = weekSegments(splitDays, trainedDates, todayDate);
    const highlights = sinceLastWeek(exercisePoints, todayDate);
    const weighIn = bodyLogs.filter((log) => log.weight != null && log.logged_date <= todayDate).sort((a, b) => b.logged_date.localeCompare(a.logged_date))[0];
    const weighInText = weighIn?.weight == null ? "No weigh-in yet"
      : `${formatBodyWeight(weighIn.weight, bodyUnits?.weight ?? "lb")} ${weighIn.logged_date === todayDate ? "today" : `on ${formatCompactDate(weighIn.logged_date)}`}`;
    const firstLaunch = !sessions.length && !activeWorkout;
    const sheet = (
      <SheetModal visible={showWorkoutPicker} transparent animationType="none" statusBarTranslucent onRequestClose={() => setShowWorkoutPicker(false)} onDismiss={runAfterPicker}>
        <BottomSheet title="Choose a workout" closeLabel="Close" disabled={isStarting} onClose={() => setShowWorkoutPicker(false)}>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={styles.sheetList} {...keyboardDismissProps}>
            <Body style={styles.sheetOverline}>{splitOptions.length ? "Your split" : "Ready-made"}</Body>
            <GroupedList>
              {workoutOptions.map((option) => {
                const names = plannedExercises(option.muscles, option.id).map((item) => exercises.find((exercise) => exercise.id === item.exerciseId)?.name).filter(Boolean);
                const upNext = splitChosen && option === suggestedTemplate;
                return <ListRow key={option.id} title={startAttempt?.optionId === option.id ? `Retry ${option.label}` : option.label}
                  subtitle={templateWeekday(option.id) ? [optionDay(option), ...names].join(" · ") : names.length ? names.join(" · ") : splitChosen ? optionDay(option) : null}
                  value={upNext ? today?.muscles.length ? "Today" : "Up next" : null} valueTone="accent"
                  accessibilityLabel={`Start ${optionName(option)}${upNext ? today?.muscles.length ? ", today" : ", up next" : ""}`}
                  onPress={isStarting || Boolean(startAttempt && startAttempt.optionId !== option.id) ? undefined : () => void startWorkout(option)} chevron />;
              })}
            </GroupedList>
            <Body style={styles.sheetOverline}>Without a plan</Body>
            <GroupedList>
              <ListRow title="Empty workout" subtitle="Add exercises as you go" onPress={isStarting ? undefined : startEmptyWorkout} chevron />
              <ListRow title="Log one exercise" subtitle="For something you've already done" onPress={isStarting ? undefined : () => closePickerThen(() => navigation.navigate("Log"))} chevron />
            </GroupedList>
            {startError ? <Body accessibilityRole="alert" style={styles.ironError}>{startError}</Body> : null}
            {startAttempt && startError ? <GroupedList><ListRow title="Review saved workout draft" onPress={isStarting ? undefined : () => void reviewSavedDraft()} /></GroupedList> : null}
          </ScrollView>
        </BottomSheet>
      </SheetModal>
    );
    const splitSheet = (
      <SheetModal visible={showSplitEditor} transparent animationType="none" statusBarTranslucent onRequestClose={() => setShowSplitEditor(false)}>
        {showSplitEditor ? <SplitEditorSheet days={trainingSplit.days} suggested={!splitChosen} todayKey={today?.key} syncedFriendNames={syncedFriendNames} onSave={saveSplit} onClose={() => setShowSplitEditor(false)} /> : null}
      </SheetModal>
    );
    if (firstLaunch) {
      return (
        <Screen>
          <View style={styles.hybridCard}>
            <View style={styles.ironEmpty}>
              <PlateGlyph size={44} />
              <Body accessibilityRole="header" style={styles.cardTitle}>Start your first workout</Body>
              <Body style={styles.ironEmptyText}>Pick an exercise and log your sets. Next time, GROWTH remembers what you lifted and suggests what to aim for.</Body>
            </View>
            <Button label="Start a workout" variant="primary" size="lg" fullWidth disabled={isStarting} loading={isStarting} onPress={startEmptyWorkout} />
            {startError ? <Body accessibilityRole="alert" style={styles.ironError}>{startError}</Body> : null}
          </View>
          <SectionHeader title="If you'd like" />
          <GroupedList>
            <ListRow title="Plan your week" subtitle="Choose what you train on which days" onPress={openSplitEditor} />
            <ListRow title="Import a backup" subtitle="Bring workouts you've already logged" onPress={() => navigation.navigate("SettingsDetail", { section: "data" } as never)} />
          </GroupedList>
          <GroupedList><NutritionRow inList /></GroupedList>
          {splitSheet}
          {sheet}
        </Screen>
      );
    }
    return (
      <Screen>
        <View style={styles.hybridCard}>
          <Body style={[styles.cardOverline, state === "active" && styles.cardOverlineLive]}>{overline}</Body>
          <Body accessibilityRole="header" numberOfLines={2} style={styles.cardTitle}>{sessionName}</Body>
          {stateText ? <Body style={styles.coach}>{stateText}</Body> : null}
          {state === "planned" && sentence ? <Body style={styles.coach}>{sentence}</Body> : null}
          {state === "planned" && plannedNames.length > 1 ? <Body numberOfLines={3} style={styles.ironDetail}>{plannedNames.join(", ")}</Body> : null}
          {state === "planned" ? <Body style={styles.ironDetail}>{footnote || "You'll pick your exercises when you start. GROWTH keeps the list for next time."}</Body> : null}
          <View style={styles.ironActions}>
            {state === "active" ? <ResumeButton startedAt={activeWorkout!.startedAt} disabled={isStarting} loading={isStarting} onPress={openWorkout} />
              : state === "planned" ? <Button label="Start Workout" icon={Play} variant="primary" size="lg" fullWidth disabled={isStarting} loading={isStarting} onPress={openWorkout} />
              : state === "open" ? <Button label="Start a workout" icon={Play} variant="primary" size="lg" fullWidth disabled={isStarting} loading={isStarting} onPress={startEmptyWorkout} />
              : state === "done" ? <Button label="See how it went" size="lg" fullWidth onPress={() => finished?.workoutId ? navigation.navigate("WorkoutSummary", { workoutId: finished.workoutId } as never) : navigation.navigate("Logs")} />
              : <Button label="Train anyway" size="lg" fullWidth disabled={isStarting} loading={isStarting} onPress={() => setShowWorkoutPicker(true)} />}
            {state === "planned" || state === "open" || state === "done" ? <Pressable accessibilityRole="button" disabled={isStarting} onPress={() => setShowWorkoutPicker(true)} style={pressableFeedback(styles.textButton)}>
              <Body style={styles.textButtonText}>{state === "done" ? "Start another workout" : state === "open" ? "More ways to start" : "Choose a different workout"}</Body>
            </Pressable> : null}
            {startError ? <Body accessibilityRole="alert" style={styles.ironError}>{startError}</Body> : null}
            {startAttempt && startError ? <Button label="Review saved workout draft" fullWidth disabled={isStarting} onPress={() => void reviewSavedDraft()} /> : null}
          </View>
        </View>
        <SectionHeader title="This week" action={hasSplit ? "Edit split" : "Plan your week"} actionLabel={hasSplit ? "Edit weekly split" : "Plan your week"} onAction={openSplitEditor} />
        <View style={styles.weekRow} accessible accessibilityLabel={`This week. ${week.map((day) => `${dayName(day.key)} ${day.state === "trained" ? "trained" : day.planned ? "planned" : "rest"}${day.date === todayDate ? ", today" : ""}`).join(". ")}`}>
          {week.map((day) => (
            <View key={day.key} style={styles.weekCol}>
              <Body style={[styles.weekLetter, day.date === todayDate && styles.weekLetterToday]}>{day.label.slice(0, 1)}</Body>
              <View style={[styles.weekDot, day.state === "trained" ? styles.weekTrained : day.date === todayDate ? styles.weekToday : day.planned && day.date > todayDate ? styles.weekPlanned : null]}>
                {day.state === "trained" ? <Check size={16} color={palette.onAction} strokeWidth={3} />
                  : <Body maxFontSizeMultiplier={1.3} style={[styles.weekDate, day.date === todayDate && styles.weekDateToday, day.planned && day.date !== todayDate && styles.weekDatePlanned]}>{Number(day.date.slice(8, 10))}</Body>}
              </View>
            </View>
          ))}
        </View>
        {hasSplit ? <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.weekKey}>
          <View style={[styles.weekKeyDot, styles.weekTrained]} /><Body style={styles.ironDetail}>Trained</Body>
          <View style={[styles.weekKeyDot, styles.weekPlanned]} /><Body style={styles.ironDetail}>Planned</Body>
        </View> : null}
        {highlights.length ? <>
          <SectionHeader title="Recent wins" />
          <GroupedList>
            {highlights.map((item) => (
              <ListRow key={item.exerciseId} title={item.name}
                subtitle={`${item.kind === "new_best" ? "New record" : "Better than your recent sessions"} · ${item.date === todayDate ? "today" : formatWeekdayShort(item.date)}`}
                value={item.kind === "new_best" ? `${Math.round(weightFromStorageUnit(item.e1RM, unitSystem))} ${unitSystem} est. max` : null} valueTone="ink"
                leading={item.kind === "new_best" ? <PlateGlyph size={20} /> : <TrendingUp size={20} color={palette.accent} strokeWidth={2.4} />}
                onPress={() => navigation.navigate("ProgressDetail", { tab: "strength", exerciseId: item.exerciseId } as never)} />
            ))}
          </GroupedList>
        </> : null}
        <SectionHeader title="Body and food" />
        <GroupedList>
          <ListRow title="Bodyweight" subtitle={weighInText}
            trailing={<Pressable accessibilityRole="button" accessibilityLabel="Body check-in" onPress={() => navigation.navigate("BodyCheckIn", { checkInId: undefined })} hitSlop={{ top: 6, bottom: 6 }} style={pressableFeedback(styles.checkIn)}>
              <Body maxFontSizeMultiplier={1.5} style={styles.checkInText}>Weigh in</Body>
            </Pressable>} />
          <NutritionRow inList />
        </GroupedList>
        {splitSheet}
        {sheet}
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.intro}>
        <Label>{new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</Label>
        <Title>Let’s make progress.</Title>
      </View>

      <Panel style={styles.heroPanel}>
        <View style={styles.headerRow}>
          <View style={styles.headerCopy}>
            <Label>{activeWorkout ? "In progress" : isRestDay ? "Today" : "Your next session"}</Label>
            <Title style={styles.heroTitle}>{activeWorkout ? activeWorkout.workoutLabel ?? activeWorkout.plannedMuscles.join(" / ") : today?.muscles.length ? today.muscles.join(" / ") : isRestDay ? "Rest day" : "Ready when you are"}</Title>
            <Body>{activeWorkout ? `${formatElapsedWorkoutTime(activeWorkout.startedAt, clock)} elapsed` : today?.muscles.length ? `${today.label} · ${todayPlanCount ? `${todayPlanCount} ${todayPlanCount === 1 ? "exercise" : "exercises"} planned` : "Saved schedule"}` : isRestDay && nextDay ? `Recover today. Next up: ${dayName(nextDay.key)} · ${nextDay.muscles.join(" / ")}` : "Choose a workout to get started"}</Body>
          </View>
          <View style={styles.heroIcon}>{activeWorkout ? <Timer size={26} color={palette.accent} /> : <Dumbbell size={26} color={palette.accent} />}</View>
        </View>
        <Pressable accessibilityRole="button" onPress={openWorkout} style={pressableFeedback(styles.startButton)}>
          <Body style={styles.startText}>{activeWorkout ? "Resume workout" : isRestDay ? "Train anyway" : "Start workout"}</Body>
          <ChevronRight size={21} color={palette.surface} />
        </Pressable>
        {!activeWorkout && todayTemplate ? <Pressable accessibilityRole="button" disabled={isStarting} onPress={() => setShowWorkoutPicker(true)} style={pressableFeedback(styles.chooseWorkoutButton)}><Body style={styles.chooseWorkoutText}>Choose another workout</Body></Pressable> : null}
        {startError ? <Body accessibilityRole="alert">{startError}</Body> : null}
        {startAttempt && startError ? <Pressable accessibilityRole="button" disabled={isStarting} onPress={() => void reviewSavedDraft()} style={pressableFeedback(styles.bodyButton)}><Body style={styles.optionTitle}>Review saved workout draft</Body></Pressable> : null}
      </Panel>

      <View style={styles.shortcuts}>
        <Pressable accessibilityRole="button" accessibilityLabel="Record body check-in" onPress={() => navigation.navigate("BodyCheckIn", { checkInId: undefined })} style={pressableFeedback(styles.shortcut)}>
          <View style={styles.shortcutIcon}><Body style={styles.shortcutGlyph}>＋</Body></View>
          <SectionTitle>Check-in</SectionTitle>
          <Body>Weight &amp; measurements</Body>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Open Progress" onPress={() => navigation.navigate("Progress")} style={pressableFeedback(styles.shortcut)}>
          <View style={styles.shortcutIcon}><Body style={styles.shortcutGlyph}>↗</Body></View>
          <SectionTitle>Progress</SectionTitle>
          <Body>Your growth at a glance</Body>
        </Pressable>
      </View>
      <NutritionRow />

      <Panel>
        <View style={styles.headerRow}>
          <View style={styles.headerCopy}>
            <SectionTitle>This week</SectionTitle>
            <Body>{trainingSplit.days.filter((day) => day.muscles.length).length} training days{syncedFriendNames.length ? ` · Shared with ${syncedFriendNames.length === 1 ? syncedFriendNames[0] : `${syncedFriendNames.length} friends`}` : ""}</Body>
            {trainingSplit.updated_at && trainingSplit.updated_by ? <Body style={styles.updatedText}>Updated {formatShortDate(dateToVancouverIso(new Date(trainingSplit.updated_at)))} by {trainingSplit.updated_by}</Body> : null}
          </View>
          <Button label="Edit" size="sm" icon={Pencil} accessibilityLabel="Edit weekly split" onPress={openSplitEditor} />
        </View>
        <View style={styles.week}>
          {trainingSplit.days.map((day) => <View key={day.key} style={[styles.weekDay, day.key === today?.key && styles.today]}>
            <Label style={day.key === today?.key ? styles.todayText : undefined}>{day.label.slice(0, 1)}</Label>
            <View style={[styles.dayDot, day.muscles.length ? styles.trainingDot : null, day.key === today?.key ? styles.todayDot : null]} />
          </View>)}
        </View>
        <DetailsDisclosure title="View weekly schedule">
          {trainingSplit.days.map((day) => <View key={day.key} style={styles.previewRow}><Body style={styles.previewTitle}>{day.label}</Body><Body style={styles.scheduleMuscles}>{day.muscles.length ? day.muscles.join(" / ") : "Rest"}</Body></View>)}
        </DetailsDisclosure>
      </Panel>
      <Pressable accessibilityRole="button" onPress={() => navigation.navigate("Logs")} style={pressableFeedback(styles.historyLink)}><Body style={styles.optionTitle}>Workout history</Body><ChevronRight size={18} color={palette.accent} /></Pressable>

      <Modal visible={showSplitEditor} transparent animationType="none" statusBarTranslucent onRequestClose={() => setShowSplitEditor(false)}>
        {showSplitEditor ? (
          <SplitEditorSheet
            days={trainingSplit.days}
            todayKey={today?.key}
            syncedFriendNames={syncedFriendNames}
            onSave={saveSplit}
            onClose={() => setShowSplitEditor(false)}
          />
        ) : null}
      </Modal>

      <Modal visible={showWorkoutPicker} transparent animationType="none" statusBarTranslucent onRequestClose={() => setShowWorkoutPicker(false)}>
        <BottomSheet eyebrow="Start workout" title="What are you training?" closeLabel="Close workout picker" disabled={isStarting} onClose={() => setShowWorkoutPicker(false)}>
          <ScrollView contentContainerStyle={styles.workoutList} style={{ flexShrink: 1 }} {...keyboardDismissProps}>
            {workoutOptions.map((option) => (
              <Pressable
                key={option.id}
                accessibilityRole="button"
                accessibilityLabel={`Start ${optionName(option)}`}
                disabled={isStarting || Boolean(startAttempt && startAttempt.optionId !== option.id)}
                onPress={() => void startWorkout(option)}
                style={pressableFeedback(styles.workoutOption)}
              >
                <View style={styles.optionCopy}>
                  <Body style={styles.optionTitle}>{startAttempt?.optionId === option.id ? `Retry ${option.label}` : option.label}</Body>
                  <Body style={styles.optionMeta}>{optionDay(option)}</Body>
                </View>
                {option === suggestedTemplate ? <View style={styles.optionTag}><Body style={styles.optionTagText}>{today?.muscles.length ? "Today" : "Up next"}</Body></View> : null}
                <ChevronRight size={20} color={palette.muted} />
              </Pressable>
            ))}
            {startError ? <Body accessibilityRole="alert">{startError}</Body> : null}
            {startAttempt && startError ? <><Body>Retry preserves the original workout identity. Review the saved draft before choosing another template.</Body><Pressable accessibilityRole="button" disabled={isStarting} onPress={() => void reviewSavedDraft()} style={pressableFeedback(styles.bodyButton)}><Body style={styles.optionTitle}>Review saved workout draft</Body></Pressable></> : null}
          </ScrollView>
        </BottomSheet>
      </Modal>
    </Screen>
  );
}

/** iPhone: "Resume · 12:34", ticking each second while Home shows, without redrawing the rest of Home. */
function ResumeButton({ startedAt, disabled, loading, onPress }: { startedAt: string; disabled: boolean; loading: boolean; onPress: () => void }) {
  const focused = useIsFocused();
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    if (!focused) return;
    setClock(Date.now());
    const interval = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [focused]);
  return <Button label={`Resume · ${formatElapsedWorkoutTime(startedAt, clock).replace(/^00:/, "")}`} variant="primary" size="lg" fullWidth disabled={disabled} loading={loading} onPress={onPress} />;
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  intro: { gap: spacing.sm, paddingVertical: spacing.sm },
  heroPanel: { gap: spacing.xl, borderColor: palette.accentSoft, backgroundColor: palette.surface },
  heroTitle: { fontSize: 27, marginTop: spacing.sm },
  heroIcon: { width: 52, height: 52, backgroundColor: palette.accentSoft, borderRadius: isIron ? hybridMetrics.radius : 16, alignItems: "center", justifyContent: "center" },
  shortcuts: { flexDirection: "row", gap: spacing.md },
  shortcut: { flex: 1, minWidth: 0, borderRadius: isIron ? hybridMetrics.radius : 18, borderWidth: 1, borderColor: palette.border, padding: spacing.lg, backgroundColor: palette.surface, gap: spacing.sm },
  shortcutIcon: { width: 36, height: 36, borderRadius: isIron ? hybridMetrics.radius : 12, backgroundColor: palette.accentSoft, alignItems: "center", justifyContent: "center", marginBottom: spacing.sm },
  shortcutGlyph: { fontSize: 24, lineHeight: 28, color: palette.accent },
  week: { flexDirection: "row", gap: spacing.xs, justifyContent: "space-between" },
  weekDay: { flex: 1, minWidth: 0, minHeight: 60, alignItems: "center", justifyContent: "center", gap: spacing.md, borderRadius: isIron ? hybridMetrics.radius : 12 },
  today: { backgroundColor: palette.accent },
  todayText: { color: palette.surface },
  dayDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.border },
  trainingDot: { backgroundColor: palette.accent },
  todayDot: { backgroundColor: palette.surface },
  scheduleMuscles: { flex: 1, textAlign: "right" },
  updatedText: { fontSize: 12 },
  historyLink: { flexDirection: "row", minHeight: 48, alignItems: "center", justifyContent: "center", gap: spacing.sm },
  bodyButton: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: palette.border, borderRadius: isIron ? hybridMetrics.radius : 8 },
  headerRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.md },
  headerCopy: { flex: 1, gap: spacing.xs },
  startButton: {
    minHeight: 52,
    borderRadius: isIron ? hybridMetrics.radius : 14,
    backgroundColor: palette.accent,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg
  },
  startText: { color: palette.onAction, fontWeight: "900", fontSize: 16 },
  chooseWorkoutButton: { minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.md },
  chooseWorkoutText: { color: palette.accent, fontWeight: "800" },
    previewRow: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.sm },
  previewTitle: { color: palette.ink, fontWeight: "900" },
  workoutList: { gap: spacing.sm, paddingHorizontal: spacing.sm, paddingTop: spacing.xs },
  workoutOption: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: isIron ? hybridMetrics.radius : 14, backgroundColor: palette.surfaceAlt },
  optionCopy: { flex: 1, minWidth: 0, gap: 2 },
  optionMeta: { color: palette.muted, fontSize: 13 },
  optionTag: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: 999, backgroundColor: palette.action, ...iron({ borderRadius: hybridMetrics.chipRadius }) },
  optionTagText: { color: palette.onAction, fontSize: 12, fontWeight: "800", ...iron({ ...hybridType.label, fontSize: 12 }) },
  ironIntro: { gap: spacing.xs, paddingTop: spacing.sm },
  hybridCard: { backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, padding: spacing.lg, gap: spacing.sm },
  cardOverline: { color: palette.muted, ...hybridType.callout, fontWeight: "600" },
  cardOverlineLive: { color: palette.accent },
  weekPlanned: { backgroundColor: "transparent", borderWidth: 1.5, borderColor: palette.muted },
  weekDatePlanned: { color: palette.ink },
  weekDateToday: { color: palette.accent },
  weekKey: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4, marginTop: -spacing.sm },
  weekKeyDot: { width: 12, height: 12, borderRadius: 6, marginLeft: spacing.sm },
  cardTitle: { color: palette.ink, ...hybridType.title1 },
  coach: { color: palette.ink, ...hybridType.body },
  textButton: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  textButtonText: { color: palette.accent, ...hybridType.body },
  weekRow: { flexDirection: "row", justifyContent: "space-between", backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  weekCol: { alignItems: "center", gap: 6, flex: 1 },
  weekLetter: { color: palette.muted, ...hybridType.footnote, fontWeight: "600" },
  weekLetterToday: { color: palette.accent },
  weekDot: { width: 34, height: 34, borderRadius: 17, backgroundColor: palette.surfaceAlt, alignItems: "center", justifyContent: "center" },
  weekTrained: { backgroundColor: palette.accent },
  weekToday: { backgroundColor: "transparent", borderWidth: 2, borderColor: palette.accent },
  weekDate: { color: palette.muted, ...hybridType.footnote, fontWeight: "600", fontVariant: ["tabular-nums"] },
  checkIn: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: palette.accentSoft, alignItems: "center", justifyContent: "center" },
  checkInText: { color: palette.accent, ...hybridType.callout, fontWeight: "600" },
  sheetList: { gap: spacing.sm, paddingBottom: spacing.lg },
  sheetOverline: { color: palette.muted, ...hybridType.callout, fontWeight: "600", paddingHorizontal: 4, marginTop: spacing.sm },
  ironDetail: { color: palette.muted, ...hybridType.footnote },
  ironActions: { gap: spacing.xs },
  ironError: { color: palette.danger, ...hybridType.footnote },
  ironWeek: { gap: spacing.sm },
  ironWeekBar: { flexDirection: "row", gap: 4 },
  ironWeekSegment: { flex: 1, height: 6, backgroundColor: palette.surfaceAlt },
  ironTrained: { backgroundColor: palette.action },
  ironToday: { backgroundColor: palette.ink },
  ironWeekCaption: { flexDirection: "row", justifyContent: "space-between" },
  ironTodayLabel: { color: palette.ink },
  ironRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: palette.border },
  ironRowTitle: { color: palette.ink, ...hybridType.headline },
  ironRowBody: { color: palette.ink, ...hybridType.body },
  ironRowValue: { color: palette.ink, ...hybridType.setValue, fontSize: 18, lineHeight: 22 },
  ironDivider: { height: spacing.lg },
  ironEmpty: { alignItems: "center", gap: spacing.lg, paddingVertical: spacing.xl },
  ironEmptyText: { color: palette.muted, ...hybridType.body, textAlign: "center", maxWidth: 300 },
  optionTitle: { color: palette.ink, fontWeight: "900" },
}));
