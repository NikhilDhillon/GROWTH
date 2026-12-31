import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { SheetModal } from "@/components/SheetModal";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { DatePickerField } from "@/components/DatePickerField";
import { GroupedList, ListRow } from "@/components/GroupedList";
import { MachineProfilePanel } from "@/components/MachineProfilePanel";
import { SetEditor } from "@/components/SetEditor";
import { getExerciseLoadType, isMachineLoadType } from "@/constants/exercises";
import { keepUntouchedWeights, shortLoad, weightColumn } from "@/screens/Logs/historyModel";
import { useFitnessStore } from "@/store/useFitnessStore";
import type { LoggedSetDraft, UnitSystem } from "@/types";
import { useAfterDismiss } from "@/utils/afterDismiss";
import { formatWeekdayDate, todayIso } from "@/utils/date";
import { confirmDeletion } from "@/utils/deletion";
import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { keyboardDismissProps } from "@/utils/keyboard";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { formatWeightInput } from "@/utils/units";

type Draft = { workoutDate: string; notes: string; unitSystem: UnitSystem; machineProfileId: string | null; sets: LoggedSetDraft[] };

/**
 * One exercise as it was logged: its sets, note and machine, and the way to correct or delete it.
 * History, the workout page and a lift's sessions all open this, so fixing a set is the same everywhere.
 */
