import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { ChevronRight, Dumbbell, Flag, Pencil, Timer } from "lucide-react-native";
import Svg, { Path } from "react-native-svg";

import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { DetailsDisclosure } from "@/components/DetailsDisclosure";
import { Panel } from "@/components/Panel";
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
import { plannedTemplateExercises, templateWeekday } from "@/services/workouts/templateExercises";
import { slotsFromTemplate } from "@/services/workouts/workoutSlots";
import { dateToVancouverIso, formatShortDate } from "@/utils/date";
import { dayName, nextTrainingDay, sameMuscles, scheduledDays, splitSessionDays } from "@/utils/schedule";
import { createThemedStyles } from "@/utils/themedStyles";
import { defaultFlowMode } from "@/constants/defaultFlowMode";
import { spacing } from "@/utils/theme";
import { pressableFeedback } from "@/utils/touch";
import { formatElapsedWorkoutTime } from "@/utils/workout";
import { keyboardDismissProps } from "@/utils/keyboard";
import { LogoMark } from "@/components/LogoMark";
import { buildGuidedRecommendation } from "@/services/guidedWorkout/guidedWorkoutService";
import { bestE1RM, mainLifts, sparkPath, trainingDayPosition, weekSegments } from "@/screens/Home/ironHomeData";
import { todayIso } from "@/utils/date";
import { formatBodyWeight, formatWeightInput } from "@/utils/units";
import { iron, ironFont, ironMetrics, ironNumberScaleCap, ironOr, ironType, isIron } from "@/utils/ironTheme";

