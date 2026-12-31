import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { Check, ChevronDown, ChevronRight, Plus, Search, Timer, X } from "lucide-react-native";

import { SheetModal } from "@/components/SheetModal";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { ChoiceList, ControlRow, GroupedList, ListRow } from "@/components/GroupedList";
import { SegmentedControl } from "@/components/SegmentedControl";
import { matchingExercises, SearchableExercisePicker } from "@/components/SearchableExercisePicker";
import { NewExerciseForm } from "@/components/NewExerciseForm";
import { MachineProfilePanel } from "@/components/MachineProfilePanel";
import { DetailsDisclosure } from "@/components/DetailsDisclosure";
import { Panel } from "@/components/Panel";
import { Screen } from "@/components/Screen";
import { Body, Label, SectionTitle, Title } from "@/components/Text";
import { SetComposerTarget, VisualSetComposer } from "@/components/VisualSetComposer";
import { FlowSetLogger } from "@/components/FlowSetLogger";
import { FocusShell } from "@/components/FocusShell";
import { WorkoutLogger, type LoggerConsole } from "@/components/WorkoutLogger";
import type { SetTableRow } from "@/components/SetTable";
import { loadReps, restReason, sessionRecordIndex } from "@/services/strength/answers";
import { useOpenRoute } from "@/navigation/useOpenRoute";
import { focusChrome, ironFocusChrome } from "@/services/workouts/flowLayout";
import { HoldButton } from "@/components/HoldButton";
import { PlanChip, PlanChips } from "@/components/PlanChips";
import { emptyActiveExercise, splitMuscleToExerciseMuscle } from "@/constants/activeWorkout";
import { ExerciseLoadType, getExerciseLoadType, isBodyweightLoadType, isMachineLoadType, supportsBarbellCalculator } from "@/constants/exercises";
import { adjustedRestLength, guidedCategoryLabels, isLoadStep, restLimits } from "@/constants/guidedWorkout";
import { machineProfilesForExercise, preferredMachineProfile, profileAppliesToExercise } from "@/constants/machineProfiles";
import { WorkoutValidationError } from "@/database/workoutWrite";
import { isCalendarDate } from "@/domain/calendar";
import type { RecoveredWorkoutDraft } from "@/domain/workoutLifecycle";
import { resolveWorkoutSummary } from "@/domain/workoutHistory";
import { getBodyweightEstimateForDate, getClosestBodyweightForDate } from "@/services/body/bodyWeightService";
import { bodyweightLookupMessage } from "@/services/workouts/recordingContext";
import { buildGuidedPrescription, buildGuidedRecommendation } from "@/services/guidedWorkout/guidedWorkoutService";
import { assertGuidedObservationsConfirmed, buildUnconfirmedGuidedSets, canConfirmGuidedObservation, confirmGuidedObservation, GuidedCommitAttempt, isGuidedObservationConfirmed, sameGuidedExerciseDraft, sameGuidedSetValues } from "@/services/guidedWorkout/guidedObservationService";
import { calculateEstimated1RM, calculateSessionPerformance, findStrengthReference, performanceHistoryForContext } from "@/services/strength/strengthService";
import { existingExerciseNamed } from "@/services/workouts/customExercises";
import { finalizeSetCapture, flowCapturedSet, isLoggedSet, plannedSuggestion, stampSetCapture } from "@/services/workouts/setCapture";
import { expectedReps, flowHistoryForRow, nextFlowRow, plannedFlowLoad } from "@/services/workouts/setPrediction";
import { flowLoadGhost, standingPlates } from "@/services/workouts/loadGhost";
import { EntrySheet } from "@/screens/Logs/EntrySheet";
import { useAfterDismiss } from "@/utils/afterDismiss";
import { parseTyped } from "@/utils/typedNumber";
import { lastTimeLine, pendingReps, savedWorkingSets, stackPlateNote, starterExercises } from "@/services/workouts/loggerRows";
import { flowLoadStep, loadStepChoices, loadStepKey } from "@/services/workouts/loadStep";
import { exerciseHistory, latestSession, shortAgo, timeAgo } from "@/services/workouts/lastPerformance";
import { clearRestAlert, primeRestAlerts, showRestAlert } from "@/services/workouts/restAlerts";
import { releaseWorkoutActivity, showWorkoutActivity, type WorkoutActivityState } from "@/services/workouts/workoutActivity";
import { learnedTemplateLists, plannedExerciseTargets, plannedTemplateExercises } from "@/services/workouts/templateExercises";
import { exerciseTargetSummary, withTargetSetCount } from "@/services/workouts/exerciseTargets";
import { appendWorkoutSlot, moveWorkoutSlot, pairWorkoutSlots, removeWorkoutSlot, slotForChosenExercise, supersetNext, supersetSlots, unlinkWorkoutSlot, workoutSlotProgress } from "@/services/workouts/workoutSlots";
import { useFitnessStore } from "@/store/useFitnessStore";
import { ActiveWorkout, ActiveWorkoutExerciseDraft, CompletedGuidedWorkout, Exercise, LoggedSetDraft, MachineProfile, UnitSystem, WorkoutRest, WorkoutSession, WorkoutSet, WorkoutSlot } from "@/types";
import { createThemedStyles } from "@/utils/themedStyles";
import { iron, hybridMetrics, hybridType, isIron } from "@/utils/ironTheme";
import { spacing } from "@/utils/theme";
import { pressableFeedback, touchHitSlop } from "@/utils/touch";
import { formatBodyWeight, formatWeight, formatWeightInput, weightFromStorageUnit, weightToStorageUnit } from "@/utils/units";
import { createEmptyPlateCounts, formatElapsedWorkoutTime } from "@/utils/workout";
import { createRequestId } from "@/utils/requestId";
import { keyboardDismissProps, keyboardScrollProps } from "@/utils/keyboard";
import { confirmDeletion } from "@/utils/deletion";
import { formatWeekdayShort } from "@/utils/date";
import { workoutTitle } from "@/utils/workoutTitle";

const planBuilderSuggestions = 12;

/** Flow mode: the same workout as a full-screen, one-set-at-a-time flow with no app chrome. */
export function FlowWorkoutScreen() {
  return <GuidedWorkoutScreen focus />;
}

export function GuidedWorkoutScreen({ focus = false }: { focus?: boolean } = {}) {
  const { palette, styles } = useStyles();
  const activeWorkout = useFitnessStore((state) => state.activeWorkout);
  const exercises = useFitnessStore((state) => state.exercises);
  const recoveredDrafts = useFitnessStore((state) => state.recoveredWorkoutDrafts);
  const conflict = useFitnessStore((state) => state.activeDraftConflict);
  const reloadSavedDraft = useFitnessStore((state) => state.reloadSavedWorkoutDraft);
  const dismissRecovered = useFitnessStore((state) => state.dismissRecoveredWorkoutDraft);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void }>();
  const openRoute = useOpenRoute();
  // Phones have one logger, on the full-screen route: the guided page (and its old links) redirect there.
  const redirect = isIron && !focus;
  useEffect(() => {
    if (redirect) openRoute("FlowWorkout");
  }, [redirect]);
  if (redirect) return <Screen><View /></Screen>;

  if (!activeWorkout && focus && isIron) {
    return (
      <Screen>
        <View style={[styles.focusCenter, { paddingTop: spacing.xl * 3 }]}>
          <SectionTitle>No workout in progress</SectionTitle>
          <Body style={styles.focusMeta}>You can start one from Today.</Body>
          <Pressable accessibilityRole="button" onPress={() => openRoute("Home")} style={pressableFeedback(styles.primaryButton)}>
            <Body style={styles.primaryText}>Go to Today</Body>
          </Pressable>
        </View>
      </Screen>
    );
  }

  if (!activeWorkout && focus) {
    return (
      <FocusShell startedAt={new Date().toISOString()} now={Date.now()} onClose={() => openRoute("Home")} closeLabel="Return home" stepKey="none">
        <View style={styles.focusCenter}>
          <SectionTitle>No workout in progress</SectionTitle>
          <Body style={styles.focusMeta}>Start one from Home.</Body>
          <Pressable accessibilityRole="button" onPress={() => openRoute("Home")} style={pressableFeedback(styles.primaryButton)}>
            <Body style={styles.primaryText}>Return home</Body>
          </Pressable>
        </View>
      </FocusShell>
    );
  }

  if (!activeWorkout) {
    return (
      <Screen>
        {draftRecoveryPanels(exercises, recoveredDrafts ?? [], conflict, () => void reloadSavedDraft().catch((caught) => setRecoveryError(errorMessage(caught))),
          (recovery) => void discardRecoveredDraft(recovery, dismissRecovered).catch((caught) => setRecoveryError(errorMessage(caught))), styles)}
        {recoveryError ? <Body style={styles.error}>{recoveryError}</Body> : null}
        <Panel>
          <SectionTitle>No workout in progress</SectionTitle>
          <Body>Start a guided workout from Home.</Body>
          <Pressable onPress={() => navigation.navigate("Home")} style={pressableFeedback(styles.primaryButton)}>
            <Body style={styles.primaryText}>Return home</Body>
          </Pressable>
        </Panel>
      </Screen>
    );
  }

  return <ActiveGuidedWorkoutScreen activeWorkout={activeWorkout} focus={focus} />;
}

/** Asks before deleting a recovered copy. Flow mode stays blocked while any remain. */
async function discardRecoveredDraft(recovery: RecoveredWorkoutDraft, dismiss: (id: string) => Promise<void>) {
  const confirmed = await confirmDeletion({ title: "Discard this copy?",
    message: "The values in this recovered copy will be deleted. Your current workout and recorded history are not affected.", confirmLabel: "Discard" });
  if (confirmed) await dismiss(recovery.id);
}

function draftRecoveryPanels(exercises: Exercise[], drafts: RecoveredWorkoutDraft[], conflict: boolean, reload: () => void, discard: (recovery: RecoveredWorkoutDraft) => void, styles: ReturnType<typeof useStyles>["styles"]) {
  return <>
    {conflict ? <Panel>
      <SectionTitle>Workout draft conflict</SectionTitle>
      <Body>A newer version is saved. Your entered values are kept below for recovery.</Body>
      <Pressable onPress={reload} style={pressableFeedback(styles.secondaryButton)}><Body style={styles.buttonText}>Reload saved draft</Body></Pressable>
    </Panel> : null}
    {drafts.map((recovery) => <Panel key={recovery.id}>
      <SectionTitle>Recovered draft</SectionTitle>
      <Body>{recovery.draft.workoutDate} · {exercises.find((item) => item.id === recovery.draft.currentExercise.exerciseId)?.name ?? "Unresolved exercise"}</Body>
      {recovery.draft.currentExercise.sets.map((set, index) => <Body key={index}>
        {`Set ${index + 1}: ${set.weight || "—"} ${recovery.draft.currentExercise.requestUnit ?? "(unit unrecorded)"} × ${set.reps || "—"}`}
      </Body>)}
      {recovery.draft.currentExercise.notes ? <Body>{recovery.draft.currentExercise.notes}</Body> : null}
      <Pressable accessibilityRole="button" onPress={() => discard(recovery)} style={pressableFeedback(styles.secondaryButton)}><Body style={styles.buttonText}>Discard this copy</Body></Pressable>
    </Panel>)}
  </>;
}

