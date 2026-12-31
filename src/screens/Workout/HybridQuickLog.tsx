import { ChevronDown, ChevronUp } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { SheetModal } from "@/components/SheetModal";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { DateRow } from "@/components/DateRow";
import { GroupedList, ListRow } from "@/components/GroupedList";
import { MachineProfilePanel } from "@/components/MachineProfilePanel";
import { Screen } from "@/components/Screen";
import { SearchableExercisePicker } from "@/components/SearchableExercisePicker";
import { SetEditor } from "@/components/SetEditor";
import { isMachineLoadType, type ExerciseLoadType } from "@/constants/exercises";
import type { MachineProfileDraft } from "@/constants/machineProfiles";
import type { CustomExerciseInput, Exercise, LoggedSetDraft, MachineProfile, UnitSystem } from "@/types";
import { weightColumn } from "@/screens/Logs/historyModel";
import { formatWeekdayShort, todayIso } from "@/utils/date";
import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { keyboardDismissProps } from "@/utils/keyboard";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";

/** Logging one exercise you've already done: which, when, and its sets. */
export function HybridQuickLog(props: {
  ready: boolean;
  locked: boolean;
  pending: boolean;
  saveState: "idle" | "saving" | "saved";
  recoveryFailed: boolean;
  error: string | null;
  exercises: Exercise[];
  exercise: Exercise | null;
  opensPicker: boolean;
  loadType: ExerciseLoadType;
  unit: UnitSystem;
  date: string;
  sets: LoggedSetDraft[];
  previous: Array<{ weight: string; reps: string }>;
  previousDate: string | null;
  notes: string;
  machines: MachineProfile[];
  machineId: string | null;
  lastMachineLoad: number | null;
  onPick: (id: number) => void;
  onCreate: (input: CustomExerciseInput) => Promise<Exercise>;
  onDate: (date: string) => void;
  onSets: (sets: LoggedSetDraft[]) => void;
  onRepeat: () => void;
  onNotes: (notes: string) => void;
  onMachine: (id: string | null) => void;
  onSaveMachine: (profile: MachineProfileDraft) => Promise<MachineProfile>;
  onDeleteMachine: (id: string) => Promise<void>;
  onSave: () => void;
  onReload: () => void;
  onAnother: () => void;
  onHistory: () => void;
  onDone: () => void;
}) {
  const { palette, styles } = useStyles();
  const { exercise, sets, unit, locked, saveState } = props;
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  // With nothing to carry on with, the first question is which exercise.
  const asked = useRef(false);
  useEffect(() => {
    if (!props.ready || asked.current) return;
    asked.current = true;
    if (props.opensPicker) setPicking(true); else setChosen(true);
  }, [props.opensPicker, props.ready]);
  const named = chosen ? exercise : null;
  const filled = sets.filter((set) => set.weight.trim() || set.reps.trim()).length;
  const when = props.date === todayIso() ? "today" : formatWeekdayShort(props.date);

  if (saveState === "saved") return (
    <Screen>
      <View style={styles.saved} accessibilityLiveRegion="polite">
        <Text style={styles.overline}>{`Logged · ${when}`.toUpperCase()}</Text>
        <Text style={styles.savedTitle}>{exercise?.name ?? "Exercise"}</Text>
      </View>
      <Button label="Done" variant="primary" size="lg" fullWidth onPress={props.onDone} />
      <GroupedList>
        <ListRow title="Log another exercise" tone="accent" onPress={() => { setChosen(false); props.onAnother(); setPicking(true); }} />
        <ListRow title="See it in History" onPress={props.onHistory} />
      </GroupedList>
      {props.error ? <Text accessibilityRole="alert" style={styles.error}>{props.error}</Text> : null}
    </Screen>
  );

  return (
    <Screen>
      {props.recoveryFailed ? <GroupedList><ListRow title={props.ready ? "This entry isn't backed up" : "Your unfinished entry didn't load"} subtitle={props.ready ? "Save it before you leave. Tap to go back to the last copy instead." : "Nothing you logged is affected. Tap to try again."} onPress={props.onReload} /></GroupedList> : null}
      <GroupedList>
        <ListRow title={named?.name ?? "Choose an exercise"} subtitle={named ? named.primary_muscle : null} tone={named ? "ink" : "accent"} disabled={locked} accessibilityHint="Opens the exercise list" onPress={() => setPicking(true)} />
        <DateRow value={props.date} maximumDate={todayIso()} disabled={locked} onChange={props.onDate} />
      </GroupedList>
      {named ? <>
        {props.previous.length ? <GroupedList><ListRow title="Same as last time" tone="accent" disabled={locked} onPress={props.onRepeat}
          subtitle={`${props.previous.map((set) => `${set.weight} × ${set.reps}`).slice(0, 4).join(", ")}${props.previous.length > 4 ? "…" : ""}${props.previousDate ? ` · ${formatWeekdayShort(props.previousDate)}` : ""}`} /></GroupedList> : null}
        <SetEditor sets={sets} weightLabel={weightColumn(props.loadType, unit)} placeholders={props.previous} disabled={locked} onChange={props.onSets} />
        {props.loadType === "bodyweight_plus_load" ? <Text style={styles.hint}>Enter only the weight you added. Use 0 for bodyweight alone.</Text> : props.loadType === "bodyweight_minus_assistance" ? <Text style={styles.hint}>Enter how much the machine helped. Use 0 for no help.</Text> : null}
        {isMachineLoadType(props.loadType) ? <MachineProfilePanel profiles={props.machines} selectedProfileId={props.machineId} exerciseId={named.id} exerciseName={named.name} unitSystem={unit} lastLoad={props.lastMachineLoad}
          onSelectProfile={props.onMachine} onSaveProfile={props.onSaveMachine} onDeleteProfile={props.onDeleteMachine} /> : null}
        <GroupedList>
          <ListRow title="Note" subtitle={noteOpen ? null : props.notes.trim() || null} value={props.notes.trim() ? null : "Optional"} chevron={false} accessibilityState={{ expanded: noteOpen }}
            trailing={noteOpen ? <ChevronUp size={18} color={palette.tertiary} /> : <ChevronDown size={18} color={palette.tertiary} />} onPress={() => setNoteOpen(!noteOpen)} />
          {noteOpen ? <TextInput accessibilityLabel="Note" style={styles.note} value={props.notes} editable={!locked} onChangeText={props.onNotes} multiline placeholder="Anything to remember" placeholderTextColor={palette.muted} /> : null}
        </GroupedList>
        {props.pending && saveState !== "saving" ? <Text style={styles.hint}>We couldn't confirm your last save. Try again: it won't be added twice.</Text> : null}
        {props.error ? <Text accessibilityRole="alert" style={styles.error}>{props.error}</Text> : null}
        <Button label={props.pending && saveState !== "saving" ? "Try again" : filled ? `Save ${filled} ${filled === 1 ? "set" : "sets"}` : "Save"} variant="primary" size="lg" fullWidth loading={saveState === "saving"} disabled={!props.ready || (!filled && !props.pending)} onPress={props.onSave} />
      </> : null}

      <SheetModal visible={picking} transparent animationType="none" statusBarTranslucent onRequestClose={() => setPicking(false)}>
        {picking ? <BottomSheet title="Which exercise?" onClose={() => setPicking(false)}>
          <ScrollView {...keyboardDismissProps} style={styles.scroll} contentContainerStyle={styles.sheet}>
            <SearchableExercisePicker exercises={props.exercises} caption="" disabled={locked} onCreate={props.onCreate} onSelect={(id) => { setPicking(false); setChosen(true); props.onPick(id); }} />
          </ScrollView>
        </BottomSheet> : null}
      </SheetModal>
    </Screen>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  saved: { backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, padding: spacing.xl, gap: spacing.sm, alignItems: "center" },
  overline: { color: palette.muted, ...hybridType.overline },
  savedTitle: { color: palette.ink, ...hybridType.title1, textAlign: "center" },
  hint: { color: palette.muted, ...hybridType.footnote, paddingHorizontal: spacing.xs },
  error: { color: palette.danger, ...hybridType.callout, paddingHorizontal: spacing.xs },
  note: { minHeight: 88, textAlignVertical: "top", color: palette.ink, fontSize: 17, padding: spacing.lg, paddingTop: spacing.sm },
  scroll: { flexShrink: 1 },
  sheet: { paddingBottom: spacing.sm }
}));