export function HomeScreen() {
  const { palette, styles } = useStyles();
  const activeWorkout = useFitnessStore((state) => state.activeWorkout);
  const trainingSplit = useFitnessStore((state) => state.trainingSplit);
  const plannedTemplates = projectTrainingPlan(trainingSplit).templates;
  const today = todaySplitDay(trainingSplit.days);
  const todayTemplate = plannedTemplates.find((template) => template.id === `legacy-weekday:${today?.key}`) ?? null;
  const isRestDay = Boolean(today) && !today?.muscles.length;
  const nextDay = nextTrainingDay(trainingSplit.days, today?.key);
  // Offer the saved split's own sessions, today's (or the next one) first, so each keeps its weekday's exercise list.
  // The built-in workouts only stand in when the split has no training days.
  const splitOptions = splitSessionDays(trainingSplit.days, today?.key)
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
  const exercisePoints = useFitnessStore((state) => state.exercisePoints) ?? [];
  const unitSystem = useFitnessStore((state) => state.unitSystem) ?? "lb";
  const guidedWorkoutPreferences = useFitnessStore((state) => state.guidedWorkoutPreferences);
  const bodyLogs = useFitnessStore((state) => state.bodyMeasurementLogs) ?? [];
  const bodyUnits = useFitnessStore((state) => state.bodyUnitPreferences);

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
      openRoute(workoutRoute(flowMode));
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
      if (isIron && pickerOpen) closePickerThen(() => openRoute(workoutRoute(flowMode)));
      else {
        setShowWorkoutPicker(false);
        openRoute(workoutRoute(flowMode));
      }
    } catch (failure) {
      if (accountRef.current === accountId) setStartError(failure instanceof Error ? failure.message : "Could not start workout. Try again.");
    } finally {
      startingRef.current = false;
      setIsStarting(false);
    }
  }

  /** Iron's "Empty workout": today's date and muscles, no planned exercises; add them as you go. */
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
    const position = trainingDayPosition(trainingSplit.days, today?.key);
    const kicker = [new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }), position ? `Day ${position.day} of ${position.of}` : null].filter(Boolean).join(" · ");
    const title = activeWorkout ? activeWorkout.workoutLabel ?? activeWorkout.plannedMuscles.join(" / ")
      : isRestDay ? "Rest day" : todayTemplate?.label ?? (today?.muscles.length ? today.muscles.join(" / ") : "Train");
    const focusMuscles = isRestDay ? nextDay?.muscles ?? [] : today?.muscles ?? [];
    const focusTemplateId = isRestDay ? nextDay ? `legacy-weekday:${nextDay.key}` : undefined : today ? `legacy-weekday:${today.key}` : undefined;
    const firstPlanned = focusMuscles.length ? plannedExercises(focusMuscles, focusTemplateId)[0] : undefined;
    const firstExercise = firstPlanned ? exercises.find((exercise) => exercise.id === firstPlanned.exerciseId) : undefined;
    const best = firstExercise ? bestE1RM(exercisePoints, firstExercise.id) : null;
    const recommendation = firstExercise && !isRestDay ? buildGuidedRecommendation({ exercise: firstExercise, preferences: guidedWorkoutPreferences, sessions, sets, workoutDate: todayDate, draftWarmups: [false, false, false] }) : null;
    const target = recommendation?.targets[0];
    const lastSet = recommendation?.latest?.sets.find((set) => !set.is_warmup);
    const load = (value: number) => formatWeightInput(value, unitSystem);
    const targetLine = [target?.priorWeight !== undefined && target.targetReps ? `Target ${load(target.priorWeight)} × ${target.targetReps}` : null,
      lastSet ? `last time ${load(lastSet.weight)} × ${lastSet.reps}` : null].filter(Boolean).join(" · ");
    const trainedDates = new Set(sessions.map((session) => session.workout_date));
    const week = weekSegments(trainingSplit.days, trainedDates, todayDate);
    const lifts = mainLifts(exercisePoints, todayDate);
    const planned = week.filter((day) => trainingSplit.days.find((item) => item.key === day.key)?.muscles.length).length;
    const trained = week.filter((day) => day.state === "trained").length;
    const weighIn = bodyLogs.filter((log) => log.weight != null && log.logged_date <= todayDate).sort((a, b) => b.logged_date.localeCompare(a.logged_date))[0];
    const firstLaunch = !sessions.length && !activeWorkout;
    const startLabel = isRestDay ? "Train anyway" : "Start session";
    const sheet = (
      <Modal visible={showWorkoutPicker} transparent animationType="none" statusBarTranslucent onRequestClose={() => setShowWorkoutPicker(false)} onDismiss={runAfterPicker}>
        <BottomSheet title="Choose session" closeLabel="Close session picker" disabled={isStarting} onClose={() => setShowWorkoutPicker(false)}>
          <ScrollView style={{ flexShrink: 1 }} {...keyboardDismissProps}>
            {workoutOptions.map((option) => {
              const names = plannedExercises(option.muscles, option.id).map((item) => exercises.find((exercise) => exercise.id === item.exerciseId)?.name).filter(Boolean);
              return (
                <Pressable key={option.id} accessibilityRole="button" accessibilityLabel={`Start ${optionName(option)}${option === suggestedTemplate ? today?.muscles.length ? ", today" : ", up next" : ""}`}
                  disabled={isStarting || Boolean(startAttempt && startAttempt.optionId !== option.id)} onPress={() => void startWorkout(option)} style={pressableFeedback(styles.ironRow)}>
                  <View style={styles.optionCopy}>
                    <Body style={styles.ironRowTitle}>{startAttempt?.optionId === option.id ? `Retry ${option.label}` : option.label}</Body>
                    <Body numberOfLines={1} style={styles.ironDetail}>{templateWeekday(option.id) ? [optionDay(option), ...names].join(" · ") : names.length ? names.join(" · ") : optionDay(option)}</Body>
                  </View>
                  {option === suggestedTemplate ? <View style={styles.optionTag}><Body style={styles.optionTagText}>{today?.muscles.length ? "Today" : "Up next"}</Body></View> : null}
                </Pressable>
              );
            })}
            <View style={styles.ironDivider} />
            <Pressable accessibilityRole="button" disabled={isStarting} onPress={startEmptyWorkout} style={pressableFeedback(styles.ironRow)}>
              <Body style={[styles.optionCopy, styles.ironRowBody]}>Empty workout</Body>
              <ChevronRight size={20} color={palette.muted} strokeWidth={2.2} />
            </Pressable>
            <Pressable accessibilityRole="button" disabled={isStarting} onPress={() => { setShowWorkoutPicker(false); navigation.navigate("Log"); }} style={pressableFeedback(styles.ironRow)}>
              <Body style={[styles.optionCopy, styles.ironRowBody]}>Log one exercise</Body>
              <ChevronRight size={20} color={palette.muted} strokeWidth={2.2} />
            </Pressable>
            {startError ? <Body accessibilityRole="alert" style={styles.ironError}>{startError}</Body> : null}
            {startAttempt && startError ? <Pressable accessibilityRole="button" disabled={isStarting} onPress={() => void reviewSavedDraft()} style={pressableFeedback(styles.ironRow)}><Body style={styles.ironRowBody}>Review saved workout draft</Body></Pressable> : null}
          </ScrollView>
        </BottomSheet>
      </Modal>
    );
    const splitSheet = (
      <Modal visible={showSplitEditor} transparent animationType="none" statusBarTranslucent onRequestClose={() => setShowSplitEditor(false)}>
        {showSplitEditor ? <SplitEditorSheet days={trainingSplit.days} todayKey={today?.key} syncedFriendNames={syncedFriendNames} onSave={saveSplit} onClose={() => setShowSplitEditor(false)} /> : null}
      </Modal>
    );
    if (firstLaunch) {
      return (
        <Screen>
          <View style={styles.ironIntro}><Title>Train</Title></View>
          <View style={styles.ironEmpty}>
            <LogoMark size={96} />
            <Body style={styles.ironEmptyText}>Log one workout and GROWTH starts drawing your strength line.</Body>
          </View>
          <Button label="Start an empty workout" variant="primary" size="lg" fullWidth disabled={isStarting} loading={isStarting} onPress={startEmptyWorkout} />
          {startError ? <Body accessibilityRole="alert" style={styles.ironError}>{startError}</Body> : null}
          <View>
            <Pressable accessibilityRole="button" onPress={openSplitEditor} style={pressableFeedback(styles.ironRow)}><Body style={[styles.optionCopy, styles.ironRowBody]}>Pick your split</Body><ChevronRight size={20} color={palette.muted} strokeWidth={2.2} /></Pressable>
            <Pressable accessibilityRole="button" onPress={() => navigation.navigate("Settings")} style={pressableFeedback(styles.ironRow)}><Body style={[styles.optionCopy, styles.ironRowBody]}>Import a backup</Body><ChevronRight size={20} color={palette.muted} strokeWidth={2.2} /></Pressable>
          </View>
          {splitSheet}
          {sheet}
        </Screen>
      );
    }
    return (
      <Screen>
        <View style={styles.ironIntro}>
          <Label>{kicker}</Label>
          <Title numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}>{title}</Title>
        </View>
        {activeWorkout ? null : isRestDay && nextDay ? (
          <View style={styles.ironTarget}>
            <Flag size={20} color={palette.accent} strokeWidth={2.2} />
            <View style={styles.optionCopy}>
              <Body style={styles.ironTargetTitle}>{`Next · ${dayName(nextDay.key)}`}</Body>
              <Body style={styles.ironDetail}>{nextDay.muscles.join(" / ")}</Body>
            </View>
          </View>
        ) : firstExercise && (best !== null || targetLine) ? (
          <View style={styles.ironTarget} accessible accessibilityLabel={`Target: beat ${best === null ? "your last session" : `${load(best)} estimated one rep max`} on ${firstExercise.name}. ${targetLine}`}>
            <Flag size={20} color={palette.accent} strokeWidth={2.2} />
            <View style={styles.optionCopy}>
              <Body numberOfLines={2} style={styles.ironTargetTitle}>{best === null ? `Beat last time on ${firstExercise.name}` : `Beat ${load(best)} on ${firstExercise.name}`}</Body>
              {targetLine ? <Body style={styles.ironDetail}>{targetLine.charAt(0).toUpperCase() + targetLine.slice(1)}</Body> : null}
            </View>
          </View>
        ) : null}
        <View style={styles.ironActions}>
          {activeWorkout
            ? <ResumeButton startedAt={activeWorkout.startedAt} disabled={isStarting} loading={isStarting} onPress={openWorkout} />
            : <Button label={startLabel} variant={isRestDay ? "secondary" : "primary"} size="lg" fullWidth disabled={isStarting} loading={isStarting} onPress={openWorkout} />}
          {!activeWorkout ? <Button label="Choose session" variant="ghost" fullWidth disabled={isStarting} onPress={() => setShowWorkoutPicker(true)} /> : null}
          {startError ? <Body accessibilityRole="alert" style={styles.ironError}>{startError}</Body> : null}
          {startAttempt && startError ? <Button label="Review saved workout draft" fullWidth disabled={isStarting} onPress={() => void reviewSavedDraft()} /> : null}
        </View>
        <View style={styles.ironWeek} accessible accessibilityLabel={`This week, ${trained} of ${planned} training days done`}>
          <View style={styles.ironWeekBar}>
            {week.map((day) => <View key={day.key} style={[styles.ironWeekSegment, day.state === "trained" ? styles.ironTrained : day.state === "today" ? styles.ironToday : null]} />)}
          </View>
          <View style={styles.ironWeekCaption}>
            <Label>{`This week · ${trained} of ${planned}`}</Label>
            <Label style={styles.ironTodayLabel}>Today</Label>
          </View>
        </View>
        {lifts.length ? (
          <View style={styles.ironSection}>
            <SectionTitle>Main lifts</SectionTitle>
            <View style={styles.ironTiles}>
              {lifts.map((lift) => {
                const up = lift.delta >= 0.5;
                return (
                  <Pressable key={lift.exerciseId} accessibilityRole="button" accessibilityLabel={`${lift.name}, estimated one rep max ${load(lift.e1RM)} ${unitSystem === "kg" ? "kilograms" : "pounds"}, ${up ? `up ${load(lift.delta)}` : "steady"} over 90 days`}
                    onPress={() => navigation.navigate("Progress", { exerciseId: lift.exerciseId, tab: "strength" } as never)} style={pressableFeedback(styles.ironTile)}>
                    <Label numberOfLines={1}>{lift.name}</Label>
                    <Body maxFontSizeMultiplier={ironNumberScaleCap} style={styles.ironTileNumber}>{load(lift.e1RM)}</Body>
                    <Svg width="100%" height={22} viewBox="0 0 100 22" preserveAspectRatio="none">
                      <Path d={sparkPath(lift.values, 100, 20)} transform="translate(0 1)" fill="none" stroke={up ? palette.accent : palette.muted} strokeWidth={2} vectorEffect="non-scaling-stroke" />
                    </Svg>
                    <Label style={up ? styles.ironUp : undefined}>{`${up ? "+" : ""}${load(lift.delta)} ${unitSystem} · 90d`}</Label>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
        <View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Weigh in${weighIn?.weight != null ? `, last ${formatBodyWeight(weighIn.weight, bodyUnits?.weight ?? "lb")}` : ""}`} onPress={() => navigation.navigate("Record")} style={pressableFeedback(styles.ironRow)}>
            <Label style={styles.optionCopy}>Weigh in</Label>
            {weighIn?.weight != null ? <Body style={styles.ironRowValue}>{formatBodyWeight(weighIn.weight, bodyUnits?.weight ?? "lb")}</Body> : null}
            <ChevronRight size={20} color={palette.muted} strokeWidth={2.2} />
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => navigation.navigate("BodyCheckIn", { checkInId: undefined })} style={pressableFeedback(styles.ironRow)}>
            <Label style={styles.optionCopy}>Check-in</Label>
            <Body style={styles.ironDetail}>Weight &amp; tape</Body>
            <ChevronRight size={20} color={palette.muted} strokeWidth={2.2} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Edit weekly split" onPress={openSplitEditor} style={pressableFeedback(styles.ironRow)}>
            <Label style={styles.optionCopy}>Weekly split</Label>
            <Body style={styles.ironDetail}>{`${trainingSplit.days.filter((day) => day.muscles.length).length} days${syncedFriendNames.length ? ` · shared` : ""}`}</Body>
            <ChevronRight size={20} color={palette.muted} strokeWidth={2.2} />
          </Pressable>
        </View>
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
  heroIcon: { width: 52, height: 52, backgroundColor: palette.accentSoft, borderRadius: isIron ? ironMetrics.radius : 16, alignItems: "center", justifyContent: "center" },
  shortcuts: { flexDirection: "row", gap: spacing.md },
  shortcut: { flex: 1, minWidth: 0, borderRadius: isIron ? ironMetrics.radius : 18, borderWidth: 1, borderColor: palette.border, padding: spacing.lg, backgroundColor: palette.surface, gap: spacing.sm },
  shortcutIcon: { width: 36, height: 36, borderRadius: isIron ? ironMetrics.radius : 12, backgroundColor: palette.accentSoft, alignItems: "center", justifyContent: "center", marginBottom: spacing.sm },
  shortcutGlyph: { fontSize: 24, lineHeight: 28, color: palette.accent },
  week: { flexDirection: "row", gap: spacing.xs, justifyContent: "space-between" },
  weekDay: { flex: 1, minWidth: 0, minHeight: 60, alignItems: "center", justifyContent: "center", gap: spacing.md, borderRadius: isIron ? ironMetrics.radius : 12 },
  today: { backgroundColor: palette.accent },
  todayText: { color: palette.surface },
  dayDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.border },
  trainingDot: { backgroundColor: palette.accent },
  todayDot: { backgroundColor: palette.surface },
  scheduleMuscles: { flex: 1, textAlign: "right" },
  updatedText: { fontSize: 12 },
  historyLink: { flexDirection: "row", minHeight: 48, alignItems: "center", justifyContent: "center", gap: spacing.sm },
  bodyButton: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: palette.border, borderRadius: isIron ? ironMetrics.radius : 8 },
  headerRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.md },
  headerCopy: { flex: 1, gap: spacing.xs },
  startButton: {
    minHeight: 52,
    borderRadius: isIron ? ironMetrics.radius : 14,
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
  workoutOption: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: isIron ? ironMetrics.radius : 14, backgroundColor: palette.surfaceAlt },
  optionCopy: { flex: 1, minWidth: 0, gap: 2 },
  optionMeta: { color: palette.muted, fontSize: 13 },
  optionTag: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: 999, backgroundColor: ironOr(palette.ink, palette.action), ...iron({ borderRadius: ironMetrics.chipRadius }) },
  optionTagText: { color: ironOr(palette.background, palette.onAction), fontSize: 12, fontWeight: "800", ...iron({ ...ironType.label, fontSize: 12 }) },
  ironIntro: { gap: spacing.xs, paddingTop: spacing.sm },
  ironTarget: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, padding: spacing.lg, borderWidth: 1, borderColor: palette.border, borderRadius: ironMetrics.radius },
  ironTargetTitle: { color: palette.ink, ...ironType.rowValue, textTransform: "uppercase", letterSpacing: 0.5 },
  ironDetail: { color: palette.muted, ...ironType.detail },
  ironActions: { gap: spacing.xs },
  ironError: { color: palette.danger, ...ironType.detail },
  ironWeek: { gap: spacing.sm },
  ironWeekBar: { flexDirection: "row", gap: 4 },
  ironWeekSegment: { flex: 1, height: 6, backgroundColor: palette.surfaceAlt },
  ironTrained: { backgroundColor: palette.action },
  ironToday: { backgroundColor: palette.ink },
  ironWeekCaption: { flexDirection: "row", justifyContent: "space-between" },
  ironTodayLabel: { color: palette.ink },
  ironSection: { gap: spacing.md },
  ironTiles: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  ironTile: { width: "47%", flexGrow: 1, gap: spacing.xs, paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: palette.border },
  ironTileNumber: { color: palette.ink, ...ironType.number },
  ironUp: { color: palette.accent },
  ironRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: palette.border },
  ironRowTitle: { color: palette.ink, ...ironFont.heavy, fontSize: 22, lineHeight: 26, textTransform: "uppercase", letterSpacing: 0.5 },
  ironRowBody: { color: palette.ink, ...ironType.body },
  ironRowValue: { color: palette.ink, ...ironType.rowValue },
  ironDivider: { height: spacing.lg },
  ironEmpty: { alignItems: "center", gap: spacing.lg, paddingVertical: spacing.xl },
  ironEmptyText: { color: palette.muted, ...ironType.body, textAlign: "center", maxWidth: 300 },
  optionTitle: { color: palette.ink, fontWeight: "900" },
}));