function ActiveGuidedWorkoutScreen({ activeWorkout, focus }: { activeWorkout: ActiveWorkout; focus: boolean }) {
  const { palette, styles } = useStyles();
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void }>();
  const openRoute = useOpenRoute();
  const screenFocused = useIsFocused();
  const exercises = useFitnessStore((state) => state.exercises);
  const sessions = useFitnessStore((state) => state.sessions);
  const sets = useFitnessStore((state) => state.sets);
  const completedGuidedWorkouts = useFitnessStore((state) => state.completedGuidedWorkouts);
  const workoutArchiveEvidence = useFitnessStore((state) => state.workoutArchiveEvidence);
  const workoutRecords = useFitnessStore((state) => state.workoutRecords);
  const workoutReferences = useFitnessStore((state) => state.workoutReferences);
  const draftConflict = useFitnessStore((state) => state.activeDraftConflict);
  const dismissRecovered = useFitnessStore((state) => state.dismissRecoveredWorkoutDraft);
  const recoveredDrafts = useFitnessStore((state) => state.recoveredWorkoutDrafts);
  const reloadSavedDraft = useFitnessStore((state) => state.reloadSavedWorkoutDraft);
  const bodyWeightLogs = useFitnessStore((state) => state.bodyWeightLogs);
  const bodyWeightUnit = useFitnessStore((state) => state.bodyUnitPreferences.weight);
  const exercisePoints = useFitnessStore((state) => state.exercisePoints);
  const machineProfiles = useFitnessStore((state) => state.machineProfiles);
  const preferredUnitSystem = useFitnessStore((state) => state.unitSystem);
  const guidedWorkoutPreferences = useFitnessStore((state) => state.guidedWorkoutPreferences);
  const saveWorkout = useFitnessStore((state) => state.saveWorkout);
  const saveMachineProfile = useFitnessStore((state) => state.saveMachineProfile);
  const deleteMachineProfile = useFitnessStore((state) => state.deleteMachineProfile);
  const updateActiveWorkout = useFitnessStore((state) => state.updateActiveWorkout);
  const finishActiveWorkout = useFitnessStore((state) => state.finishActiveWorkout);
  const activeWorkoutFinalizing = useFitnessStore((state) => state.activeWorkoutFinalizing);
  const saveTemplateExercises = useFitnessStore((state) => state.saveTemplateExercises);
  const templateExercises = useFitnessStore((state) => state.templateExercises);
  const createCustomExercise = useFitnessStore((state) => state.createCustomExercise);
  const saveGuidedWorkoutPreferences = useFitnessStore((state) => state.saveGuidedWorkoutPreferences);
  const deleteWorkoutLog = useFitnessStore((state) => state.deleteWorkoutLog);
  const { height: windowHeight } = useWindowDimensions();
  const [clock, setClock] = useState(Date.now());
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const recordingLocked = saving || activeWorkoutFinalizing || draftConflict;
  const [showCompleted, setShowCompleted] = useState(false);
  const [addingSlot, setAddingSlot] = useState(false);
  const [planPicks, setPlanPicks] = useState<number[]>([]);
  const [planQuery, setPlanQuery] = useState("");
  const [planCreating, setPlanCreating] = useState(false);
  const [flowValues, setFlowValues] = useState<{ key: string; weight: number; reps: number } | null>(null);
  const [focusMenu, setFocusMenu] = useState(false);
  const [exerciseSheet, setExerciseSheet] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<{ exercise: string; row: number } | null>(null);
  /** Phones: what the exercise sheet is for. One job at a time: swap this lift, add lifts, or arrange today's plan. */
  const [sheetMode, setSheetMode] = useState<"swap" | "add" | "plan">("swap");
  const [addPicks, setAddPicks] = useState<number[]>([]);
  const [finishAsk, setFinishAsk] = useState(false);
  const [doneSlot, setDoneSlot] = useState<string | null>(null);
  /** Phones: a finished exercise being corrected without leaving the workout. */
  const [fixingEntry, setFixingEntry] = useState<number | null>(null);
  const afterDone = useAfterDismiss();
  const [swapMode, setSwapMode] = useState<"skip" | "later">("skip");
  const [machineSheet, setMachineSheet] = useState(false);
  const [historySheet, setHistorySheet] = useState(false);
  const [setOptions, setSetOptions] = useState(false);
  /** The weight step sheet while open: what is typed under "Another step". */
  const [stepDraft, setStepDraft] = useState<string | null>(null);
  const afterOptions = useRef<(() => void) | null>(null);
  const autoSaved = useRef<string | null>(null);
  /** What to open once the current exercise's sets are saved, e.g. after a swap. */
  const pendingOpen = useRef<{ exerciseId: number } | { slotId: string } | null>(null);
  /** Finishing or discarding: nothing else may change or open the draft meanwhile. */
  const closing = useRef(false);

  // The clock only ticks on screen: a page left in the stack would otherwise re-render every second.
  useEffect(() => {
    if (!screenFocused) return;
    setClock(Date.now());
    const interval = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [screenFocused]);

  /** Flow menu: runs after its sheet is gone, since iOS freezes if a screen changes while a modal is still dismissing. */
  const afterMenu = useRef<(() => void) | null>(null);
  function runAfterMenu() {
    const next = afterMenu.current;
    afterMenu.current = null;
    next?.();
  }
  function closeMenuThen(next: () => void) {
    setFocusMenu(false);
    if (Platform.OS !== "ios") return next();
    afterMenu.current = next;
    // onDismiss should run it; this is the fallback if iOS never reports the dismissal.
    setTimeout(runAfterMenu, 600);
  }

  const workout = activeWorkout;
  const recorded = useMemo(() => resolveWorkoutSummary({
    sessions, sets, exercises, activeWorkout, completedGuidedWorkouts, workoutArchiveEvidence, workoutRecords, workoutReferences
  }, activeWorkout), [sessions, sets, exercises, activeWorkout, completedGuidedWorkouts, workoutArchiveEvidence, workoutRecords, workoutReferences]);
  const current = workout.currentExercise;
  const unitSystem = current.requestUnit ?? preferredUnitSystem;
  const pendingSave = Boolean(current.requestId);
  const selectedExercise = exercises.find((exercise) => exercise.id === current.exerciseId) ?? null;
  const exerciseMachineProfiles = useMemo(() => machineProfilesForExercise(machineProfiles, selectedExercise?.id, { sessions, sets }, current.machineProfileId),
    [machineProfiles, selectedExercise?.id, sessions, sets, current.machineProfileId]);
  const loadType = getExerciseLoadType(selectedExercise ?? "");
  const observationContext = selectedExercise ? {
    exerciseId: selectedExercise.id,
    workoutDate: workout.workoutDate,
    machineProfileId: isMachineLoadType(loadType) ? current.machineProfileId : null,
    unitSystem
  } : undefined;
  const confirmationReviewNeeded = pendingSave && (!current.requestUnit || !observationContext
    || current.sets.some((set) => (set.reps.trim() || set.weight.trim()) && !isGuidedObservationConfirmed(set, observationContext)));
  const displayedSets = pendingSave && !current.requestUnit
    ? current.sets.map((set) => ({ ...set, observationConfirmation: undefined }))
    : current.sets;
  const selectedBodyWeight = isBodyweightLoadType(loadType) ? getClosestBodyweightForDate(workout.workoutDate, bodyWeightLogs) : null;
  const selectedMachineProfile = machineProfiles.find((profile) => profile.id === current.machineProfileId) ?? null;
  const lastMachineLoad = selectedExercise && isMachineLoadType(loadType)
    ? latestMachineLoadForExercise({
        exerciseId: selectedExercise.id,
        machineProfileId: current.machineProfileId,
        profile: selectedMachineProfile,
        sessions,
        sets,
        asOfDate: workout.workoutDate,
        unitSystem
      })
    : null;
  const recommendation = useMemo(() => selectedExercise ? buildGuidedRecommendation({
    exercise: selectedExercise,
    preferences: guidedWorkoutPreferences,
    sessions,
    sets,
    workoutDate: workout.workoutDate,
    draftWarmups: current.sets.map((set) => Boolean(set.isWarmup)),
    machineProfileId: isMachineLoadType(loadType) ? current.machineProfileId : null,
    machineScoped: isMachineLoadType(loadType)
  }) : null, [current.machineProfileId, current.sets, guidedWorkoutPreferences, loadType, selectedExercise, sessions, sets, workout.workoutDate]);
  const previousLogScope = isMachineLoadType(loadType)
    ? selectedMachineProfile
      ? ` for ${selectedMachineProfile.label}`
      : " for the selected machine tag"
    : "";
  const composerTargets = useMemo<SetComposerTarget[]>(() => {
    if (current.prescription) {
      const workingIndexes = current.sets.map((set, index) => set.isWarmup ? -1 : index).filter((index) => index >= 0);
      return current.prescription.sets.filter((target) => !target.isWarmup).map((target) => ({
        draftIndex: workingIndexes[target.setNumber - 1] ?? current.sets.length + target.setNumber - workingIndexes.length - 1,
        weight: target.targetLoadLb ?? undefined, targetReps: target.targetReps?.minimum,
        label: current.prescription!.category === "top_set" ? target.setNumber === 1 ? "Top set" : `Back-off set ${target.setNumber - 1}` : `Set ${target.setNumber}`,
        increaseWeight: target.targetLoadLb === null && target.targetReps === null
      }));
    }
    return recommendation?.targets.map((target) => ({ draftIndex: target.draftIndex, weight: target.priorWeight,
      targetReps: target.targetReps, label: setRoleLabel(target.role, target.workingSetNumber), increaseWeight: target.increaseWeight })) ?? [];
  }, [recommendation, current.prescription, current.sets]);
  const bestPerformance = selectedExercise ? findStrengthReference(performanceHistoryForContext(exercisePoints, { exerciseId: selectedExercise.id, asOfDate: workout.workoutDate, loadType, machineProfileId: current.machineProfileId, sessions })) : undefined;
  const projectedPerformance = selectedExercise
    ? calculateSessionPerformance(
        current.sets
          // In flow mode only confirmed sets count; the rest are still suggestions.
          .filter((set) => !set.isWarmup && (!focus || isLoggedSet(set)))
          .map((set, index) => ({ reps: Number(set.reps), weight: weightToStorageUnit(Number(set.weight), unitSystem), set_number: index + 1 }))
          .filter((set) => set.reps > 0 || set.weight > 0),
        bestPerformance,
        { loadType, bodyWeight: selectedBodyWeight?.weight }
      )
    : null;
  const progress = useMemo(() => workoutSlotProgress(workout), [workout]);
  const doneCount = progress.filter((item) => item.status === "done").length;
  const currentIndex = progress.findIndex((item) => item.status === "current");
  const currentPosition = currentIndex >= 0 ? currentIndex + 1 : Math.max(doneCount, activeWorkout.completedExercises.length) + 1;
  const nextSlot = progress.find((item) => item.status === "pending")?.slot ?? null;
  const nextSlotName = nextSlot ? exercises.find((exercise) => exercise.id === nextSlot.exerciseId)?.name ?? null : null;
  const suggested = suggestedExercises(exercises, activeWorkout.plannedMuscles, activeWorkout.completedExercises.map((entry) => entry.exerciseId), sessions, sets);
  // Someone with no history yet starts from the lifts most programs share, not an alphabetical list.
  const newcomer = isIron && !sessions.length && !workout.templateId ? starterExercises(exercises) : [];
  const needsPlan = !workout.slots?.length && !workout.completedExercises.length && !current.exerciseId;
  const planSearching = Boolean(planQuery.trim());
  const planMatches = planSearching ? matchingExercises(exercises, planQuery) : [];
  const planSuggestions = suggested.slice(0, planBuilderSuggestions);
  const planCanCreate = planSearching && !existingExerciseNamed(exercises, planQuery);
  const newExerciseMuscle = activeWorkout.plannedMuscles.length ? splitMuscleToExerciseMuscle(activeWorkout.plannedMuscles[0]) : null;
  // A pick found by search stays on the list once the search is cleared.
  const planChoices = planSearching ? planMatches.slice(0, planBuilderSuggestions) : [
    ...planSuggestions,
    ...planPicks.filter((id) => !planSuggestions.some((exercise) => exercise.id === id)).flatMap((id) => exercises.filter((exercise) => exercise.id === id))
  ];
  const flowMode = focus;
  const flowRow = flowMode && selectedExercise && !pendingSave ? nextFlowRow(current.sets) : null;
  const machineLoad = isMachineLoadType(loadType);
  const loadStepId = selectedExercise ? loadStepKey(selectedExercise.id, machineLoad ? current.machineProfileId : null, unitSystem) : null;
  // A machine's own history shows its increment: the finest jump between loads used on it.
  const machineLoads = useMemo(() => {
    if (!selectedExercise || !machineLoad) return undefined;
    const onMachine = new Set(sessions.filter((session) => (session.machine_profile_id ?? null) === (current.machineProfileId ?? null)).map((session) => session.id));
    return sets.filter((set) => set.exercise_id === selectedExercise.id && onMachine.has(set.session_id) && !set.is_warmup)
      .map((set) => Number(formatWeightInput(set.weight, unitSystem)));
  }, [selectedExercise, machineLoad, sessions, sets, current.machineProfileId, unitSystem]);
  const flowStep = flowLoadStep({ chosen: loadStepId ? guidedWorkoutPreferences.loadSteps?.[loadStepId] : undefined, unitSystem,
    profile: machineLoad ? selectedMachineProfile : null, machineLoads });
  /** Where the dial starts for the next row: its planned load and the reps you will probably get. */
  const flowPrediction = useMemo(() => {
    if (flowRow === null || !selectedExercise) return null;
    const previousWorking = (recommendation?.latest?.sets ?? []).map((set) => ({ reps: set.reps, load: Number(formatWeightInput(set.weight, unitSystem)) }));
    const target = composerTargets.find((item) => item.draftIndex === flowRow);
    const workingOrdinal = current.sets.slice(0, flowRow).filter((set) => !set.isWarmup).length;
    const fallback = target?.weight !== undefined ? Number(formatWeightInput(target.weight, unitSystem))
      : current.sets[flowRow]?.isWarmup ? undefined : previousWorking[workingOrdinal]?.load;
    const load = plannedFlowLoad(current.sets, flowRow, fallback) ?? startingFlowLoad(loadType, unitSystem, supportsBarbellCalculator(selectedExercise.name));
    const reps = expectedReps({ load, scaleByLoad: !isBodyweightLoadType(loadType), ...flowHistoryForRow(current.sets, flowRow, previousWorking), targetReps: target?.targetReps });
    return { weight: load, reps: Math.max(1, Math.round(reps)) };
  }, [flowRow, selectedExercise, recommendation, composerTargets, current.sets, unitSystem, loadType]);
  const flowKey = `${workout.startedAt}:${current.slotId ?? current.exerciseId}:${flowRow}`;
  const loggedSetCount = current.sets.filter(isLoggedSet).length;
  // A finished set reopened from its pill: the dial starts from what was logged.
  const exerciseKey = `${workout.startedAt}:${current.slotId ?? current.exerciseId}`;
  const editing = flowMode && !pendingSave && editingRow?.exercise === exerciseKey && current.sets[editingRow.row] && isLoggedSet(current.sets[editingRow.row]) ? editingRow.row : null;
  const dialKey = editing !== null ? `${flowKey}:edit:${editing}` : flowKey;
  const dialStart = editing !== null ? { weight: Number(current.sets[editing].weight), reps: Number(current.sets[editing].reps) } : flowPrediction;
  const dialValues = flowValues?.key === dialKey ? flowValues : dialStart;
  const rest = workout.rest ?? null;
  const restRemaining = rest ? Math.ceil(rest.seconds - (clock - Date.parse(rest.startedAt)) / 1000) : 0;
  const restActive = Boolean(rest && restRemaining > 0);
  const exerciseLogged = flowMode && Boolean(selectedExercise) && !pendingSave && flowRow === null && loggedSetCount > 0;
  const autoSaveKey = `${workout.startedAt}:${current.slotId ?? current.exerciseId}:${loggedSetCount}`;
  const partners = supersetSlots(workout, current.slotId).filter((slot) => slot.id !== current.slotId)
    .map((slot) => exercises.find((exercise) => exercise.id === slot.exerciseId)?.name ?? "Exercise");
  /** A stored set as flow mode shows it, e.g. "95 lb × 8" or "Bodyweight × 12". */
  const flowSetText = (set: { weight: number; reps: number }) => isBodyweightLoadType(loadType) && set.weight === 0 ? `Bodyweight × ${set.reps}`
    : `${loadType === "bodyweight_plus_load" ? "+" : ""}${formatFlowLoad(Number(formatWeightInput(set.weight, unitSystem)))} ${flowWeightCaption().replace(" added", "")} × ${set.reps}`;
  const lastTime = flowMode && recommendation?.latest?.sets.length
    ? { ago: timeAgo(recommendation.latest.date, workout.workoutDate), sets: recommendation.latest.sets.map(flowSetText) }
    : null;
  // Every earlier session of the open exercise, for the history sheet behind last time.
  const history = useMemo(() => flowMode && historySheet && selectedExercise
    ? exerciseHistory({ exerciseId: selectedExercise.id, sessions, sets, excludeSessionIds: activeWorkout.completedExercises.map((entry) => entry.sessionId).filter((id): id is number => Number.isSafeInteger(id)) })
    : [], [flowMode, historySheet, selectedExercise?.id, sessions, sets, activeWorkout.completedExercises]);
  // Swapping offers the same muscle first, most recently trained first, with what you did then.
  const alternatives = useMemo(() => {
    if (!flowMode || !selectedExercise) return [];
    const done = new Set(activeWorkout.completedExercises.map((entry) => entry.exerciseId));
    return exercises.filter((exercise) => exercise.id !== selectedExercise.id && exercise.primary_muscle === selectedExercise.primary_muscle && !done.has(exercise.id))
      .map((exercise) => ({ exercise, last: latestSession({ exerciseId: exercise.id, sessions, sets, before: workout.workoutDate }) }))
      .sort((a, b) => (b.last?.date ?? "").localeCompare(a.last?.date ?? "") || a.exercise.name.localeCompare(b.exercise.name))
      .slice(0, 5)
      .map(({ exercise, last }) => {
        const top = last?.sets.reduce((best, set) => set.weight > best.weight ? set : best, last.sets[0]);
        const load = top ? isBodyweightLoadType(getExerciseLoadType(exercise)) && top.weight === 0 ? "BW" : formatFlowLoad(Number(formatWeightInput(top.weight, unitSystem))) : null;
        return { exercise, detail: top && last ? `${load} × ${top.reps} · ${shortAgo(last.date, workout.workoutDate)}` : "new" };
      });
  }, [flowMode, selectedExercise, activeWorkout.completedExercises, exercises, sessions, sets, workout.workoutDate, unitSystem]);

  // Flow mode never asks to save: once the rest after an exercise's last set ends, it saves and the next one opens.
  useEffect(() => {
    if (!exerciseLogged || restActive || recordingLocked || editing !== null || autoSaved.current === autoSaveKey) return;
    autoSaved.current = autoSaveKey;
    void completeCurrent(false);
  }, [exerciseLogged, restActive, recordingLocked, editing, autoSaveKey]);

  // In the Android app the rest also counts down in the notification shade, so the phone can be locked or put away.
  const restEndsAt = focus && rest && editing === null ? Date.parse(rest.startedAt) + rest.seconds * 1000 : null;
  const restSeconds = rest?.seconds ?? 0;
  const nextSet = flowRow !== null && dialValues && selectedExercise
    ? `${selectedExercise.name} set ${flowRow + 1} · ${isBodyweightLoadType(loadType) && dialValues.weight === 0 ? `${dialValues.reps} reps` : `${formatFlowLoad(dialValues.weight)} ${flowWeightCaption()} × ${dialValues.reps}`}`
    : null;
  const restDetail = nextSet ? `Next: ${nextSet}` : nextSlotName ? `Next: ${nextSlotName}` : "That was the last set";
  const restDoneDetail = nextSet ?? (nextSlotName ? `Up next: ${nextSlotName}` : "Finish the workout or add a set");
  useEffect(() => {
    if (!focus) return;
    if (restEndsAt === null || restEndsAt <= Date.now()) clearRestAlert();
    else showRestAlert({ endsAt: restEndsAt, seconds: restSeconds, detail: restDetail, doneDetail: restDoneDetail });
  }, [focus, restEndsAt, restSeconds, restDetail, restDoneDetail]);
  useEffect(() => () => {
    if (focus) clearRestAlert();
  }, [focus]);

  // iPhone: the workout on the Lock Screen and Dynamic Island. Its Log button logs what the dial shows, like LOG SET.
  const activityActions = useRef({ log: () => {}, skip: () => {} });
  activityActions.current = { log: () => logFlowSet(), skip: endRest };
  const activityTarget = flowRow !== null && dialValues && editing === null && !recordingLocked
    ? isBodyweightLoadType(loadType) && dialValues.weight === 0 ? `${dialValues.reps} reps` : `${formatFlowLoad(dialValues.weight)} ${flowWeightCaption()} × ${dialValues.reps}`
    : null;
  const activityResting = restEndsAt !== null && restActive;
  const activity: WorkoutActivityState | null = focus ? {
    workoutName: isIron ? workoutTitle(workout.workoutLabel, workout.plannedMuscles) : workout.workoutLabel ?? "Workout",
    startedAt: Date.parse(workout.startedAt),
    exercise: selectedExercise?.name ?? (workout.completedExercises.length > 0 ? "Planned lifts done" : "Choose a lift"),
    setLabel: !selectedExercise ? `${workout.completedExercises.length} ${workout.completedExercises.length === 1 ? "lift" : "lifts"} done` : flowRow !== null ? `Set ${flowRow + 1} of ${current.sets.length}` : `${loggedSetCount} ${loggedSetCount === 1 ? "set" : "sets"} done`,
    target: activityTarget,
    next: nextSlotName ? `Next: ${nextSlotName}` : null,
    restStartedAt: activityResting && rest ? Date.parse(rest.startedAt) : null,
    restEndsAt: activityResting ? restEndsAt : null
  } : null;
  const activityKey = activity ? JSON.stringify(activity) : null;
  useEffect(() => {
    if (!activity) return;
    showWorkoutActivity(activity, (action) => (action === "logSet" ? activityActions.current.log() : activityActions.current.skip()));
  }, [activityKey]);
  useEffect(() => () => {
    if (focus) releaseWorkoutActivity();
  }, [focus]);

  function persist(updater: (workout: ActiveWorkout) => ActiveWorkout) {
    if (closing.current || savingRef.current || useFitnessStore.getState().activeWorkoutFinalizing || useFitnessStore.getState().activeDraftConflict) return;
    const latest = useFitnessStore.getState().activeWorkout;
    if (!latest || latest.startedAt !== workout.startedAt) return;
    if (latest.currentExercise.requestId) {
      setError("A save is pending. Retry the same recorded values before changing this draft.");
      return;
    }
    void updateActiveWorkout(updater(latest)).catch((caught) => setError(errorMessage(caught)));
  }

  /** Reads the store, so an exercise created a moment ago is found before the next render. */
  function findExercise(exerciseId: number | null | undefined) {
    return useFitnessStore.getState().exercises.find((item) => item.id === exerciseId);
  }

  function withPrescription(active: ActiveWorkout, draft: ActiveWorkout["currentExercise"]) {
    const exercise = findExercise(draft.exerciseId);
    if (!exercise) return { ...draft, prescription: undefined };
    const changed = active.currentExercise.exerciseId !== draft.exerciseId || active.currentExercise.machineProfileId !== draft.machineProfileId;
    if (draft.prescription && !changed) return draft;
    const type = getExerciseLoadType(exercise);
    const recommendation = buildGuidedRecommendation({ exercise, preferences: guidedWorkoutPreferences, sessions, sets,
      workoutDate: active.workoutDate, draftWarmups: draft.sets.map((set) => Boolean(set.isWarmup)),
      machineProfileId: isMachineLoadType(type) ? draft.machineProfileId : null, machineScoped: isMachineLoadType(type) });
    const prescription = buildGuidedPrescription({ exerciseId: exercise.id, recommendation, generatedAt: new Date().toISOString() });
    prescription.equipment = isMachineLoadType(type)
      ? draft.machineProfileId ? { kind: "machine_profile", machineProfileId: draft.machineProfileId } : { kind: "unknown", reason: "No machine profile was selected." }
      : { kind: "non_machine", loadType: type };
    return { ...draft, prescription };
  }

  function updateDraft(patch: Partial<ActiveWorkout["currentExercise"]>) {
    persist((active) => ({ ...active, currentExercise: withPrescription(active, { ...active.currentExercise, ...patch }) }));
  }

  useEffect(() => {
    if (selectedExercise && !current.prescription && !pendingSave && !recordingLocked) updateDraft({});
  }, [selectedExercise?.id, current.prescription, pendingSave, recordingLocked]);

  // When an exercise is saved (or removed), the one you picked opens, else the next planned one (resuming a set-aside one).
  useEffect(() => {
    if (current.exerciseId !== null || pendingSave || recordingLocked || closing.current) return;
    const open = pendingOpen.current;
    pendingOpen.current = null;
    if (open && "exerciseId" in open) return chooseExercise(open.exerciseId);
    const slot = open ? workout.slots?.find((item) => item.id === open.slotId) ?? nextSlot : nextSlot;
    if (slot) activateSlot(slot);
  }, [current.exerciseId, nextSlot?.id, pendingSave, recordingLocked]);

  function updateDisplayedSets(sets: LoggedSetDraft[]) {
    if (savingRef.current || useFitnessStore.getState().activeWorkoutFinalizing || useFitnessStore.getState().activeDraftConflict) return;
    const latestState = useFitnessStore.getState();
    const latest = latestState.activeWorkout;
    if (!latest || latest.startedAt !== workout.startedAt) return;
    if (!latest.currentExercise.requestId) {
      updateDraft({ sets: stampSetCapture(sets, new Date().toISOString()), requestUnit: latest.currentExercise.requestUnit ?? unitSystem });
      return;
    }
    const latestExercise = latestState.exercises.find((exercise) => exercise.id === latest.currentExercise.exerciseId);
    if (latest.currentExercise.requestUnit && latestExercise) {
      const context = {
        exerciseId: latestExercise.id, workoutDate: latest.workoutDate,
        machineProfileId: isMachineLoadType(getExerciseLoadType(latestExercise)) ? latest.currentExercise.machineProfileId : null,
        unitSystem: latest.currentExercise.requestUnit
      };
      if (latest.currentExercise.sets.every((set) => (!set.reps.trim() && !set.weight.trim()) || isGuidedObservationConfirmed(set, context))) {
        setError("A save is pending. Retry the same recorded values before changing this draft.");
        return;
      }
    }
    // A legacy pending draft may review its confirmation; its attempted values stay intact.
    if (!sameGuidedSetValues(latest.currentExercise.sets, sets)) {
      setError("A save is pending. Its values must stay unchanged until the retry is resolved.");
      return;
    }
    void updateActiveWorkout({
      ...latest,
      currentExercise: { ...latest.currentExercise, sets, requestUnit: latest.currentExercise.requestUnit ?? unitSystem }
    }).catch((caught) => setError(errorMessage(caught)));
  }

  /** Saves the current exercise; true once its sets are recorded (or there was nothing to record before finishing). */
  async function completeCurrent(endAfterSave: boolean): Promise<boolean> {
    if (savingRef.current || useFitnessStore.getState().activeWorkoutFinalizing || useFitnessStore.getState().activeDraftConflict) return false;
    setSaving(true);
    savingRef.current = true;
    setError(null);
    let newRequestId: string | null = null;
    let canonicalCommitted = false;
    try {
      const state = useFitnessStore.getState();
      const snapshot = state.activeWorkout;
      if (!snapshot || snapshot.startedAt !== workout.startedAt) throw new Error("Your active workout changed. Review the current draft before saving.");
      // Flow mode saves only the sets you confirmed; suggestions you never reached were not performed.
      const draft = focus && !snapshot.currentExercise.requestId
        ? { ...snapshot.currentExercise, sets: snapshot.currentExercise.sets.filter(isLoggedSet) } : snapshot.currentExercise;
      const recordingUnit = draft.requestUnit ?? (draft.requestId ? undefined : state.unitSystem);
      if (!recordingUnit) throw new Error("This saved draft has no recorded unit. Check the displayed units, then save again.");
      const exercise = state.exercises.find((item) => item.id === draft.exerciseId);
      if (endAfterSave && !hasEnteredSets(draft.sets)) {
        if (draft.requestId) throw new Error("A save is pending. Retry it before discarding or finishing this workout.");
        await finish(snapshot);
        return true;
      }
      if (!exercise) throw new Error("Choose an exercise and enter working sets first.");
      const recordingLoadType = getExerciseLoadType(exercise);
      const machineProfileId = isMachineLoadType(recordingLoadType) ? draft.machineProfileId : null;
      const recordingContext = { exerciseId: exercise.id, workoutDate: snapshot.workoutDate, machineProfileId, unitSystem: recordingUnit };
      // Saving is the performed signal: every set with reps and load is confirmed here, so there is
      // no per-set tap. Confirmation fingerprints the values, so a retry confirms identically.
      const partial = draft.sets.findIndex((set) => (set.reps.trim() || set.weight.trim()) && !canConfirmGuidedObservation(set));
      if (partial >= 0) throw new Error(`Set ${partial + 1} needs both reps and load. Fill it in or delete it.`);
      const performed = { ...draft, sets: draft.sets.map((set) => canConfirmGuidedObservation(set) ? confirmGuidedObservation(finalizeSetCapture(set), recordingContext) : set) };
      assertGuidedObservationsConfirmed(performed.sets, recordingContext);
      const requestId = draft.requestId ?? createRequestId();
      if (!draft.requestId) newRequestId = requestId;
      const attempt: GuidedCommitAttempt = {
        workoutId: snapshot.startedAt, workoutDate: snapshot.workoutDate, unitSystem: recordingUnit,
        draft: { ...withPrescription(snapshot, performed), requestId, requestUnit: recordingUnit }
      };
      // Optimistic state may contain an identity whose previous draft write failed.
      // Establish the exact durable retry payload before every canonical attempt.
      if (!draft.requestId || state.activeWorkoutDirty || !sameGuidedExerciseDraft(draft, attempt.draft)) await updateActiveWorkout({ ...snapshot, currentExercise: attempt.draft });
      const prepared = useFitnessStore.getState();
      if (prepared.currentUser?.id !== state.currentUser?.id) throw new Error("Your account changed. Review your workout before retrying.");
      if (!prepared.activeWorkout || prepared.activeWorkout.startedAt !== attempt.workoutId
        || prepared.activeWorkout.workoutDate !== attempt.workoutDate || prepared.activeWorkout.currentExercise.requestUnit !== attempt.unitSystem
        || !sameGuidedExerciseDraft(prepared.activeWorkout.currentExercise, attempt.draft)) {
        throw new Error("Your draft changed while preparing the save. Review it before retrying; no new observation was recorded by this attempt.");
      }
      const sessionId = await saveWorkout({
        origin: "guided",
        expectedActive: prepared.activeWorkout,
        requestId,
        unitSystem: recordingUnit,
        exerciseId: exercise.id,
        workoutDate: snapshot.workoutDate,
        notes: draft.notes,
        machineProfileId,
        sets: performed.sets
      });
      canonicalCommitted = true;
      const latest = useFitnessStore.getState();
      if (latest.currentUser?.id !== state.currentUser?.id) throw new Error("Exercise saved. Your account changed while saving; the current account's draft was kept.");
      if (!latest.activeWorkout) throw new Error("Exercise saved. The active workout was already closed; review the saved entry in Logs.");
      if (latest.activeWorkout.workoutId !== snapshot.workoutId || latest.activeWorkout.startedAt !== snapshot.startedAt) {
        throw new Error("Exercise saved. Your active workout changed while saving; the newer workout was kept.");
      }
      const recordedEntry = latest.activeWorkout.completedExercises.find((entry) => entry.sessionId === sessionId && entry.exerciseId === exercise.id);
      if (!recordedEntry) throw new Error("This entry was already recorded by an earlier attempt. Its original data was preserved; review it in Logs before reconciling this draft.");
      if (endAfterSave && !latest.activeWorkout.currentExercise.exerciseId) {
        await finish(latest.activeWorkout);
        return true;
      }
      if (latest.activeWorkout.currentExercise.exerciseId) setError("Exercise saved. A newer draft was kept and the workout remains open; review it before continuing.");
      return true;
    } catch (caught) {
      // Validation of a reused request proves nothing about its earlier uncertain attempt.
      if (caught instanceof WorkoutValidationError && newRequestId && !canonicalCommitted) {
        const latest = useFitnessStore.getState().activeWorkout;
        if (latest?.startedAt === workout.startedAt && latest.currentExercise.requestId === newRequestId) {
          try {
            await updateActiveWorkout({ ...latest, currentExercise: { ...latest.currentExercise, requestId: undefined, requestUnit: undefined } });
          } catch (releaseError) {
            setError(`${errorMessage(caught)} ${errorMessage(releaseError)}`);
            return false;
          }
        }
      }
      setError(errorMessage(caught));
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function finish(completedWorkout = useFitnessStore.getState().activeWorkout) {
    if (!completedWorkout || completedWorkout.startedAt !== workout.startedAt) throw new Error("Your active workout changed. Review it before finishing.");
    if (!completedWorkout.completedExercises.length) {
      await finishActiveWorkout();
      setConfirmEnd(false);
      // iPhone: a plain pop back to Home can leave this flow screen's last frame on top of the next workout.
      if (isIron) openRoute("Home");
      else navigation.navigate("Home");
      return;
    }
    const finishedAt = new Date().toISOString();
    const summary: CompletedGuidedWorkout = {
      ...completedWorkout,
      id: completedWorkout.startedAt,
      finishedAt
    };
    if (!completedWorkout.workoutId) throw new Error("The saved workout identity is unavailable. Reload and review the draft before finishing.");
    await finishActiveWorkout(summary);
    await rememberTemplateExercises(completedWorkout);
    setConfirmEnd(false);
    // Phones open the completion sheet; Done there returns to Today.
    navigation.navigate("WorkoutSummary", isIron ? { workoutId: completedWorkout.workoutId, complete: true } : { workoutId: completedWorkout.workoutId });
  }

  /** The template learns today's exercises and order. The workout itself is already saved, so this cannot fail it. */
  async function rememberTemplateExercises(finished: ActiveWorkout) {
    const lists = learnedTemplateLists(finished, useFitnessStore.getState().templateExercises ?? {});
    if (!Object.keys(lists).length) return;
    try { await saveTemplateExercises(lists); }
    catch { useFitnessStore.setState({ operationNotice: "Workout saved. Its exercise list could not be remembered for next time." }); }
  }

  /** Logs the dialed set; holding Done makes it the last, dropping the sets still waiting. */
  function logFlowSet(last = false) {
    if (flowRow === null || !dialValues) return;
    primeRestAlerts();
    const at = new Date().toISOString();
    const row = flowRow;
    const load = formatFlowLoad(dialValues.weight);
    const reps = String(dialValues.reps);
    persist((active) => {
      const draft = active.currentExercise;
      if (nextFlowRow(draft.sets) !== row) return active;
      const original = draft.sets[row];
      // A different load carries down to the waiting rows that shared the planned load; they stay suggestions.
      const logged = draft.sets.map((set, index) => {
        if (index === row) return flowCapturedSet(set, { reps, weight: load }, at);
        if (index < row || isLoggedSet(set) || Boolean(set.isWarmup) !== Boolean(original.isWarmup) || (set.weight.trim() && set.weight !== original.weight)) return set;
        return plannedSuggestion({ ...set, weight: load });
      });
      const sets = last ? logged.filter(isLoggedSet) : logged;
      const restPeriod: WorkoutRest = { startedAt: at, seconds: targetsFor(active, draft.exerciseId).restSeconds ?? guidedWorkoutPreferences.restSeconds, exerciseId: draft.exerciseId, setIndex: row };
      return afterFlowSet({ ...active, currentExercise: withPrescription(active, { ...draft, sets, requestUnit: draft.requestUnit ?? unitSystem }) }, restPeriod);
    });
  }

  /** What today's split day plans for an exercise: sets, reps, rest and a note, any of which may be missing. */
  function targetsFor(active: Pick<ActiveWorkout, "plannedMuscles" | "templateId">, exerciseId: number | null | undefined) {
    return plannedExerciseTargets(exerciseId, plannedTemplateExercises(templateExercises ?? {}, active.plannedMuscles, active.templateId));
  }

  /** Whether a slot's exercise still has sets to do: the open one, a set-aside one, or one not started. */
  function setsLeft(active: ActiveWorkout, slotId: string) {
    const draft = active.currentExercise.slotId === slotId ? active.currentExercise : active.parkedExercises?.find((item) => item.slotId === slotId);
    return draft ? nextFlowRow(draft.sets) !== null : true;
  }

  /** After a set a superset goes straight to the next partner with sets left, resting once per round; anything else rests. */
  function afterFlowSet(active: ActiveWorkout, restPeriod: WorkoutRest): ActiveWorkout {
    const slotId = active.currentExercise.slotId;
    const group = supersetSlots(active, slotId);
    if (!slotId || !group.length) return { ...active, rest: restPeriod };
    const next = supersetNext(group.map((slot) => slot.id), slotId, (id) => setsLeft(active, id));
    const moved = next.slotId && next.slotId !== slotId ? switchToSlot(active, next.slotId) : active;
    return { ...moved, rest: next.rest ? restPeriod : null };
  }

  /** "That was the last set": the waiting sets are dropped. A superset carries on with a partner that has sets left. */
  function endCurrentHere() {
    persist((active) => {
      const draft = active.currentExercise;
      const sets = draft.sets.filter(isLoggedSet);
      if (!sets.length || sets.length === draft.sets.length) return active;
      const ended = { ...active, currentExercise: withPrescription(active, { ...draft, sets }) };
      const group = supersetSlots(ended, draft.slotId);
      if (!draft.slotId || !group.length) return ended;
      const next = supersetNext(group.map((slot) => slot.id), draft.slotId, (id) => id !== draft.slotId && setsLeft(ended, id));
      return next.slotId ? switchToSlot(ended, next.slotId) : ended;
    });
  }

  /** Drops the open exercise from today's plan before any set of it is logged. */
  function skipCurrentToday() {
    if (current.slotId) removeSlot(current.slotId);
    else persist((active) => ({ ...active, currentExercise: emptyActiveExercise() }));
  }

  /**
   * Opens a planned slot. The open exercise, if started, is set aside with its
   * slot (a superset partner between its sets), or is let go if untouched.
   */
  function switchToSlot(active: ActiveWorkout, slotId: string): ActiveWorkout {
    const slot = active.slots?.find((item) => item.id === slotId);
    if (!slot) return active;
    const draft = active.currentExercise;
    const parked = active.parkedExercises ?? [];
    const resumed = parked.find((item) => item.slotId === slotId);
    const keep = draft.slotId && draft.exerciseId !== null && hasLoggedSets(draft.sets) ? [draft] : [];
    const parkedExercises = [...parked.filter((item) => item.slotId !== slotId && item.slotId !== draft.slotId), ...keep];
    const opened = resumed ?? withPrescription(active, { ...draft, ...exerciseDraft(slot.exerciseId, slot) });
    return { ...active, currentExercise: opened, parkedExercises };
  }

  /** Finish: the open exercise and any set-aside one with logged sets are saved first. Nothing else opens meanwhile. */
  async function finishAll() {
    if (closing.current) return;
    closing.current = true;
    try {
      for (let guard = 0; guard < 12; guard += 1) {
        const latest = useFitnessStore.getState().activeWorkout;
        if (!latest || latest.startedAt !== workout.startedAt) return;
        const draft = latest.currentExercise;
        if (draft.exerciseId !== null && (draft.requestId || hasLoggedSets(draft.sets))) {
          if (!(await completeCurrent(false))) return;
          const after = useFitnessStore.getState().activeWorkout?.currentExercise;
          if (after?.exerciseId === draft.exerciseId && after.slotId === draft.slotId) return;
          continue;
        }
        const waiting = latest.parkedExercises?.find((item) => hasLoggedSets(item.sets));
        if (!waiting) break;
        try {
          await updateActiveWorkout({ ...latest, currentExercise: waiting, parkedExercises: latest.parkedExercises!.filter((item) => item !== waiting) });
        } catch (caught) {
          setError(errorMessage(caught));
          return;
        }
      }
      await finishFromAction();
    } finally {
      closing.current = false;
    }
  }

  /** Discarding retires the workout and deletes what it saved; it is confirmed by holding. */
  async function discardWorkout() {
    if (closing.current || savingRef.current || useFitnessStore.getState().activeWorkoutFinalizing || useFitnessStore.getState().activeDraftConflict) return;
    const latest = useFitnessStore.getState().activeWorkout;
    if (!latest || latest.startedAt !== workout.startedAt) return;
    if (latest.currentExercise.requestId) {
      setError("A save is pending. Retry it before discarding or finishing this workout.");
      return;
    }
    const sessionIds = latest.completedExercises.map((entry) => entry.sessionId).filter((id): id is number => Number.isSafeInteger(id));
    closing.current = true;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await finishActiveWorkout();
      let kept = 0;
      for (const sessionId of sessionIds) {
        try { await deleteWorkoutLog(sessionId); } catch { kept += 1; }
      }
      if (kept) useFitnessStore.setState({ operationNotice: `Workout discarded. ${kept} saved ${kept === 1 ? "exercise" : "exercises"} could not be deleted; remove ${kept === 1 ? "it" : "them"} in History.` });
      // iPhone: a plain pop back to Home can leave this flow screen's last frame on top of the next workout.
      if (isIron) openRoute("Home");
      else navigation.navigate("Home");
    } catch (caught) {
      closing.current = false;
      setError(errorMessage(caught));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  /** Remembers the weight dial's step for this exercise on this machine. */
  function saveLoadStep(step: number) {
    if (!loadStepId) return;
    const preferences = useFitnessStore.getState().guidedWorkoutPreferences;
    void saveGuidedWorkoutPreferences({ ...preferences, loadSteps: { ...preferences.loadSteps, [loadStepId]: step } })
      .catch((caught) => setError(errorMessage(caught)));
  }

  /** Saves the corrected values of a reopened set, keeping when it was performed. */
  function saveEditedSet() {
    if (editing === null || !dialValues) return;
    const row = editing;
    const load = formatFlowLoad(dialValues.weight);
    const reps = String(dialValues.reps);
    persist((active) => {
      const draft = active.currentExercise;
      if (!draft.sets[row] || !isLoggedSet(draft.sets[row])) return active;
      const sets = draft.sets.map((set, index) => index === row ? flowCapturedSet(set, { reps, weight: load }, set.performedAt ?? new Date().toISOString()) : set);
      return { ...active, currentExercise: withPrescription(active, { ...draft, sets }) };
    });
    setEditingRow(null);
  }

  /** Puts a reopened set back in the queue, e.g. after an accidental Done. */
  function unlogEditedSet() {
    if (editing === null) return;
    const row = editing;
    persist((active) => {
      const draft = active.currentExercise;
      const sets = stampSetCapture(draft.sets.map((set, index) => index === row ? { ...set, reps: "" } : set), new Date().toISOString());
      const rest = active.rest?.exerciseId === draft.exerciseId && active.rest?.setIndex === row ? null : active.rest;
      return { ...active, rest, currentExercise: withPrescription(active, { ...draft, sets }) };
    });
    setEditingRow(null);
  }

  function flowWeightCaption() {
    return loadType === "bodyweight_plus_load" ? `${unitSystem} added` : loadType === "bodyweight_minus_assistance" ? `${unitSystem} assist` : unitSystem;
  }

  /** A working set goes at the end; a warm-up is the next set, at about half the working load. */
  function addFlowSet(warmup = false) {
    persist((active) => {
      const draft = active.currentExercise;
      const lastWorking = [...draft.sets].reverse().find((set) => !set.isWarmup);
      if (!warmup) return { ...active, currentExercise: withPrescription(active, { ...draft, sets: [...draft.sets, { reps: "", weight: lastWorking?.weight ?? "" }] }) };
      const at = nextFlowRow(draft.sets) ?? draft.sets.length;
      const working = Number(draft.sets.slice(at).find((set) => !set.isWarmup)?.weight || lastWorking?.weight || 0);
      const weight = working > 0 ? formatFlowLoad(Math.round(working * 0.5 / flowStep) * flowStep) : "";
      const sets = [...draft.sets.slice(0, at), { reps: "", weight, isWarmup: true }, ...draft.sets.slice(at)];
      return { ...active, currentExercise: withPrescription(active, { ...draft, sets }) };
    });
  }

  /** Winding the rest ring: this rest now ends this many seconds from now, within 1:30 to 5:00 in all. The next rest starts at the setting again. */
  function setRestRemaining(seconds: number) {
    persist((active) => {
      if (!active.rest) return active;
      const elapsed = Math.max(0, (Date.now() - Date.parse(active.rest.startedAt)) / 1000);
      if (isIron) {
        const phoneLength = adjustedRestLength(elapsed, seconds);
        return { ...active, rest: phoneLength === null ? null : { ...active.rest, seconds: phoneLength } };
      }
      const length = Math.round(Math.min(restLimits.max, Math.max(restLimits.min, elapsed + Math.max(0, seconds))));
      return { ...active, rest: { ...active.rest, seconds: length } };
    });
  }

  function endRest() {
    persist((active) => ({ ...active, rest: null }));
  }

  /** The history sheet: every session of the open exercise, newest first, each with its sets and note. */
  function historyList() {
    if (!history.length) return <Body style={styles.planMeta}>No earlier sessions of this exercise yet.</Body>;
    const loaded = !isBodyweightLoadType(loadType);
    const best = (entry: (typeof history)[number]) => loaded
      ? Math.max(0, ...entry.sets.filter((set) => !set.warmup && set.weight > 0 && set.reps > 0).map((set) => calculateEstimated1RM(set.weight, set.reps))) : 0;
    const bests = history.map(best);
    const top = Math.max(0, ...bests);
    return <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.focusSheet} {...keyboardDismissProps} showsVerticalScrollIndicator={false}>
      <Body style={styles.planMeta}>{`${history.length} ${history.length === 1 ? "session" : "sessions"}${loaded && top > 0 ? ` · best ${isIron ? "estimated max" : "e1RM"} ${formatFlowLoad(Math.round(weightFromStorageUnit(top, unitSystem)))} ${unitSystem}` : ""}`}</Body>
      {history.map((entry, index) => {
        const machine = entry.machineProfileId ? machineProfiles.find((profile) => profile.id === entry.machineProfileId)?.label ?? null : null;
        let working = 0;
        const names = entry.sets.map((set) => set.warmup ? "Warm-up" : `Set ${++working}`);
        return <View key={entry.sessionId} accessible style={styles.historyCard}
          accessibilityLabel={`${formatWeekdayShort(entry.date)}, ${timeAgo(entry.date, workout.workoutDate)}${machine ? `, ${machine}` : ""}. ${entry.sets.map((set, setIndex) => `${names[setIndex]} ${flowSetText(set)}`).join(", ")}${entry.notes ? `. Note: ${entry.notes}` : ""}`}>
          <View style={styles.summaryRow}>
            <Body numberOfLines={1} style={[styles.altName, styles.flex]}>{formatWeekdayShort(entry.date)}</Body>
            <Body style={styles.planMeta}>{[machine, bests[index] > 0 && bests[index] === top ? "Best" : null, shortAgo(entry.date, workout.workoutDate)].filter(Boolean).join(" · ")}</Body>
          </View>
          {entry.sets.map((set, setIndex) => <View key={setIndex} style={styles.historySet}>
            <Body style={styles.planMeta}>{names[setIndex]}</Body>
            <Body style={[styles.historySetValue, set.warmup && styles.historyWarmup]}>{flowSetText(set)}</Body>
          </View>)}
          {entry.notes ? <Body style={styles.historyNote}>{entry.notes}</Body> : null}
        </View>;
      })}
    </ScrollView>;
  }

  /** Flow mode: one full-screen step at a time (plan, set, rest), with nothing else of the app visible. */
  function focusView() {
    const exerciseName = selectedExercise?.name ?? "Exercise";
    const currentTargets = targetsFor(workout, selectedExercise?.id);
    const targetLine = exerciseTargetSummary(currentTargets);
    const savedCount = activeWorkout.completedExercises.length;
    const parkedLogged = (activeWorkout.parkedExercises ?? []).some((draft) => hasLoggedSets(draft.sets));
    const anythingDone = savedCount > 0 || loggedSetCount > 0 || parkedLogged;
    const menuStatus = [savedCount ? `${savedCount} ${savedCount === 1 ? "exercise" : "exercises"} saved` : "Nothing saved yet",
      selectedExercise && loggedSetCount ? `${exerciseName} has ${loggedSetCount} ${loggedSetCount === 1 ? "set" : "sets"}` : null].filter(Boolean).join(" · ");
    const position = progress.length ? `${Math.min(currentPosition, progress.length)} / ${progress.length}` : null;
    const blocked = draftConflict || Boolean(recoveredDrafts?.length);
    const stepKey = blocked ? "blocked" : needsPlan ? "plan" : String(current.slotId ?? current.exerciseId ?? (nextSlot ? "opening" : "end"));
    let body: ReactNode;
    if (blocked) {
      body = <View style={styles.focusCenter}>
        <SectionTitle>This workout needs a quick review</SectionTitle>
        <Body style={styles.focusMeta}>A newer or recovered draft exists. Your entered values are kept; review them in the full workout view.</Body>
        <Pressable accessibilityRole="button" onPress={() => openRoute("ActiveWorkout")} style={pressableFeedback(styles.primaryButton)}>
          <Body style={styles.primaryText}>Open full view</Body>
        </Pressable>
      </View>;
    } else if (needsPlan && isIron) {
      body = <>
        <Text accessibilityRole="header" style={styles.phoneTitle}>What are you doing today?</Text>
        <Body style={styles.focusMeta}>{workout.templateId ? "Pick your exercises in order. Next time this day starts with the same list." : "Pick your exercises in order, or start with one and add more as you go."}</Body>
        <SearchableExercisePicker exercises={exercises} caption="" disabled={recordingLocked} picked={planPicks}
          onSelect={(id) => setPlanPicks((picks) => picks.includes(id) ? picks.filter((item) => item !== id) : [...picks, id])}
          onCreate={createCustomExercise} defaultMuscle={newExerciseMuscle} suggested={newcomer.length ? newcomer : suggested}
          suggestedLabel={newcomer.length ? "Good to start with" : activeWorkout.plannedMuscles.length ? `Suggested for ${activeWorkout.plannedMuscles.join(" and ")}` : "Suggested"} />
      </>;
    } else if (needsPlan) {
      body = <ScrollView contentContainerStyle={styles.focusScroll} {...keyboardScrollProps} showsVerticalScrollIndicator={false}>
        {planBuilder}
        <Pressable accessibilityRole="button" onPress={() => setExerciseSheet(true)} style={pressableFeedback(styles.focusLink)}>
          <Body style={styles.focusLinkText}>Or choose one exercise at a time</Body>
        </Pressable>
      </ScrollView>;
    } else if (!selectedExercise) {
      body = nextSlot ? <View style={styles.focusCenter}><Body style={styles.focusMeta}>Opening {nextSlotName ?? "the next exercise"}…</Body></View>
        : <View style={styles.focusCenter}>
          <SectionTitle>{activeWorkout.completedExercises.length ? "That's everything planned" : "Choose an exercise"}</SectionTitle>
          <Body style={styles.focusMeta}>{activeWorkout.completedExercises.length
            ? `${activeWorkout.completedExercises.length} ${activeWorkout.completedExercises.length === 1 ? "exercise" : "exercises"} saved. Finish, or add one more.`
            : "Pick what you are doing first."}</Body>
          {activeWorkout.completedExercises.length ? <Pressable accessibilityRole="button" disabled={recordingLocked} onPress={() => void finishFromAction()} style={pressableFeedback(styles.primaryButton)}>
            <Body style={styles.primaryText}>{recordingLocked ? "Finishing…" : "Finish workout"}</Body>
          </Pressable> : null}
          <Pressable accessibilityRole="button" disabled={recordingLocked} onPress={() => openExerciseSheet("add")} style={pressableFeedback(styles.secondaryButton)}>
            <Body style={styles.buttonText}>{activeWorkout.completedExercises.length ? "Add an exercise" : "Choose exercise"}</Body>
          </Pressable>
          {error ? <Body style={styles.error}>{error}</Body> : null}
        </View>;
    } else if (pendingSave) {
      body = <View style={styles.focusCenter}>
        <SectionTitle>{exerciseName}</SectionTitle>
        <Body style={styles.focusMeta}>{recordingLocked ? `Saving ${exerciseName}…` : error ?? "This exercise has not saved yet. Your sets are kept."}</Body>
        {!recordingLocked ? <Pressable accessibilityRole="button" onPress={() => void completeCurrent(false)} style={pressableFeedback(styles.primaryButton)}>
          <Body style={styles.primaryText}>Retry save</Body>
        </Pressable> : null}
      </View>;
    } else {
      body = <>
        <Pressable accessibilityRole="button" accessibilityLabel={`${exerciseName}${partners.length ? `, superset with ${partners.join(" and ")}` : ""}. Change exercise`}
          disabled={recordingLocked} onPress={() => setExerciseSheet(true)} style={pressableFeedback([styles.focusTitle, partners.length > 0 && styles.focusTitleGrouped])}>
          {isIron ? <Label numberOfLines={1} style={styles.ironKicker}>{[selectedExercise.primary_muscle, ironEquipment(loadType, selectedExercise.name)].filter(Boolean).join(" · ")}</Label> : null}
          <View style={styles.focusTitleRow}>
            <Body numberOfLines={isIron ? 1 : 2} adjustsFontSizeToFit={isIron} minimumFontScale={0.55} style={styles.focusTitleText}>{exerciseName}</Body>
            <ChevronDown size={18} color={palette.muted} />
          </View>
          {partners.length ? <Body numberOfLines={1} style={styles.focusSuperset}>Superset with {partners.join(" and ")}</Body> : null}
          {targetLine ? <Body numberOfLines={1} style={styles.focusTarget}>{targetLine}</Body> : null}
          {/* The flow budget (flowLayout.ts) has room for the note only outside a superset, on one line while a set is being fixed. */}
          {currentTargets.note && !partners.length ? <Body numberOfLines={editing !== null ? 1 : 2} style={styles.focusTargetNote}>{currentTargets.note}</Body> : null}
        </Pressable>
        {current.sets.length ? <FlowSetLogger
          fill
          sets={current.sets}
          row={editing ?? flowRow}
          weight={dialValues?.weight ?? 0}
          reps={dialValues?.reps ?? 1}
          weightStep={flowStep}
          weightCaption={flowWeightCaption()}
          formatLoad={formatFlowLoad}
          editing={editing !== null}
          loadGhost={flowLoadGhost({ exerciseName: selectedExercise.name, loadType, unitSystem, profile: isMachineLoadType(loadType) ? selectedMachineProfile : null,
            barWeight: Number(current.barWeight) })}
          rest={restActive && rest && editing === null ? {
            remaining: restRemaining, total: rest.seconds,
            next: flowRow !== null && dialValues ? `${formatFlowLoad(dialValues.weight)} × ${dialValues.reps}` : null,
            nextExercise: flowRow === null ? nextSlotName : null,
            canAddSet: flowRow === null,
            canEnd: flowRow !== null && loggedSetCount > 0
          } : null}
          status={exerciseLogged && editing === null ? `Saving ${exerciseName}…` : null}
          disabled={recordingLocked}
          onChange={(values) => setFlowValues({ key: dialKey, ...values })}
          onLog={editing !== null ? saveEditedSet : () => logFlowSet()}
          onLogLast={() => logFlowSet(true)}
          onEndExercise={endCurrentHere}
          onSkipRest={endRest}
          note={current.notes}
          onNote={() => setNoteOpen(true)}
          lastTime={lastTime}
          onLastTimePress={() => setHistorySheet(true)}
          stepChoices={loadStepChoices(unitSystem)}
          onStepChange={saveLoadStep}
          machine={machineLoad ? { label: selectedMachineProfile?.label ?? "Pick machine", onPress: () => setMachineSheet(true) } : null}
          onAddSet={addFlowSet}
          onAdjustRest={setRestRemaining}
          onEditSet={(row) => { setFlowValues(null); setEditingRow({ exercise: exerciseKey, row }); }}
          onUnlog={unlogEditedSet}
          onCancelEdit={() => setEditingRow(null)}
          nextLabel={partners.length ? null : nextSlotName}
          toBeat={bestPerformance ? formatFlowLoad(Math.round(weightFromStorageUnit(bestPerformance.estimated1RM, unitSystem))) : null}
        /> : <View style={styles.focusCenter}>
          <Pressable accessibilityRole="button" onPress={() => addFlowSet()} style={pressableFeedback(styles.primaryButton)}>
            <Body style={styles.primaryText}>Add a set</Body>
          </Pressable>
        </View>}
        {error ? <Body style={styles.error}>{error}</Body> : null}
      </>;
    }

    const sheets = (
      <>
        <SheetModal visible={focusMenu} transparent animationType="none" statusBarTranslucent onRequestClose={() => { setFocusMenu(false); setFinishAsk(false); }} onDismiss={runAfterMenu}>
          {isIron ? phoneMenuSheet(anythingDone, savedCount) : <BottomSheet title="Workout" closeLabel="Keep going" onClose={() => setFocusMenu(false)}>
            <View style={styles.focusSheet}>
              <Body style={styles.focusMeta}>{menuStatus}</Body>
              <Pressable accessibilityRole="button" disabled={recordingLocked} onPress={() => closeMenuThen(() => {
                void (anythingDone ? finishAll() : finishFromAction());
              })} style={pressableFeedback(styles.primaryButton)}>
                <Body style={styles.primaryText}>{anythingDone ? "Finish workout" : "Discard workout"}</Body>
              </Pressable>
              {selectedExercise && !pendingSave && loggedSetCount > 0 && flowRow !== null ? <Pressable accessibilityRole="button" disabled={recordingLocked}
                onPress={() => { setFocusMenu(false); endCurrentHere(); }} style={pressableFeedback(styles.secondaryButton)}>
                <Body style={styles.buttonText}>{`End ${exerciseName} here${nextSlotName && !partners.length ? ` · next ${nextSlotName}` : ""}`}</Body>
              </Pressable> : selectedExercise && !pendingSave && loggedSetCount === 0 ? <Pressable accessibilityRole="button" disabled={recordingLocked}
                onPress={() => { setFocusMenu(false); skipCurrentToday(); }} style={pressableFeedback(styles.secondaryButton)}>
                <Body style={styles.buttonText}>{`Skip ${exerciseName} today`}</Body>
              </Pressable> : null}
              <Pressable accessibilityRole="button" onPress={() => closeMenuThen(() => openRoute("Home"))} style={pressableFeedback(styles.secondaryButton)}>
                <Body style={styles.buttonText}>{isIron ? "Minimise · workout keeps running" : "Leave flow · workout keeps running"}</Body>
              </Pressable>
              {/* Phones have one logger: sets are fixed by tapping them in the table. */}
              {isIron ? null : <Pressable accessibilityRole="button" onPress={() => closeMenuThen(() => openRoute("ActiveWorkout"))} style={pressableFeedback(styles.secondaryButton)}>
                <Body style={styles.buttonText}>Edit sets in the full view</Body>
              </Pressable>}
              {anythingDone ? <>
                <HoldButton label="Hold to discard workout" disabled={recordingLocked} onConfirm={() => closeMenuThen(() => { void discardWorkout(); })} />
                <Body style={styles.planMeta}>{savedCount
                  ? `Discarding deletes the ${savedCount === 1 ? "saved exercise" : `${savedCount} saved exercises`} too.`
                  : "Discarding drops the sets logged so far."}</Body>
              </> : null}
            </View>
          </BottomSheet>}
        </SheetModal>
        <SheetModal visible={exerciseSheet} transparent animationType="none" statusBarTranslucent onRequestClose={() => setExerciseSheet(false)}>
          {isIron ? phoneExerciseSheet() : <BottomSheet title="Exercises" onClose={() => setExerciseSheet(false)}>
            <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.focusSheet} {...keyboardDismissProps} showsVerticalScrollIndicator={false}>
              {progress.length ? planStrip : null}
              {selectedExercise && !pendingSave ? <View style={styles.swapCard}>
                <Body style={styles.swapText}>{loggedSetCount
                  ? `Pick one below to swap. Your ${loggedSetCount} ${exerciseName} ${loggedSetCount === 1 ? "set is" : "sets are"} saved first.`
                  : "Pick one below to swap."}</Body>
                {!loggedSetCount && current.slotId ? <View style={styles.segment}>
                  {(["skip", "later"] as const).map((mode) => <Pressable key={mode} accessibilityRole="button" accessibilityState={{ selected: swapMode === mode }}
                    onPress={() => setSwapMode(mode)} style={pressableFeedback([styles.segmentItem, swapMode === mode && styles.segmentItemOn])}>
                    <Body numberOfLines={1} style={[styles.segmentText, swapMode === mode && styles.segmentTextOn]}>{mode === "skip" ? `Skip ${exerciseName}` : "Do it later"}</Body>
                  </Pressable>)}
                </View> : null}
              </View> : null}
              {selectedExercise && !pendingSave && alternatives.length ? <>
                <Label>Instead of {exerciseName} · {selectedExercise.primary_muscle}</Label>
                <View style={styles.altList}>
                  {alternatives.map((item, index) => <Pressable key={item.exercise.id} accessibilityRole="button" accessibilityLabel={`Swap to ${item.exercise.name}, last ${item.detail}`}
                    disabled={recordingLocked} onPress={() => swapTo(item.exercise.id)} style={pressableFeedback([styles.altRow, index > 0 && styles.altRowBorder])}>
                    <Body numberOfLines={1} style={styles.altName}>{item.exercise.name}</Body>
                    <Body style={styles.planMeta}>{item.detail}</Body>
                  </Pressable>)}
                </View>
              </> : null}
              <SearchableExercisePicker exercises={exercises} caption={selectedExercise ? "Or search everything" : "Choose an exercise"} disabled={recordingLocked || pendingSave}
                onSelect={swapTo}
                onCreate={createCustomExercise} defaultMuscle={newExerciseMuscle} suggested={suggested}
                suggestedLabel={activeWorkout.plannedMuscles.length ? `Suggested for ${activeWorkout.plannedMuscles.join(" / ")}` : "Suggested"} />
            </ScrollView>
          </BottomSheet>}
        </SheetModal>
        <SheetModal visible={machineSheet} transparent animationType="none" statusBarTranslucent onRequestClose={() => setMachineSheet(false)}>
          <BottomSheet title="Machine" eyebrow={exerciseName} closeLabel="Done" onClose={() => setMachineSheet(false)}>
            <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.focusSheet} {...keyboardDismissProps}>
              <Body style={styles.planMeta}>{isIron ? "Optional. Name the machine you use and its weights and records stay separate from other machines." : "The machine sets the weight stack picture and the dial's step. Each machine keeps its own history."}</Body>
              {selectedExercise ? <MachineProfilePanel embedded={isIron} profiles={exerciseMachineProfiles} selectedProfileId={current.machineProfileId} exerciseId={selectedExercise.id}
                exerciseName={selectedExercise.name} unitSystem={unitSystem} lastLoad={lastMachineLoad}
                onSelectProfile={(machineProfileId) => updateDraft({ machineProfileId })} onSaveProfile={saveMachineProfile} onDeleteProfile={deleteMachineProfile} /> : null}
            </ScrollView>
          </BottomSheet>
        </SheetModal>
        <SheetModal visible={historySheet} transparent animationType="none" statusBarTranslucent onRequestClose={() => setHistorySheet(false)}>
          <BottomSheet title={isIron ? "Earlier sessions" : "History"} eyebrow={exerciseName} closeLabel="Done" onClose={() => setHistorySheet(false)}>
            {historyList()}
          </BottomSheet>
        </SheetModal>
        <SheetModal visible={noteOpen} transparent animationType="none" statusBarTranslucent onRequestClose={() => setNoteOpen(false)}>
          <BottomSheet title="Note" eyebrow={exerciseName} closeLabel="Done" onClose={() => setNoteOpen(false)}>
            <View style={styles.focusSheet}>
              <TextInput accessibilityLabel={`Note for ${exerciseName}`} autoFocus multiline value={current.notes} editable={!recordingLocked && !pendingSave}
                onChangeText={(notes) => updateDraft({ notes })} placeholder="Seat height, grip, how it felt" placeholderTextColor={palette.muted} style={[styles.input, styles.focusNote, isIron && { borderWidth: 0 }]} />
              <Pressable accessibilityRole="button" onPress={() => setNoteOpen(false)} style={pressableFeedback(styles.primaryButton)}>
                <Body style={styles.primaryText}>Done</Body>
              </Pressable>
            </View>
          </BottomSheet>
        </SheetModal>
        {isIron ? setOptionsSheet() : null}
        {isIron ? weightStepSheet() : null}
        {isIron ? doneExerciseSheet() : null}
      </>
    );
    if (isIron) {
      const special = blocked || needsPlan || !selectedExercise || pendingSave || !current.sets.length;
      const footer = needsPlan && !blocked ? <Button label={planPicks.length ? `Start with ${planPicks.length} ${planPicks.length === 1 ? "exercise" : "exercises"}` : "Pick an exercise to start"} variant="primary" size="lg" fullWidth
        disabled={!planPicks.length || recordingLocked} onPress={startPlan} /> : null;
      return hybridLogger(special ? <View style={styles.phoneSpecial}>{current.sets.length || !selectedExercise || pendingSave || blocked || needsPlan ? body : <View style={styles.focusCenter}>
        <Pressable accessibilityRole="button" onPress={() => addFlowSet()} style={pressableFeedback(styles.primaryButton)}>
          <Body style={styles.primaryText}>Add a set</Body>
        </Pressable>
      </View>}</View> : null, sheets, anythingDone, footer);
    }
    return (
      <FocusShell startedAt={activeWorkout.startedAt} now={clock} position={position} onClose={() => setFocusMenu(true)} stepKey={stepKey}
        onMinimise={() => openRoute("Home")} liftLabel={progress.length ? `Lift ${Math.min(currentPosition, progress.length)} of ${progress.length}` : null}>
        {body}
        {sheets}
      </FocusShell>
    );
  }

  /** Set options (the ⋯ beside the main button): runs the next step once the sheet has gone, like the workout menu. */
  function closeOptionsThen(next: () => void) {
    setSetOptions(false);
    if (Platform.OS !== "ios") return next();
    afterOptions.current = next;
    setTimeout(runAfterOptions, 600);
  }
  function runAfterOptions() {
    const next = afterOptions.current;
    afterOptions.current = null;
    next?.();
  }

  /** Opens the exercise sheet for one job. */
  function openExerciseSheet(mode: "swap" | "add" | "plan") {
    setSheetMode(mode === "swap" && !selectedExercise ? "add" : mode);
    setAddPicks([]);
    setExerciseSheet(true);
  }

  /** Phones: everything about the workout as a whole, or the question Finish asks while sets are left. */
  function phoneMenuSheet(anythingDone: boolean, savedCount: number) {
    const exerciseName = selectedExercise?.name ?? "Exercise";
    const close = () => { setFocusMenu(false); setFinishAsk(false); };
    const { done, left } = workoutSetCounts();
    if (finishAsk) {
      return <BottomSheet title="Finish with sets left?" closeLabel="Keep going" onClose={close}>
        <View style={styles.focusSheet}>
          <Body style={styles.focusMeta}>{`${done} ${done === 1 ? "set" : "sets"} logged and saved. The ${left === 1 ? "one you haven't" : `${left} you haven't`} logged won't be recorded.`}</Body>
          <Button label="Finish workout" variant="primary" size="lg" fullWidth disabled={recordingLocked} onPress={() => closeMenuThen(() => { setFinishAsk(false); void finishAll(); })} />
          <Button label="Keep going" size="lg" fullWidth onPress={close} />
        </View>
      </BottomSheet>;
    }
    return <BottomSheet title={workoutTitle(activeWorkout.workoutLabel, activeWorkout.plannedMuscles)} closeLabel="Keep going" onClose={close}>
      <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.focusSheet} {...keyboardDismissProps} showsVerticalScrollIndicator={false}>
        {anythingDone ? <Body style={styles.focusMeta}>{`${done} ${done === 1 ? "set" : "sets"} logged${left ? `, ${left} to go` : ""}.`}</Body> : <Body style={styles.focusMeta}>Nothing logged yet.</Body>}
        <GroupedList>
          {progress.length ? <ListRow title="Edit today's plan" subtitle="Reorder, superset or remove exercises" disabled={recordingLocked || pendingSave} onPress={() => closeMenuThen(() => openExerciseSheet("plan"))} /> : null}
          <ListRow title="Add exercises" disabled={recordingLocked || pendingSave} onPress={() => closeMenuThen(() => openExerciseSheet("add"))} />
          {selectedExercise && !pendingSave && loggedSetCount > 0 && flowRow !== null ? <ListRow title={`End ${exerciseName} here`} subtitle={nextSlotName && !partners.length ? `Next: ${nextSlotName}` : "Skips its remaining sets"} chevron={false} disabled={recordingLocked} onPress={() => { close(); endCurrentHere(); }} />
            : selectedExercise && !pendingSave && loggedSetCount === 0 ? <ListRow title={`Skip ${exerciseName} today`} chevron={false} disabled={recordingLocked} onPress={() => { close(); skipCurrentToday(); }} /> : null}
          <ListRow title="Leave it running" subtitle="Come back from the bar above the tabs" chevron={false} onPress={() => closeMenuThen(() => openRoute("Home"))} />
        </GroupedList>
        <Button label={anythingDone ? "Finish workout" : "Discard workout"} variant={anythingDone ? "primary" : "danger"} size="lg" fullWidth disabled={recordingLocked}
          onPress={() => closeMenuThen(() => { void (anythingDone ? finishAll() : finishFromAction()); })} />
        {anythingDone ? <>
          <HoldButton label="Hold to discard workout" disabled={recordingLocked} onConfirm={() => closeMenuThen(() => { void discardWorkout(); })} />
          <Body style={styles.planMeta}>{savedCount
            ? `Discarding deletes the ${savedCount === 1 ? "saved exercise" : `${savedCount} saved exercises`} too.`
            : "Discarding drops the sets logged so far."}</Body>
        </> : null}
      </ScrollView>
    </BottomSheet>;
  }

  /** Phones: the exercise sheet, doing one job at a time. */
  function phoneExerciseSheet() {
    const exerciseName = selectedExercise?.name ?? "Exercise";
    const close = () => setExerciseSheet(false);
    const suggestedLabel = activeWorkout.plannedMuscles.length ? `Suggested for ${activeWorkout.plannedMuscles.join(" and ")}` : "Suggested";
    if (sheetMode === "plan") {
      return <BottomSheet title="Today's plan" closeLabel="Done" onClose={close}>
        <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.focusSheet} {...keyboardDismissProps} showsVerticalScrollIndicator={false}>
          {planStrip}
          <GroupedList>
            {/* The drag has a tap for the same thing. */}
            {current.slotId && partners.length ? <ListRow title="Stop the superset" subtitle={`Do ${exerciseName} on its own`} disabled={recordingLocked || pendingSave} onPress={() => {
              // In a pair, taking the other one out leaves this exercise where it is.
              const others = supersetSlots(workout, current.slotId).filter((slot) => slot.id !== current.slotId);
              const id = others.length === 1 ? others[0].id : current.slotId!;
              persist((active) => unlinkWorkoutSlot(active, id));
            }} />
              : current.slotId && nextSlot && nextSlotName ? <ListRow title={`Superset with ${nextSlotName}`} subtitle={`Take turns, set by set, with ${exerciseName}`} disabled={recordingLocked || pendingSave} onPress={() => { const id = current.slotId!; persist((active) => pairWorkoutSlots(active, nextSlot.id, id)); }} /> : null}
            <ListRow title="Add exercises" tone="accent" onPress={() => { setAddPicks([]); setSheetMode("add"); }} />
          </GroupedList>
        </ScrollView>
      </BottomSheet>;
    }
    if (sheetMode === "add") {
      return <BottomSheet title={selectedExercise || progress.length ? "Add exercises" : "Choose exercises"} onClose={close}>
        <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.focusSheet} {...keyboardDismissProps} showsVerticalScrollIndicator={false}>
          <SearchableExercisePicker exercises={exercises} caption="" disabled={recordingLocked || pendingSave} picked={addPicks}
            onSelect={(id) => setAddPicks((picks) => picks.includes(id) ? picks.filter((item) => item !== id) : [...picks, id])}
            onCreate={createCustomExercise} defaultMuscle={newExerciseMuscle} suggested={suggested.filter((exercise) => !progress.some((item) => item.slot.exerciseId === exercise.id))} suggestedLabel={suggestedLabel} />
        </ScrollView>
        <Button label={addPicks.length ? `Add ${addPicks.length} ${addPicks.length === 1 ? "exercise" : "exercises"}` : "Pick exercises to add"} variant="primary" size="lg" fullWidth
          disabled={!addPicks.length || recordingLocked || pendingSave} style={styles.sheetAction} onPress={() => {
            const picks = addPicks;
            close();
            persist((active) => picks.reduce((next, id) => appendWorkoutSlot(next, id, null), active));
          }} />
      </BottomSheet>;
    }
    return <BottomSheet title={`Swap ${exerciseName}`} onClose={close}>
      <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.focusSheet} {...keyboardDismissProps} showsVerticalScrollIndicator={false}>
        {loggedSetCount ? <Body style={styles.planMeta}>{`Your ${loggedSetCount} logged ${loggedSetCount === 1 ? "set is" : "sets are"} saved first.`}</Body>
          : current.slotId ? <SegmentedControl accessibilityLabel={`What happens to ${exerciseName}`} value={swapMode} onChange={setSwapMode}
            options={[{ key: "skip", label: "Replace it today" }, { key: "later", label: "Do it later" }]} /> : null}
        {alternatives.length ? <>
          <Body style={styles.phoneOverline}>{`Other ${selectedExercise?.primary_muscle.toLowerCase()} exercises`}</Body>
          <GroupedList>
            {alternatives.map((item) => <ListRow key={item.exercise.id} title={item.exercise.name} value={item.detail === "new" ? "not logged yet" : item.detail} chevron={false}
              accessibilityLabel={`Swap to ${item.exercise.name}${item.detail === "new" ? ", not logged yet" : `, last ${item.detail}`}`} disabled={recordingLocked} onPress={() => swapTo(item.exercise.id)} />)}
          </GroupedList>
        </> : null}
        <SearchableExercisePicker exercises={exercises.filter((exercise) => exercise.id !== current.exerciseId)} caption="All exercises" disabled={recordingLocked || pendingSave} onSelect={swapTo}
          onCreate={createCustomExercise} defaultMuscle={newExerciseMuscle} />
      </ScrollView>
    </BottomSheet>;
  }

  /** Phones: a finished exercise's saved sets, from its ticked chip. */
  function doneExerciseSheet() {
    const item = progress.find((entry) => entry.slot.id === doneSlot && entry.status === "done");
    const entry = item ? activeWorkout.completedExercises.find((saved) => saved.exerciseId === item.slot.exerciseId && (item.sessionId === undefined || saved.sessionId === item.sessionId)) : undefined;
    const exercise = exercises.find((candidate) => candidate.id === item?.slot.exerciseId);
    const saved = recorded.entries.find((candidate) => candidate.exerciseId === item?.slot.exerciseId);
    const bodyweight = isBodyweightLoadType(getExerciseLoadType(exercise ?? ""));
    let working = 0;
    const sessionId = Number.isSafeInteger(entry?.sessionId) ? Number(entry?.sessionId) : null;
    return <><SheetModal visible={Boolean(item)} transparent animationType="none" statusBarTranslucent onRequestClose={() => setDoneSlot(null)} onDismiss={afterDone.onDismiss}>
      {item ? <BottomSheet title={exercise?.name ?? "Exercise"} eyebrow="Done and saved" closeLabel="Close" onClose={() => setDoneSlot(null)}>
        <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.focusSheet} {...keyboardDismissProps} showsVerticalScrollIndicator={false}>
          {saved ? <GroupedList>
            {saved.sets.map((set, index) => <ListRow key={index} title={set.isWarmup ? "Warm-up" : `Set ${++working}`} valueTone="ink"
              value={loadReps({ weight: Number(formatWeightInput(set.loadLb, unitSystem)), reps: set.reps }, bodyweight)} />)}
          </GroupedList> : <Body style={styles.focusMeta}>{entry ? "These sets are saved. Open History to see them." : "Saved."}</Body>}
          <GroupedList>
            {sessionId !== null ? <ListRow title="Correct a set" onPress={() => { afterDone.after(() => setFixingEntry(sessionId)); setDoneSlot(null); }} /> : null}
            <ListRow title={`Do more ${exercise?.name ?? "sets"}`} tone="accent" disabled={recordingLocked} onPress={() => { const id = item.slot.exerciseId; setDoneSlot(null); addSlot(id); }} />
          </GroupedList>
        </ScrollView>
      </BottomSheet> : null}
    </SheetModal>
    <EntrySheet sessionId={fixingEntry} correctOnly onClose={() => setFixingEntry(null)} />
    </>;
  }

  function setOptionsSheet() {
    const exerciseName = selectedExercise?.name ?? "Exercise";
    const now = (next: () => void) => () => { setSetOptions(false); next(); };
    return (
      <SheetModal visible={setOptions} transparent animationType="none" statusBarTranslucent onRequestClose={() => setSetOptions(false)} onDismiss={runAfterOptions}>
        <BottomSheet title={exerciseName} closeLabel="Done" onClose={() => setSetOptions(false)}>
          <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.focusSheet} {...keyboardDismissProps} showsVerticalScrollIndicator={false}>
            {editing !== null ? <GroupedList>
              <ListRow title="Un-log this set" subtitle="Puts it back in the queue" chevron={false} disabled={recordingLocked} onPress={now(unlogEditedSet)} />
            </GroupedList> : <GroupedList>
              <ListRow title="Add a set" chevron={false} disabled={recordingLocked} onPress={now(() => addFlowSet())} />
              <ListRow title="Add a warm-up set" subtitle="About half the working weight, up next" chevron={false} disabled={recordingLocked} onPress={now(() => addFlowSet(true))} />
            </GroupedList>}
            <GroupedList>
              <ListRow title="Note" subtitle={current.notes || null} disabled={recordingLocked} onPress={() => closeOptionsThen(() => setNoteOpen(true))} />
              {machineLoad ? <ListRow title="Machine" subtitle="Its weight step, photo and own history" value={selectedMachineProfile?.label ?? "Not set"} disabled={recordingLocked} onPress={() => closeOptionsThen(() => setMachineSheet(true))} /> : null}
              <ListRow title="Weight step" subtitle="How far − and + move the weight" value={`${formatFlowLoad(flowStep)} ${unitSystem}`} disabled={!loadStepId} onPress={() => closeOptionsThen(() => setStepDraft(""))} />
              <ListRow title="Earlier sessions" onPress={() => closeOptionsThen(() => setHistorySheet(true))} />
            </GroupedList>
            <GroupedList>
              <ListRow title="Swap exercise" disabled={recordingLocked} onPress={() => closeOptionsThen(() => openExerciseSheet("swap"))} />
              {selectedExercise && !pendingSave && loggedSetCount > 0 && flowRow !== null ? <ListRow title={`End ${exerciseName} here`} subtitle="Skips the sets you haven't logged" chevron={false} disabled={recordingLocked} onPress={now(endCurrentHere)} /> : null}
              {selectedExercise && !pendingSave && loggedSetCount === 0 ? <ListRow title={`Skip ${exerciseName} today`} chevron={false} disabled={recordingLocked} onPress={now(skipCurrentToday)} /> : null}
            </GroupedList>
          </ScrollView>
        </BottomSheet>
      </SheetModal>
    );
  }

  /** How far the logger's − and + move the weight, remembered for this exercise (on this machine). */
  function weightStepSheet() {
    const choices = [...new Set([...loadStepChoices(unitSystem), flowStep])].sort((a, b) => a - b);
    const close = () => {
      // However the sheet closes, a typed step is kept.
      const typed = parseTyped(stepDraft ?? "", false);
      if (typed !== null && isLoadStep(typed) && typed !== flowStep) saveLoadStep(typed);
      setStepDraft(null);
    };
    return (
      <SheetModal visible={stepDraft !== null} transparent animationType="none" statusBarTranslucent onRequestClose={close}>
        <BottomSheet title="Weight step" eyebrow={selectedExercise?.name ?? "Exercise"} closeLabel="Done" onClose={close}>
          <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.focusSheet} {...keyboardDismissProps} showsVerticalScrollIndicator={false}>
            <Body style={styles.planMeta}>{machineLoad && selectedMachineProfile ? `Remembered for this exercise on ${selectedMachineProfile.label}.` : "Remembered for this exercise only."}</Body>
            <ChoiceList label="Weight step" options={choices.map((step) => ({ key: step, label: `${formatFlowLoad(step)} ${unitSystem}` }))} value={flowStep}
              onChange={(step) => { saveLoadStep(step); setStepDraft(null); }} />
            <GroupedList>
              <ControlRow title={`Another step, ${unitSystem}`}>
                <TextInput accessibilityLabel={`Another weight step in ${unitSystem === "kg" ? "kilograms" : "pounds"}`} value={stepDraft ?? ""} onChangeText={setStepDraft} onSubmitEditing={close}
                  keyboardType="decimal-pad" returnKeyType="done" maxLength={5} placeholder="0" placeholderTextColor={palette.muted} style={[styles.input, styles.stepInput]} />
              </ControlRow>
            </GroupedList>
          </ScrollView>
        </BottomSheet>
      </SheetModal>
    );
  }

  /** Working sets logged and still to do, across the whole workout. */
  function workoutSetCounts() {
    const working = (list: LoggedSetDraft[]) => list.filter((set) => !set.isWarmup);
    const parked = activeWorkout.parkedExercises ?? [];
    // A saved exercise keeps only a pointer to its sets here; the sets themselves are in the log.
    const done = activeWorkout.completedExercises.reduce((total, entry) => total + savedWorkingSets(entry, sets), 0)
      + working(current.sets.filter(isLoggedSet)).length
      + parked.reduce((total, draft) => total + working(draft.sets.filter(isLoggedSet)).length, 0);
    const left = (current.exerciseId ? working(current.sets.filter((set) => !isLoggedSet(set))).length : 0)
      + parked.reduce((total, draft) => total + working(draft.sets.filter((set) => !isLoggedSet(set))).length, 0)
      + progress.filter((item) => item.status === "pending" && !parked.some((draft) => draft.slotId === item.slot.id))
        .reduce((total, item) => total + (targetsFor(workout, item.slot.exerciseId).sets ?? 3), 0);
    return { done, left };
  }

  /** The Hybrid logger on phones: the same workout, handlers and sheets as flow mode, in the new layout. */
  function hybridLogger(special: ReactNode | null, sheets: ReactNode, anythingDone: boolean, footer: ReactNode = null) {
    const exerciseName = selectedExercise?.name ?? "Exercise";
    const unitWord = unitSystem === "kg" ? "kilograms" : "pounds";
    const toDisplay = (storage: number) => Number(formatWeightInput(storage, unitSystem));
    const shown = (set: { weight: number; reps: number }) => loadReps(set, isBodyweightLoadType(loadType));
    const previousWorking = (recommendation?.latest?.sets ?? []).map((set) => ({ weight: toDisplay(set.weight), reps: set.reps }));
    const best = bestPerformance?.estimated1RM ?? null;
    const nowRow = editing ?? flowRow;
    // Set numbers count working sets only; warm-ups read W.
    let ordinal = 0;
    const ordinals = current.sets.map((set) => set.isWarmup ? null : ++ordinal);
    const targetFor = (index: number) => composerTargets.find((item) => item.draftIndex === index);
    // One record per lift: the best set logged so far, not every set above the old best.
    const recordRow = sessionRecordIndex(current.sets.map((set) => set.isWarmup || !isLoggedSet(set) || !(Number(set.weight) > 0) ? null
      : calculateEstimated1RM(weightToStorageUnit(Number(set.weight), unitSystem), Number(set.reps))), best);
    const rows: SetTableRow[] = current.sets.map((set, index) => {
      const logged = isLoggedSet(set);
      const isNow = index === nowRow;
      const number = ordinals[index];
      const target = targetFor(index);
      const value = isNow && dialValues ? { weight: dialValues.weight, reps: dialValues.reps }
        : logged ? { weight: Number(set.weight) || 0, reps: Number(set.reps) || 0 }
        : { weight: Number(set.weight) || (target?.weight !== undefined ? toDisplay(target.weight) : set.isWarmup ? 0 : dialValues?.weight ?? 0), reps: target?.targetReps ?? (Number(set.reps) || (set.isWarmup ? 0 : pendingReps(previousWorking, (number ?? 1) - 1, dialValues?.reps))) };
      const previous = number !== null ? previousWorking[number - 1] ?? null : null;
      let versus: SetTableRow["versus"] = null;
      if (set.isWarmup) versus = { kind: "text", text: "warm-up" };
      else if (logged && !isNow) {
        if (index === recordRow) versus = { kind: "best" };
        else if (previous) {
          const diff = Math.round((value.weight - previous.weight) * 10) / 10;
          if (diff !== 0) versus = { kind: "text", text: `${diff > 0 ? "+" : "−"}${formatFlowLoad(Math.abs(diff))} ${unitSystem}`, tone: diff > 0 ? "accent" : "muted" };
          else {
            const reps = value.reps - previous.reps;
            versus = { kind: "text", text: reps === 0 ? "= last" : `${reps > 0 ? "+" : "−"}${Math.abs(reps)}`, tone: reps > 0 ? "accent" : "muted" };
          }
        }
      }
      const label = number === null ? "W" : String(number);
      const spokenLoad = isBodyweightLoadType(loadType) && value.weight === 0 ? `${value.reps} reps` : `${formatFlowLoad(value.weight)} ${unitWord}, ${value.reps} reps`;
      const spoken = `${number === null ? "Warm-up" : `Set ${number}`}, ${spokenLoad}${previous ? `, previous ${formatFlowLoad(previous.weight)} by ${previous.reps}` : ""}${logged && !isNow ? ", done" : isNow ? ", now" : ""}`;
      return {
        key: String(index), label, value: value.reps || value.weight ? shown(value) : "—", versus,
        status: isNow ? "now" : logged ? "done" : "pending", spoken,
        onPress: logged && !recordingLocked && !pendingSave ? () => { setFlowValues(null); setEditingRow({ exercise: exerciseKey, row: index }); } : undefined
      };
    });

    // What was done, not what to do: last session's sets, and your own plan for the day when you set one.
    const currentTargets = targetsFor(workout, selectedExercise?.id);
    const lastSets = lastTimeLine(previousWorking, unitSystem, loadType === "bodyweight_plus_load" ? "added" : isBodyweightLoadType(loadType) ? "alone" : "none");
    const ownPlan = exerciseTargetSummary(currentTargets);

    const { done: doneSets, left: setsWaiting } = workoutSetCounts();
    const totalSets = doneSets + setsWaiting;
    const elapsed = formatElapsedWorkoutTime(activeWorkout.startedAt, clock).replace(/^00:/, "");
    const meta = [elapsed, totalSets ? `${doneSets} of ${totalSets} sets` : null].filter(Boolean).join(" · ");

    const then = progress.filter((item) => item.status === "pending").slice(0, 2).map((item) => {
      const exercise = exercises.find((entry) => entry.id === item.slot.exerciseId);
      const last = exercise ? latestSession({ exerciseId: exercise.id, sessions, sets, before: workout.workoutDate }) : null;
      const top = last?.sets.reduce((bestSet, set) => set.weight > bestSet.weight ? set : bestSet, last.sets[0]);
      return { key: item.slot.id, name: exercise?.name ?? "Exercise", detail: top ? loadReps({ weight: toDisplay(top.weight), reps: top.reps }, isBodyweightLoadType(getExerciseLoadType(exercise ?? ""))) : null };
    });

    // The plate note beside "Set 2": how the prefilled load goes on.
    const ghost = selectedExercise ? flowLoadGhost({ exerciseName: selectedExercise.name, loadType, unitSystem, profile: machineLoad ? selectedMachineProfile : null, barWeight: Number(current.barWeight) }) : null;
    const weightNow = dialValues?.weight ?? 0;
    const plates = ghost?.kind === "barbell" ? weightNow > ghost.barWeight ? platesPerSide(weightNow, ghost.barWeight) : weightNow === ghost.barWeight ? "Empty bar" : null
      : ghost?.kind === "stack" ? stackPlateNote(weightNow, selectedMachineProfile, unitSystem)
      : ghost?.kind === "plates" && weightNow > 0 ? `${standingPlates(weightNow).map(formatFlowLoad).join(" + ")} on the belt` : null;
    const plateNote = plates || null;

    const nowNumber = nowRow !== null ? ordinals[nowRow] : null;
    const setLabel = nowRow === null ? "Done" : editing !== null ? `Fix ${nowNumber === null ? "warm-up" : `set ${nowNumber}`}` : nowNumber === null ? "Warm-up" : `Set ${nowNumber}`;
    const dialText = dialValues ? shown(dialValues) : "";

    // While resting: the next set and why its numbers changed (the target recalculation).
    let next: LoggerConsole["next"] = null;
    if (restActive && editing === null) {
      if (flowRow !== null && dialValues) {
        const loggedRows = current.sets.map((set, index) => ({ set, index })).filter(({ set, index }) => index < flowRow && isLoggedSet(set) && !set.isWarmup);
        const lastLogged = loggedRows.at(-1);
        const before = loggedRows.at(-2);
        const reason = lastLogged && ordinals[lastLogged.index] !== null ? restReason({
          setNumber: ordinals[lastLogged.index]!, logged: { weight: Number(lastLogged.set.weight) || 0, reps: Number(lastLogged.set.reps) || 0 },
          previous: before ? { weight: Number(before.set.weight) || 0, reps: Number(before.set.reps) || 0 } : null,
          targetReps: targetFor(lastLogged.index)?.targetReps ?? null, next: dialValues, lastTime: previousWorking[ordinals[lastLogged.index]!] ?? null, unit: unitSystem
        }) : null;
        next = { title: nowNumber === null ? "Next · warm-up" : `Next · set ${nowNumber}`, value: dialText,
          reason: nowNumber === null ? "A lighter set. It doesn't count towards your numbers." : reason };
      } else if (nextSlotName) next = { title: "Next", value: nextSlotName, reason: `${exerciseName} saves when the rest ends.` };
      else next = { title: "That was the last set", value: "", reason: "Finish the workout, or add a set from ⋯ when the rest ends." };
    }

    const logConsole: LoggerConsole | null = selectedExercise && !special ? {
      setLabel, plateNote,
      weight: { value: weightNow, step: flowStep, unit: flowWeightCaption(), display: formatFlowLoad(weightNow), spokenUnit: unitWord },
      reps: dialValues?.reps ?? 1,
      onWeight: (weight) => setFlowValues({ key: dialKey, weight, reps: dialValues?.reps ?? 1 }),
      onReps: (reps) => setFlowValues({ key: dialKey, weight: weightNow, reps }),
      main: {
        label: nowRow === null ? "Add a set" : `${editing !== null ? "Save" : "Log"} ${dialText}`,
        spoken: nowRow === null ? "Add a set" : `${editing !== null ? `Save ${setLabel.toLowerCase().replace("fix ", "")} as` : `Log ${setLabel.toLowerCase()},`} ${isBodyweightLoadType(loadType) && weightNow === 0 ? "" : `${formatFlowLoad(weightNow)} ${unitWord}, `}${dialValues?.reps ?? 1} reps`,
        onLog: nowRow === null ? () => addFlowSet() : editing !== null ? saveEditedSet : () => logFlowSet(),
        disabled: recordingLocked
      },
      rest: restActive && rest && editing === null ? { left: Math.max(0, restRemaining), total: rest.seconds } : null,
      onSkipRest: endRest,
      onAdjustRest: (seconds) => setRestRemaining(restRemaining + seconds),
      next,
      onMore: () => setSetOptions(true),
      onCancel: editing !== null ? () => { setFlowValues(null); setEditingRow(null); } : null,
      status: exerciseLogged && !restActive && editing === null ? `Saving ${exerciseName}…` : null
    } : null;

    const firstTime = Boolean(selectedExercise) && !loggedSetCount && !recommendation?.latest && !isBodyweightLoadType(loadType);
    const detail = selectedExercise ? [selectedExercise.primary_muscle, ironEquipment(loadType, selectedExercise.name), partners.length ? `superset with ${partners.join(" and ")}` : null].filter(Boolean).join(" · ") : null;
    return (
      <>
        <WorkoutLogger
          workoutName={workoutTitle(activeWorkout.workoutLabel, activeWorkout.plannedMuscles)}
          meta={meta}
          onMinimise={() => openRoute("Home")}
          onFinish={() => {
            // Finishing with sets still to do is asked about; with nothing logged the menu offers to discard.
            if (anythingDone && !setsWaiting) return void finishAll();
            setFinishAsk(anythingDone);
            setFocusMenu(true);
          }}
          finishDisabled={recordingLocked}
          onWorkoutMenu={() => setFocusMenu(true)}
          chips={progress.length ? {
            items: planChips, disabled: recordingLocked || pendingSave,
            onActivate: (id) => {
              if (progress.some((item) => item.slot.id === id && item.status === "done")) return setDoneSlot(id);
              const slot = workout.slots?.find((item) => item.id === id);
              if (slot && slot.id !== current.slotId) activateSlot(slot);
            },
            onRemove: removeSlot,
            onMove: (id, targetId, placement) => persist((active) => moveWorkoutSlot(active, id, targetId, placement)),
            onPair: (id, targetId) => persist((active) => pairWorkoutSlots(active, id, targetId)),
            onUnlink: (id) => persist((active) => unlinkWorkoutSlot(active, id)),
            onAdd: () => openExerciseSheet("add")
          } : null}
          exercise={selectedExercise ? { name: exerciseName, detail, plan: ownPlan ? `Your plan: ${ownPlan}` : null, lastTime: lastSets && lastTime ? { ago: lastTime.ago, sets: lastSets } : null, note: currentTargets.note ?? (current.notes || (firstTime ? `${current.machineProfileId && sets.some((set) => set.exercise_id === selectedExercise.id) ? "First time on this machine" : "First time"}. Start light and adjust as you go.` : null)), onPress: () => setHistorySheet(true) } : null}
          rows={rows}
          then={partners.length ? [] : then}
          console={logConsole}
          footer={special ? footer : null}
          error={special ? null : error}
          banner={recorded.resolution !== "complete" ? "Some saved exercise links need review. Their values are kept." : null}
        >
          {special}
        </WorkoutLogger>
        {sheets}
      </>
    );
  }

  async function finishFromAction() {
    if (savingRef.current || useFitnessStore.getState().activeWorkoutFinalizing || useFitnessStore.getState().activeDraftConflict) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      if (useFitnessStore.getState().activeWorkout?.currentExercise.requestId) throw new Error("A save is pending. Retry it before discarding or finishing this workout.");
      await finish();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const planBuilder = (
    <>
    <SectionTitle>Plan this day once</SectionTitle>
    <Body>Tap everything you usually do, in order. GROWTH remembers the list, so next time each exercise is ready and logging a set is one tap.</Body>
    <View style={styles.planSearch}>
      <Search size={17} color={palette.muted} />
      <TextInput accessibilityLabel="Search all exercises" value={planQuery} onChangeText={setPlanQuery} editable={!recordingLocked}
        placeholder="Not listed? Search by name or muscle" placeholderTextColor={palette.muted} returnKeyType="search" autoCapitalize="none" autoCorrect={false} style={styles.planSearchInput} />
      {planQuery ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={touchHitSlop} onPress={() => setPlanQuery("")} style={pressableFeedback(styles.planSearchClear)}>
        <X size={16} color={palette.muted} />
      </Pressable> : null}
    </View>
    {planCreating ? <NewExerciseForm initialName={planQuery} defaultMuscle={newExerciseMuscle} exercises={exercises} disabled={recordingLocked}
      onCreate={createCustomExercise} onCreated={(exercise) => pickPlanExercise(exercise.id)} onUseExisting={(exercise) => pickPlanExercise(exercise.id)}
      onCancel={() => setPlanCreating(false)} /> : null}
    {!planCreating ? <View style={styles.planChips}>
      {planChoices.map((exercise) => {
        const picked = planPicks.indexOf(exercise.id);
        return (
          <Pressable key={exercise.id} accessibilityRole="checkbox" accessibilityState={{ checked: picked >= 0 }} accessibilityLabel={exercise.name}
            onPress={() => setPlanPicks(picked >= 0 ? planPicks.filter((id) => id !== exercise.id) : [...planPicks, exercise.id])}
            style={pressableFeedback([styles.planChip, picked >= 0 && styles.planChipCurrent])}>
            {picked >= 0 ? <Body style={[styles.planChipText, styles.planChipCurrentText]}>{picked + 1}</Body> : null}
            <Body numberOfLines={1} style={[styles.planChipText, picked >= 0 && styles.planChipCurrentText]}>{exercise.name}</Body>
          </Pressable>
        );
      })}
      {planCanCreate ? <Pressable accessibilityRole="button" accessibilityLabel={`Add ${planQuery.trim()} as a new exercise`} disabled={recordingLocked}
        onPress={() => setPlanCreating(true)} style={pressableFeedback([styles.planChip, styles.planAdd])}>
        <Plus size={14} color={palette.ink} />
        <Body numberOfLines={1} style={styles.planChipText}>New exercise “{planQuery.trim()}”</Body>
      </Pressable> : null}
    </View> : null}
    {planSearching && !planMatches.length && !planCreating ? <Body style={styles.planMeta}>No exercises match “{planQuery.trim()}”. Add it as a new exercise.</Body> : null}
    {planMatches.length > planBuilderSuggestions && !planCreating ? <Body style={styles.planMeta}>Showing {planBuilderSuggestions} of {planMatches.length}. Keep typing to narrow it down.</Body> : null}
    <Pressable accessibilityRole="button" disabled={!planPicks.length || recordingLocked} onPress={startPlan} style={pressableFeedback([styles.primaryButton, !planPicks.length && styles.disabledButton])}>
      <Body style={styles.primaryText}>{planPicks.length ? `Start with ${planPicks.length} ${planPicks.length === 1 ? "exercise" : "exercises"}` : "Pick exercises to start"}</Body>
    </Pressable>
    </>
  );

  const planChips: PlanChip[] = progress.map((item) => ({
    id: item.slot.id,
    name: exercises.find((exercise) => exercise.id === item.slot.exerciseId)?.name ?? "Exercise",
    status: item.status,
    superset: item.slot.superset ?? null,
    logged: (workout.parkedExercises ?? []).find((draft) => draft.slotId === item.slot.id)?.sets.filter(isLoggedSet).length || undefined,
    fixed: item.slot.id.startsWith("entry:")
  }));
  const planStrip = (
    <>
    {isIron ? null : <View style={styles.summaryRow}>
      <Label style={styles.flex}>Today's plan</Label>
      <Body style={styles.planMeta}>{doneCount} of {progress.length} done</Body>
    </View>}
    <PlanChips items={planChips} disabled={recordingLocked || pendingSave}
      onActivate={(id) => {
        const slot = workout.slots?.find((item) => item.id === id);
        if (!slot || slot.id === current.slotId) return;
        setExerciseSheet(false);
        activateSlot(slot);
      }}
      onRemove={removeSlot}
      onMove={(id, targetId, placement) => persist((active) => moveWorkoutSlot(active, id, targetId, placement))}
      onPair={(id, targetId) => persist((active) => pairWorkoutSlots(active, id, targetId))}
      onUnlink={(id) => persist((active) => unlinkWorkoutSlot(active, id))}
      trailing={isIron ? null : <Pressable accessibilityRole="button" accessibilityLabel="Add an exercise to today's plan" accessibilityState={{ expanded: addingSlot }} disabled={recordingLocked}
        onPress={() => setAddingSlot(!addingSlot)} style={pressableFeedback([styles.planChip, styles.planAdd])}>
        <Plus size={16} color={palette.ink} />
      </Pressable>} />
    {planChips.filter((chip) => !chip.fixed && chip.status !== "done").length > 1
      ? <Body style={styles.planMeta}>Hold and drag to reorder. Drop one on another to superset them.</Body> : null}
    {addingSlot ? <SearchableExercisePicker exercises={exercises} caption="Add to today's plan" disabled={recordingLocked} onSelect={addSlot}
      onCreate={createCustomExercise} defaultMuscle={newExerciseMuscle}
      suggested={suggested} suggestedLabel={activeWorkout.plannedMuscles.length ? `Suggested for ${activeWorkout.plannedMuscles.join(" / ")}` : "Suggested"} /> : null}
    </>
  );

  if (focus) return focusView();

  const setList = selectedExercise ? (
    <VisualSetComposer
      sets={displayedSets}
      loadType={loadType}
      unitSystem={unitSystem}
      supportsBarbell={supportsBarbellCalculator(selectedExercise.name)}
      barWeight={current.barWeight}
      plateCounts={current.plateCounts}
      targets={composerTargets}
      observationContext={observationContext}
      disabled={recordingLocked || (pendingSave && !confirmationReviewNeeded)}
      readOnlyValues={pendingSave}
      onBarbellApply={(patch) => updateDraft(patch)}
      onBarWeightChange={(barWeight) => updateDraft({ barWeight })}
      onPlateCountsChange={(plateCounts) => updateDraft({ plateCounts })}
      onSetsChange={updateDisplayedSets}
    />
  ) : null;

  return (
    <Screen>
      {draftRecoveryPanels(exercises, recoveredDrafts ?? [], draftConflict, () => void reloadSavedDraft().catch((caught) => setError(errorMessage(caught))),
        (recovery) => void discardRecoveredDraft(recovery, dismissRecovered).catch((caught) => setError(errorMessage(caught))), styles)}
      <View style={styles.titleRow}>
        <View style={styles.titleCopy}>
          <Title>{activeWorkout.workoutLabel ?? (activeWorkout.plannedMuscles.join(" / ") || "Workout")}</Title>
          <Body>{progress.length ? `${doneCount} of ${progress.length} ${progress.length === 1 ? "exercise" : "exercises"} done`
            : activeWorkout.completedExercises.length ? `${activeWorkout.completedExercises.length} ${activeWorkout.completedExercises.length === 1 ? "exercise" : "exercises"} recorded` : "Pick your first exercise"}</Body>
        </View>
        <TimerDisplay startedAt={activeWorkout.startedAt} now={clock} />
      </View>

      {recorded.resolution !== "complete" ? <Panel><Body accessibilityRole="alert">Some completed exercise links need review. Their archived values are preserved, but only linked recorded work is shown here.</Body></Panel> : null}

      {needsPlan ? (
        <Panel>
          {planBuilder}
          <Body style={styles.planMeta}>Or choose one exercise at a time below. Whatever you do today is remembered too.</Body>
        </Panel>
      ) : null}

      {progress.length ? <Panel>{planStrip}</Panel> : null}

      <Panel>
        <SearchableExercisePicker exercises={exercises} selectedId={current.exerciseId} caption={`Exercise ${currentPosition}`} disabled={recordingLocked || pendingSave} onSelect={chooseExercise}
          onCreate={createCustomExercise} defaultMuscle={newExerciseMuscle}
          suggested={suggested}
          suggestedLabel={activeWorkout.plannedMuscles.length ? `Suggested for ${activeWorkout.plannedMuscles.join(" / ")}` : "Suggested"} />
      </Panel>

      {selectedExercise ? (
        <Panel>
          <View style={styles.summaryRow}>
            <View style={styles.flex}>
              {recommendation ? <Label>{guidedCategoryLabels[recommendation.category]}</Label> : null}
              <Body>{bestPerformance ? `Best e1RM ${formatWeight(bestPerformance.estimated1RM, unitSystem)} · ${bestPerformance.performancePoints.toFixed(1)} points` : "No best performance yet."}</Body>
            </View>
          </View>

          <DetailsDisclosure title="Guidance and previous results">
            <View style={styles.guidance}>
            <Label>Suggested for this session</Label>
            {recommendation?.category === "unguided" ? (
              <Body>No rep or load guidance for pull-ups and dips. Use your last session as reference.</Body>
            ) : (
              <>
                {recommendation?.inactive ? <Body>More than {guidedWorkoutPreferences.inactivityDays} days since this exercise. Repeat conservatively; weight increases are paused today.</Body> : null}
                {recommendation?.targets.map((row) => (
                  <Body key={row.draftIndex}>
                    {setRoleLabel(row.role, row.workingSetNumber)}: {row.increaseWeight && row.priorWeight !== undefined
                      ? `${loadChangeInstruction(loadType)} from ${formatWeight(row.priorWeight, unitSystem)}. No prescribed reps for the first heavier attempt.`
                      : row.priorWeight !== undefined
                        ? `${formatWeight(row.priorWeight, unitSystem)} x ${row.targetReps} reps.`
                        : `${row.targetReps} reps${row.role === "backoff" ? `, starting near ${guidedWorkoutPreferences.backoffPercentage}% of the top-set load` : ""}.`}
                  </Body>
                ))}
                {!recommendation?.latest ? <Body>No previous working sets logged{previousLogScope} yet.</Body> : null}
              </>
            )}
            {recommendation?.latest ? <Body>Most recent logged work{previousLogScope} ({recommendation.latest.date}): {formatSessionSets(recommendation.latest.sets, unitSystem)}</Body> : null}
            {recommendation?.category === "top_set" ? (
              <>
                {recommendation.topSetBest ? <Body>Best logged top set ({recommendation.topSetBest.date}): {formatSessionSets(recommendation.topSetBest.sets.slice(0, 1), unitSystem)}</Body> : null}
                {recommendation.backoffBest ? <Body>Best logged back-off block ({recommendation.backoffBest.date}): {formatSessionSets(recommendation.backoffBest.sets.slice(1), unitSystem)}</Body> : null}
              </>
            ) : recommendation?.best ? <Body>Best logged target ({recommendation.best.date}): {formatSessionSets(recommendation.best.sets, unitSystem)}</Body> : null}
            </View>
          </DetailsDisclosure>

          {isBodyweightLoadType(loadType) ? (
            <Body>{loadInstruction(loadType, selectedBodyWeight?.weight, bodyWeightUnit)}</Body>
          ) : null}
          {isBodyweightLoadType(loadType) ? <Body>{bodyweightLookupMessage(getBodyweightEstimateForDate(workout.workoutDate, bodyWeightLogs), bodyWeightUnit)}</Body> : null}

          {isMachineLoadType(loadType) ? (
            <MachineProfilePanel
              profiles={exerciseMachineProfiles}
              selectedProfileId={current.machineProfileId}
              exerciseId={selectedExercise.id}
              exerciseName={selectedExercise.name}
              unitSystem={unitSystem}
              lastLoad={lastMachineLoad}
              onSelectProfile={(machineProfileId) => updateDraft({ machineProfileId })}
              onSaveProfile={saveMachineProfile}
              onDeleteProfile={deleteMachineProfile}
            />
          ) : null}

          {setList}
          {pendingSave ? <Body>A save is pending. These values use {unitSystem} and stay unchanged while you retry.{!current.requestUnit ? " Check these units before retrying." : ""}</Body> : null}
          <Pressable accessibilityRole="button" disabled={recordingLocked || !selectedExercise} onPress={() => void completeCurrent(false)} style={pressableFeedback(styles.primaryButton)}>
            <Body style={styles.primaryText}>{recordingLocked ? "Saving…" : pendingSave ? "Retry exercise save" : nextSlotName ? `Save · next: ${nextSlotName}` : "Save exercise"}</Body>
          </Pressable>
          <DetailsDisclosure title="Add exercise notes">
            <TextInput accessibilityLabel="Exercise notes" style={[styles.input, styles.notes]} value={current.notes} editable={!recordingLocked && !pendingSave} onChangeText={(notes) => updateDraft({ notes })} multiline placeholder="Optional context" />
          </DetailsDisclosure>
          {projectedPerformance ? <Body>Session feedback: {projectedPerformance.performancePoints.toFixed(1)} | e1RM {formatWeight(projectedPerformance.estimated1RM, unitSystem)}</Body> : null}
        </Panel>
      ) : null}

      {error ? <Body style={styles.error}>{error}</Body> : null}
      {activeWorkoutFinalizing ? <Body>Finishing this workout. Recording stays locked until it completes.</Body> : null}
      <View style={styles.footerActions}>
        <Pressable disabled={recordingLocked} onPress={() => setConfirmEnd(true)} style={pressableFeedback(styles.endButton)}>
          <Body style={styles.buttonText}>End workout</Body>
        </Pressable>
      </View>

      {recorded.entries.length ? <Panel>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showCompleted }} onPress={() => setShowCompleted(!showCompleted)} style={pressableFeedback(styles.secondaryButton)}>
          <Body style={styles.buttonText}>{showCompleted ? "Hide recorded exercises" : `Show ${recorded.entries.length} recorded ${recorded.entries.length === 1 ? "exercise" : "exercises"}`}</Body>
        </Pressable>
      </Panel> : null}
      {showCompleted ? <View style={{ gap: spacing.md }}>
      {recorded.entries.map((entry, index) => (
        <Panel key={entry.id}>
          <View style={styles.summaryRow}>
            <Check size={18} color={palette.success} />
            <SectionTitle>Exercise {index + 1}: {exercises.find((exercise) => exercise.id === entry.exerciseId)?.name ?? "Recorded exercise"}</SectionTitle>
            <ChevronRight size={18} color={palette.muted} />
          </View>
          <Body>{entry.sets.map((set) => `${set.isWarmup ? "Warm-up: " : ""}${formatWeight(set.loadLb, unitSystem)} x ${set.reps}`).join(" | ")}</Body>
          {entry.machineProfileId ? <Label>{machineProfiles.find((profile) => profile.id === entry.machineProfileId)?.label ?? "Recorded machine"}</Label> : null}
        </Panel>
      ))}
      </View> : null}

      <SheetModal visible={confirmEnd} transparent animationType="none" statusBarTranslucent onRequestClose={() => setConfirmEnd(false)}>
        <BottomSheet title="End workout?" closeLabel="Continue workout" onClose={() => setConfirmEnd(false)}>
          <View style={styles.sheetBody}>
            <Body>{pendingSave
              ? "A save is pending. Retry its unchanged values before finishing this workout."
              : hasLoggedSets(current.sets) && selectedExercise
              ? "This exercise has entered sets that aren't saved yet. Save it first, or discard it and finish."
              : activeWorkout.completedExercises.length
                ? "Your completed exercises are saved. Finish to view your session summary."
                : "No exercises have been completed. Finishing now will discard this empty workout."}</Body>
            {error ? <Body style={styles.error}>{error}</Body> : null}
            <View style={styles.actions}>
              <Pressable onPress={() => setConfirmEnd(false)} style={pressableFeedback(styles.secondaryButton)}>
                <Body style={styles.buttonText}>Continue workout</Body>
              </Pressable>
              {hasLoggedSets(current.sets) && selectedExercise ? (
                <>
                  <Pressable disabled={recordingLocked || pendingSave} onPress={() => void finishFromAction()} style={pressableFeedback(styles.secondaryButton)}>
                    <Body style={styles.buttonText}>Discard current & finish</Body>
                  </Pressable>
                  <Pressable disabled={recordingLocked} onPress={() => void (workout.parkedExercises?.some((draft) => hasLoggedSets(draft.sets)) ? finishAll() : completeCurrent(true))}
                    style={pressableFeedback(styles.primaryButton)}>
                    <Body style={styles.primaryText}>Save current & finish</Body>
                  </Pressable>
                </>
              ) : (
                <Pressable disabled={recordingLocked} onPress={() => void finishFromAction()} style={pressableFeedback(styles.primaryButton)}>
                  <Body style={styles.primaryText}>{activeWorkout.completedExercises.length ? "Finish workout" : "Discard workout"}</Body>
                </Pressable>
              )}
            </View>
          </View>
        </BottomSheet>
      </SheetModal>
    </Screen>
  );

  /** A fresh draft for an exercise in a slot: the slot's machine if it fits, then the current or preferred one. */
  function exerciseDraft(exerciseId: number, slot: WorkoutSlot): Partial<ActiveWorkoutExerciseDraft> {
    const exercise = findExercise(exerciseId);
    const nextLoadType = getExerciseLoadType(exercise ?? "");
    const slotProfile = machineProfiles.find((profile) => profile.id === slot.machineProfileId) ?? null;
    const currentProfile = machineProfiles.find((profile) => profile.id === current.machineProfileId) ?? null;
    const machineProfileId = exercise && isMachineLoadType(nextLoadType)
      ? profileAppliesToExercise(slotProfile, exercise.id)
        ? slotProfile?.id ?? null
        : profileAppliesToExercise(currentProfile, exercise.id)
          ? currentProfile?.id ?? null
          : preferredMachineProfile(machineProfiles, exercise.id)?.id ?? null
      : null;
    return {
      exerciseId,
      slotId: slot.id,
      muscle: exercise?.primary_muscle ?? current.muscle,
      machineProfileId,
      requestId: undefined,
      notes: "",
      // Prefilled rows are suggestions until performed; flow mode logs over them. A planned set count sets how many.
      sets: exercise ? withTargetSetCount(buildUnconfirmedGuidedSets({
        exercise,
        preferences: guidedWorkoutPreferences,
        sessions,
        sets,
        workoutDate: workout.workoutDate,
        machineProfileId: isMachineLoadType(nextLoadType) ? machineProfileId : null,
        machineScoped: isMachineLoadType(nextLoadType),
        unitSystem
      }).map(plannedSuggestion), targetsFor(workout, exerciseId).sets) : current.sets,
      barWeight: "45",
      plateCounts: createEmptyPlateCounts()
    };
  }

  /**
   * Opens another exercise. In flow mode the sets logged so far are saved first;
   * otherwise it takes the open exercise's place in today's plan when replacing,
   * or goes before it so the open one comes next.
   */
  function chooseExercise(exerciseId: number, replacing = false) {
    if (exerciseId === current.exerciseId) return;
    if (current.exerciseId && hasLoggedSets(current.sets)) {
      if (!focus) {
        setError("Save this exercise, or delete its sets, before switching.");
        return;
      }
      saveThenOpen({ exerciseId });
      return;
    }
    setError(null);
    persist((active) => {
      const { slots, slot } = slotForChosenExercise(active, exerciseId, null, replacing);
      return { ...active, slots, currentExercise: withPrescription(active, { ...active.currentExercise, ...exerciseDraft(exerciseId, slot) }) };
    });
  }

  /** The swap list and search: the planned exercise is skipped today or done later, as chosen. */
  function swapTo(exerciseId: number) {
    setExerciseSheet(false);
    chooseExercise(exerciseId, swapMode === "skip");
  }

  function saveThenOpen(next: { exerciseId: number } | { slotId: string }) {
    pendingOpen.current = next;
    void completeCurrent(false).then((saved) => { if (!saved) pendingOpen.current = null; });
  }

  /** Opens a planned exercise. A superset partner sets the open one aside; otherwise flow mode saves its sets first. */
  function activateSlot(slot: WorkoutSlot) {
    if (slot.id === current.slotId) return;
    const partner = supersetSlots(workout, current.slotId).some((item) => item.id === slot.id);
    if (current.exerciseId && hasLoggedSets(current.sets) && !partner) {
      if (!focus) {
        setError("Save this exercise, or delete its sets, before switching.");
        return;
      }
      saveThenOpen({ slotId: slot.id });
      return;
    }
    setError(null);
    persist((active) => switchToSlot(active, slot.id));
  }

  function removeSlot(slotId: string) {
    const removingCurrent = current.slotId === slotId;
    const parked = workout.parkedExercises?.find((draft) => draft.slotId === slotId);
    if ((removingCurrent && hasLoggedSets(current.sets)) || (parked && hasLoggedSets(parked.sets))) {
      setError("Save this exercise, or delete its sets, before removing it from today's plan.");
      return;
    }
    setError(null);
    persist((active) => {
      const next = { ...removeWorkoutSlot(active, slotId), parkedExercises: (active.parkedExercises ?? []).filter((draft) => draft.slotId !== slotId) };
      return removingCurrent ? { ...next, currentExercise: emptyActiveExercise() } : next;
    });
  }

  function addSlot(exerciseId: number) {
    setAddingSlot(false);
    persist((active) => appendWorkoutSlot(active, exerciseId, null));
  }

  /** A plan pick from a search or a new exercise; the search is done once it lands. */
  function pickPlanExercise(exerciseId: number) {
    setPlanPicks((picks) => picks.includes(exerciseId) ? picks : [...picks, exerciseId]);
    setPlanQuery("");
    setPlanCreating(false);
  }

  function startPlan() {
    if (!planPicks.length) return;
    persist((active) => planPicks.reduce((next, exerciseId) => appendWorkoutSlot(next, exerciseId, null), active));
    setPlanPicks([]);
    setPlanQuery("");
    setPlanCreating(false);
  }

}

/** Iron's flow kicker: "Chest · Barbell". */
function ironEquipment(loadType: ExerciseLoadType, name: string) {
  if (loadType === "machine_stack") return "Machine";
  if (loadType !== "external") return "Bodyweight";
  const match = /barbell|dumbbell|cable|smith|kettlebell|ez[- ]bar|trap bar/i.exec(name);
  return match ? match[0].replace(/^./, (letter) => letter.toUpperCase()) : null;
}

/** "45 + 25 a side", or what the plates really come to when the load can't be made exactly: "45 + 45 + 25 a side makes 275". */
function platesPerSide(load: number, barWeight: number) {
  const plates = standingPlates((load - barWeight) / 2, 8);
  if (!plates.length) return null;
  const made = barWeight + plates.reduce((sum, plate) => sum + plate, 0) * 2;
  return `${plates.map(formatFlowLoad).join(" + ")} a side${Math.abs(made - load) > 0.01 ? ` makes ${formatFlowLoad(made)}` : ""}`;
}

function formatFlowLoad(load: number) {
  return String(Math.round(load * 100) / 100);
}

/** A first load for an exercise with no history: bodyweight alone, an empty bar, or a light pair. */
function startingFlowLoad(loadType: ExerciseLoadType, unitSystem: UnitSystem, barbell: boolean) {
  if (isBodyweightLoadType(loadType)) return 0;
  if (barbell) return unitSystem === "kg" ? 20 : 45;
  return unitSystem === "kg" ? 10 : 20;
}

function TimerDisplay({ startedAt, now }: { startedAt: string; now: number }) {
  const { palette, styles } = useStyles();
  return (
    <View style={styles.timer}>
      <Timer size={18} color={palette.accent} />
      <Body style={styles.timerText}>{formatElapsedWorkoutTime(startedAt, now)}</Body>
    </View>
  );
}

function loadInstruction(loadType: ExerciseLoadType, bodyWeight: number | undefined, bodyWeightUnit: "lb" | "kg") {
  const basis = bodyWeight ? `Body weight ${formatBodyWeight(bodyWeight, bodyWeightUnit)} is included.` : "Log body weight first to calculate performance.";
  return loadType === "bodyweight_plus_load" ? `Enter added weight only. ${basis}` : `Enter assistance weight. ${basis}`;
}

function loadChangeInstruction(loadType: ExerciseLoadType) {
  return loadType === "bodyweight_minus_assistance" ? "Choose less assistance" : "Choose a heavier load";
}

/** Sets the lifter logged, as opposed to empty rows or suggestions from the plan. */
function hasLoggedSets(sets: LoggedSetDraft[]) {
  return sets.some(isLoggedSet);
}

function hasEnteredSets(sets: LoggedSetDraft[]) {
  return sets.some((set) => set.weight.trim() || set.reps.trim());
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Could not update the guided workout.";
}

function setRoleLabel(role: "working" | "top_set" | "backoff", number: number) {
  if (role === "top_set") return "Top set";
  if (role === "backoff") return `Back-off set ${number - 1}`;
  return `Set ${number}`;
}

function formatSessionSets(sets: Array<{ weight: number; reps: number }>, unitSystem: "lb" | "kg") {
  return sets.map((set) => `${formatWeight(set.weight, unitSystem)} x ${set.reps}`).join(" | ");
}

function latestMachineLoadForExercise(input: {
  exerciseId: number;
  machineProfileId?: string | null;
  profile: MachineProfile | null;
  sessions: Array<{ id: number; workout_date: string; machine_profile_id?: string | null }>;
  sets: Array<{ exercise_id: number; session_id: number; weight: number; set_number: number; created_at: string; is_warmup?: number | boolean | null }>;
  unitSystem: "lb" | "kg";
  asOfDate: string;
}) {
  const sessionById = new Map(input.sessions.map((session) => [session.id, session]));
  const matching = input.sets
    .filter((set) => set.exercise_id === input.exerciseId && !set.is_warmup)
    .filter((set) => (sessionById.get(set.session_id)?.machine_profile_id ?? null) === (input.machineProfileId ?? null))
    .filter((set) => {
      const date = sessionById.get(set.session_id)?.workout_date;
      return isCalendarDate(date) && isCalendarDate(input.asOfDate) && date <= input.asOfDate;
    })
    .sort((left, right) => {
      const leftDate = sessionById.get(left.session_id)!.workout_date;
      const rightDate = sessionById.get(right.session_id)!.workout_date;
      return leftDate.localeCompare(rightDate) || left.session_id - right.session_id || left.set_number - right.set_number;
    });
  const weight = matching.at(-1)?.weight;
  if (!Number.isFinite(weight)) return null;
  if (input.profile?.stackUnit === "kg") return Number((Number(weight) / 2.2046226218).toFixed(1));
  if (input.profile?.stackUnit === "plate") return Number(weightFromStorageUnit(Number(weight), input.unitSystem).toFixed(1));
  return Number(Number(weight).toFixed(1));
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: spacing.md },
  titleCopy: { flex: 1, minWidth: 0 },
  flex: { flex: 1, gap: spacing.xs },
  timer: { flexShrink: 0, flexDirection: "row", alignItems: "center", gap: spacing.xs, backgroundColor: palette.accentSoft, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: isIron ? hybridMetrics.radius : 12 },
  timerText: { color: palette.ink, fontWeight: "900", fontVariant: ["tabular-nums"] },
  summaryRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  guidance: { backgroundColor: palette.surfaceAlt, borderRadius: isIron ? hybridMetrics.radius : 10, padding: spacing.md, gap: spacing.xs },
  // Primary action is declared last for reading order, shown first visually.
  actions: { flexDirection: "column-reverse", gap: spacing.sm },
  footerActions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: spacing.sm },
  primaryButton: { minHeight: 46, borderRadius: isIron ? hybridMetrics.radius : 9, backgroundColor: palette.action, alignItems: "center", justifyContent: "center", flexDirection: "row", paddingHorizontal: spacing.lg, ...iron({ minHeight: hybridMetrics.button, borderRadius: hybridMetrics.radius }) },
  primaryText: { color: palette.onAction, fontWeight: "900", ...iron({ ...hybridType.headline }) },
  secondaryButton: { minHeight: 44, borderRadius: isIron ? hybridMetrics.radius : 12, borderWidth: 1, borderColor: palette.border, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: spacing.xs, paddingHorizontal: spacing.md, backgroundColor: palette.surfaceAlt, ...iron({ minHeight: 52, borderRadius: hybridMetrics.radius, backgroundColor: "transparent" }) },
  endButton: { minHeight: 44, borderRadius: isIron ? hybridMetrics.radius : 12, backgroundColor: palette.surfaceAlt, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.lg },
  buttonText: { color: palette.ink, fontWeight: "800" },
  setRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs, width: "100%", minWidth: 0 },
  setNumber: { width: 18, textAlign: "center", flexShrink: 0 },
  input: { minHeight: 44, borderWidth: 1, borderColor: palette.border, borderRadius: isIron ? hybridMetrics.radius : 8, backgroundColor: palette.surface, paddingHorizontal: spacing.sm, color: palette.ink, fontSize: 16 },
  setInput: { flex: 1, flexBasis: 0, minWidth: 0 },
  setKindButton: { minHeight: 42, flexShrink: 0, borderRadius: isIron ? hybridMetrics.radius : 8, borderWidth: 1, borderColor: palette.border, justifyContent: "center", paddingHorizontal: spacing.xs },
  setKindButtonActive: { backgroundColor: palette.accentSoft, borderColor: palette.accent },
  setKindText: { color: palette.ink, fontWeight: "800", fontSize: 11 },
  setKindTextActive: { color: palette.accent },
  notes: { minHeight: 72, textAlignVertical: "top", paddingTop: spacing.sm },
  iconButton: { width: 42, height: 42, flexShrink: 0, borderRadius: isIron ? hybridMetrics.radius : 8, borderWidth: 1, borderColor: palette.border, alignItems: "center", justifyContent: "center" },
  barCalculator: { backgroundColor: palette.surfaceAlt, borderRadius: isIron ? hybridMetrics.radius : 10, padding: spacing.md, gap: spacing.md },
  calculatorInputRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  resetButton: { minHeight: 44, borderRadius: isIron ? hybridMetrics.radius : 8, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, justifyContent: "center", paddingHorizontal: spacing.md },
  barInput: { width: 68 },
  loadedBar: { height: 62, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  plateStack: { flexDirection: "row", alignItems: "center", height: 62 },
  plate: { borderRadius: 2, marginHorizontal: 1 },
  sleeve: { width: 14, height: 7, backgroundColor: palette.muted },
  shaft: { width: 98, height: 4, backgroundColor: palette.ink },
  plateControl: { flexDirection: "row", alignItems: "center", gap: spacing.xs, borderWidth: 1, borderColor: palette.border, borderRadius: isIron ? hybridMetrics.radius : 8, padding: spacing.xs },
  swatch: { width: 8, height: 20, borderRadius: 2 },
  countButton: { width: 26, height: 30, alignItems: "center", justifyContent: "center", backgroundColor: palette.surface, borderRadius: 6 },
  error: { color: palette.danger, fontWeight: "800" },
  sheetBody: { paddingHorizontal: spacing.sm, gap: spacing.md },
  disabledButton: { opacity: 0.45 },
  planChips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  planChip: { minHeight: 36, maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: spacing.xs, paddingHorizontal: spacing.md, borderRadius: 999, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, ...iron({ borderRadius: hybridMetrics.chipRadius, backgroundColor: "transparent" }) },
  planChipCurrent: { backgroundColor: palette.action, borderColor: palette.action },
  planChipDone: { backgroundColor: palette.surfaceAlt, borderColor: palette.surfaceAlt },
  planChipLabel: { flexShrink: 1, minHeight: 36, justifyContent: "center" },
  planChipRemove: { width: 20, height: 28, alignItems: "center", justifyContent: "center" },
  planChipText: { color: palette.ink, fontWeight: "700", fontSize: 13, flexShrink: 1 },
  planChipCurrentText: { color: palette.onAction },
  planChipDoneText: { color: palette.muted, fontWeight: "700", fontSize: 13, flexShrink: 1 },
  planAdd: { paddingHorizontal: spacing.sm, borderStyle: "dashed" },
  planMeta: { color: palette.muted, fontSize: 13, lineHeight: 18 },
  phoneSpecial: { paddingHorizontal: hybridMetrics.margin, paddingTop: spacing.sm, gap: spacing.md },
  phoneTitle: { color: palette.ink, ...hybridType.title1 },
  phoneOverline: { color: palette.muted, ...hybridType.label, marginBottom: -spacing.xs, paddingHorizontal: 4 },
  sheetAction: { marginTop: spacing.md },
  focusCenter: { flex: 1, justifyContent: "center", gap: spacing.md },
  focusMeta: { color: palette.muted, fontSize: 15, lineHeight: 21 },
  focusScroll: { gap: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.xl },
  focusTitle: { alignItems: "center", marginTop: focusChrome.titleTop, marginBottom: focusChrome.titleBottom, alignSelf: "center", maxWidth: "100%",
    ...iron({ alignItems: "flex-start", alignSelf: "stretch", marginTop: ironFocusChrome.titleTop, marginBottom: ironFocusChrome.titleBottom }) },
  ironKicker: { lineHeight: ironFocusChrome.kicker },
  focusTitleGrouped: { marginBottom: spacing.md },
  focusTitleRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs, maxWidth: "100%", ...iron({ justifyContent: "flex-start" }) },
  focusSuperset: { color: palette.muted, fontSize: 13, fontWeight: "700", marginTop: 2 },
  focusTarget: { color: palette.ink, fontSize: 13, lineHeight: focusChrome.targetLine, fontWeight: "700" },
  focusTargetNote: { color: palette.muted, fontSize: 13, lineHeight: focusChrome.targetLine, textAlign: isIron ? "left" : "center" },
  swapCard: { backgroundColor: palette.surfaceAlt, borderRadius: isIron ? hybridMetrics.radius : 12, padding: spacing.md, gap: spacing.sm },
  swapText: { color: palette.ink, fontSize: 13, lineHeight: 18 },
  segment: { flexDirection: "row", borderRadius: isIron ? hybridMetrics.radius : 10, borderWidth: 1, borderColor: palette.border, overflow: "hidden" },
  segmentItem: { flex: 1, minHeight: 36, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.sm },
  segmentItemOn: { backgroundColor: palette.action },
  segmentText: { color: palette.ink, fontSize: 13, fontWeight: "700" },
  segmentTextOn: { color: palette.onAction },
  altList: { borderRadius: isIron ? hybridMetrics.radius : 12, backgroundColor: palette.surfaceAlt },
  altRow: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md, paddingHorizontal: spacing.md },
  altRowBorder: { borderTopWidth: 1, borderTopColor: palette.border },
  altName: { color: palette.ink, fontSize: 15, fontWeight: "700", flexShrink: 1 },
  historyCard: { borderRadius: isIron ? hybridMetrics.radius : 12, backgroundColor: isIron ? palette.surface : palette.surfaceAlt, padding: spacing.md, gap: spacing.xs },
  historySet: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 24 },
  historySetValue: { color: palette.ink, fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
  historyWarmup: { color: palette.muted },
  historyNote: { color: palette.muted, fontSize: 13, lineHeight: 18, fontStyle: "italic", marginTop: spacing.xs },
  focusTitleText: { color: palette.ink, fontSize: 22, lineHeight: focusChrome.titleLine, fontWeight: "800", textAlign: "center", flexShrink: 1,
    ...iron({ ...hybridType.largeTitle, lineHeight: ironFocusChrome.titleLine, textAlign: "left" as const }) },
  focusLink: { minHeight: 40, alignItems: "center", justifyContent: "center" },
  focusLinkText: { color: palette.muted, fontSize: 14, fontWeight: "700", textDecorationLine: "underline" },
  focusSheet: { gap: spacing.md },
  sheetScroll: { flexShrink: 1 },
  focusNote: { minHeight: 110, textAlignVertical: "top", paddingTop: spacing.sm },
  stepInput: { textAlign: "center", borderWidth: 0, backgroundColor: palette.surfaceAlt, fontVariant: ["tabular-nums"] },
  planSearch: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: palette.border, borderRadius: isIron ? hybridMetrics.radius : 12, backgroundColor: palette.surface },
  planSearchInput: { flex: 1, minWidth: 0, minHeight: 44, fontSize: 16, color: palette.ink },
  planSearchClear: { minHeight: 32, minWidth: 32, alignItems: "center", justifyContent: "center" },
}));

/** Planned-muscle exercises not yet done in this workout, most recently trained first. */
function suggestedExercises(exercises: Exercise[], plannedMuscles: readonly string[], doneIds: Array<number | null | undefined>, sessions: Array<{ id: number; workout_date: string }>, sets: Array<{ session_id: number; exercise_id: number }>) {
  if (!plannedMuscles.length) return [];
  const lastTrained = new Map<number, string>();
  const dateBySession = new Map(sessions.map((session) => [session.id, session.workout_date]));
  for (const set of sets) {
    const date = dateBySession.get(set.session_id);
    if (date && date > (lastTrained.get(set.exercise_id) ?? "")) lastTrained.set(set.exercise_id, date);
  }
  const done = new Set(doneIds);
  return exercises.filter((exercise) => plannedMuscles.includes(exercise.primary_muscle) && !done.has(exercise.id))
    .sort((a, b) => (lastTrained.get(b.id) ?? "").localeCompare(lastTrained.get(a.id) ?? "") || a.name.localeCompare(b.name));
}