export function EntrySheet({ sessionId, onClose, onOpenLift, onDeleted, correctOnly = false }: {
  sessionId: number | null;
  onClose: () => void;
  onOpenLift?: (exerciseId: number) => void;
  onDeleted?: () => void;
  /** During a workout: opens straight on the sets, without the date or delete, and closes once saved. */
  correctOnly?: boolean;
}) {
  const { palette, styles } = useStyles();
  const session = useFitnessStore((state) => state.sessions.find((item) => item.id === sessionId));
  const allSets = useFitnessStore((state) => state.sets);
  const exercises = useFitnessStore((state) => state.exercises);
  const machineProfiles = useFitnessStore((state) => state.machineProfiles);
  const unit = useFitnessStore((state) => state.unitSystem) ?? "lb";
  const updateWorkoutLog = useFitnessStore((state) => state.updateWorkoutLog);
  const updateWorkoutMachineProfile = useFitnessStore((state) => state.updateWorkoutMachineProfile);
  const deleteWorkoutLog = useFitnessStore((state) => state.deleteWorkoutLog);
  const saveMachineProfile = useFitnessStore((state) => state.saveMachineProfile);
  const deleteMachineProfile = useFitnessStore((state) => state.deleteMachineProfile);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<"saving" | "deleting" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { after, onDismiss } = useAfterDismiss();
  useEffect(() => { setDraft(null); setError(null); setBusy(null); }, [sessionId]);

  const sets = useMemo(() => allSets.filter((set) => set.session_id === sessionId).sort((a, b) => a.set_number - b.set_number), [allSets, sessionId]);
  const exercise = exercises.find((item) => item.id === sets[0]?.exercise_id);
  const saved = useMemo<Draft | null>(() => session ? {
    workoutDate: session.workout_date, notes: session.notes ?? "", unitSystem: unit, machineProfileId: session.machine_profile_id ?? null,
    sets: sets.map((set) => ({ reps: String(set.reps), weight: formatWeightInput(set.weight, unit), isWarmup: Boolean(set.is_warmup) }))
  } : null, [session, sets, unit]);
  useEffect(() => { if (correctOnly && sessionId !== null && saved) setDraft((current) => current ?? saved); }, [correctOnly, sessionId, saved]);
  const loadType = getExerciseLoadType(exercise ?? "");
  const machine = isMachineLoadType(loadType);
  const machineName = machineProfiles.find((profile) => profile.id === session?.machine_profile_id)?.label;
  const changed = Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved));
  const weightLabel = weightColumn(loadType, unit);

  async function close() {
    if (busy) return;
    if (changed && !await confirmDeletion({ title: "Discard your changes?", message: "The sets stay as they were saved.", confirmLabel: "Discard" })) return;
    onClose();
  }

  async function save() {
    if (!draft || !saved || !exercise || sessionId === null || busy) return;
    setBusy("saving");
    setError(null);
    try {
      // A machine alone goes through its own write, so an old entry's sets are never re-saved for it.
      const onlyMachine = JSON.stringify({ ...draft, machineProfileId: null }) === JSON.stringify({ ...saved, machineProfileId: null });
      if (onlyMachine) await updateWorkoutMachineProfile({ sessionId, exerciseId: exercise.id, machineProfileId: draft.machineProfileId });
      else await updateWorkoutLog({ sessionId, exerciseId: exercise.id, ...draft, sets: keepUntouchedWeights(draft.sets, sets, draft.unitSystem) });
      setDraft(null);
      if (correctOnly) onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Your changes aren't saved. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (sessionId === null || busy) return;
    if (!await confirmDeletion({ title: `Delete ${exercise?.name ?? "this exercise"} from this workout?`, message: `${sets.length === 1 ? "Its set goes" : `Its ${sets.length} sets go`} from History and Progress too. You can't undo this.` })) return;
    setBusy("deleting");
    setError(null);
    try {
      if (onDeleted) after(onDeleted);
      await deleteWorkoutLog(sessionId);
      onClose();
    } catch (caught) {
      after(() => undefined);
      setError(caught instanceof Error ? caught.message : "It's still here: deleting didn't work. Try again.");
    } finally {
      setBusy(null);
    }
  }


  return (
    <SheetModal visible={sessionId !== null} transparent animationType="none" statusBarTranslucent onRequestClose={() => void close()} onDismiss={onDismiss}>
      {sessionId !== null ? (
        <BottomSheet title={draft ? "Edit sets" : exercise?.name ?? "Exercise"} eyebrow={draft ? exercise?.name : session ? formatWeekdayDate(session.workout_date) : undefined} disabled={busy !== null} onClose={() => void close()}>
          {!draft ? (
            <ScrollView {...keyboardDismissProps} style={styles.scroll} contentContainerStyle={styles.body}>
              {sets.length ? (
                <GroupedList>
                  {sets.map((set, index) => {
                    const number = sets.slice(0, index + 1).filter((item) => !item.is_warmup).length;
                    return <ListRow key={set.id} leading={<Text style={styles.number}>{set.is_warmup ? "W" : number}</Text>} title={`${shortLoad(set.weight, loadType, unit)} × ${set.reps}`} value={set.is_warmup ? "Warm-up" : null}
                      accessibilityLabel={`${set.is_warmup ? "Warm-up" : `Set ${number}`}, ${shortLoad(set.weight, loadType, unit)} ${unit}, ${set.reps} reps`} />;
                  })}
                </GroupedList>
              ) : <GroupedList><ListRow title="These sets aren't on this phone" subtitle="They may have been deleted on another device." /></GroupedList>}
              {session?.notes || machineName ? (
                <GroupedList>
                  {machineName ? <ListRow title="Machine" value={machineName} /> : null}
                  {session?.notes ? <ListRow title="Note" subtitle={session.notes} /> : null}
                </GroupedList>
              ) : null}
              <GroupedList>
                {saved && exercise ? <ListRow title="Edit sets, date or note" tone="accent" onPress={() => { setError(null); setDraft(saved); }} /> : null}
                {exercise && onOpenLift ? <ListRow title={`All ${exercise.name} sessions`} tone="accent" onPress={() => { after(() => onOpenLift(exercise.id)); onClose(); }} /> : null}
                {saved ? <ListRow title={busy === "deleting" ? "Deleting…" : "Delete from this workout"} tone="danger" disabled={busy !== null} onPress={() => void remove()} /> : null}
              </GroupedList>
              {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            </ScrollView>
          ) : (
            <>
              <ScrollView {...keyboardDismissProps} style={styles.scroll} contentContainerStyle={styles.body}>
                <SetEditor sets={draft.sets} weightLabel={weightLabel} onChange={(next) => setDraft((current) => current ? { ...current, sets: next } : current)} />
                {correctOnly ? null : <DatePickerField value={draft.workoutDate} maximumDate={todayIso()} onChange={(workoutDate) => setDraft((current) => current ? { ...current, workoutDate } : current)} />}
                {machine ? <MachineProfilePanel profiles={machineProfiles} selectedProfileId={draft.machineProfileId} exerciseId={exercise?.id} exerciseName={exercise?.name} unitSystem={unit}
                  onSelectProfile={(machineProfileId) => setDraft((current) => current ? { ...current, machineProfileId } : current)} onSaveProfile={saveMachineProfile} onDeleteProfile={deleteMachineProfile} /> : null}
                <TextInput accessibilityLabel="Note" value={draft.notes} onChangeText={(notes) => setDraft((current) => current ? { ...current, notes } : current)} multiline placeholder="Add a note" placeholderTextColor={palette.muted} style={[styles.input, styles.note]} />
              </ScrollView>
              {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
              <Button label={busy === "saving" ? "Saving…" : "Save changes"} variant="primary" size="lg" fullWidth disabled={!changed} loading={busy === "saving"} onPress={() => void save()} />
            </>
          )}
        </BottomSheet>
      ) : null}
    </SheetModal>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  scroll: { flexShrink: 1 },
  body: { gap: spacing.md, paddingBottom: spacing.sm },
  number: { width: 20, color: palette.muted, ...hybridType.callout, fontWeight: "600", textAlign: "center", fontVariant: ["tabular-nums"] },
  input: { flex: 1, minWidth: 0, minHeight: 48, borderRadius: hybridMetrics.radius, backgroundColor: palette.surface, color: palette.ink, fontSize: 18, fontWeight: "600", textAlign: "center", fontVariant: ["tabular-nums"] },
  note: { flex: 0, minHeight: 72, padding: spacing.lg, textAlign: "left", textAlignVertical: "top", fontSize: 17, fontWeight: "400" },
  error: { color: palette.danger, ...hybridType.callout }
}));
