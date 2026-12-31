import { ChevronDown, ChevronUp, Minus, Plus } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Button } from "@/components/Button";
import { DateRow } from "@/components/DateRow";
import { GroupedList, ListRow, Section, SectionFooter, SectionHeader } from "@/components/GroupedList";
import { Screen } from "@/components/Screen";
import type { BodyMeasurementLog } from "@/types";
import { bodyMeasurementDefinitions, bodyMeasurementValuesFromStorage, type BodyMeasurementKey } from "@/utils/bodyMeasurements";
import { formatWeekdayShort, todayIso } from "@/utils/date";
import { hybridMetrics, hybridType, ironNumberScaleCap } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { pressableFeedback } from "@/utils/touch";
import { tapeFieldCount, type BodyCheckInDraft, type BodyCheckInField } from "./bodyCheckInForm";
import { steppedWeight, typedWeight, weighInNote, weighInStep } from "./checkInModel";

export type SavedCheckIn = { weight: string; loggedDate: string; unit: string; tape: number };

/** A check-in on phones: today's weight and Save, with tape and a note underneath for the days you want them. */
export function HybridCheckIn(props: {
  draft: BodyCheckInDraft;
  original: BodyCheckInDraft | null;
  logs: readonly BodyMeasurementLog[];
  locked: boolean;
  ready: boolean;
  saving: boolean;
  deleting: boolean;
  unavailable: boolean;
  recoveryFailed: boolean;
  conflicting: BodyMeasurementLog | undefined;
  error: string | null;
  saved: SavedCheckIn | null;
  onChange: (patch: Partial<BodyCheckInDraft>) => void;
  onChangeField: (key: BodyMeasurementKey, patch: Partial<BodyCheckInField>) => void;
  onChangeDate: (date: string) => void;
  onToggleTape: () => void;
  onSave: () => void;
  onEdit: (log: BodyMeasurementLog) => void;
  onNew: () => void;
  onDelete: (log: BodyMeasurementLog) => void;
  onReloadData: () => void;
  onReloadDraft: () => void;
  onOpen: (page: "weight" | "tape") => void;
  onDone: () => void;
}) {
  const { palette, styles } = useStyles();
  const { draft, original, logs, locked, saving, conflicting, saved } = props;
  const [noteOpen, setNoteOpen] = useState(false);
  const unit = draft.inputUnits.weight;
  const spoken = unit === "kg" ? "kilograms" : "pounds";
  const note = weighInNote(draft, logs);
  // A saved weight keeps its exact value until it's changed; the box shows it to one decimal.
  const shownWeight = original && draft.weight && draft.weight === original.weight ? String(Math.round(Number(draft.weight) * 10) / 10) : draft.weight;
  const tapeCount = tapeFieldCount(draft.fields);
  const day = draft.loggedDate === todayIso() ? "today" : formatWeekdayShort(draft.loggedDate);
  const empty = !draft.pending && !draft.weight.trim() && !tapeCount;
  // Holding a button repeats its step, so the interval reads the weight as it is now, not as it was when the hold began.
  const latest = useRef({ from: null as number | null, locked, onChange: props.onChange });
  latest.current = { from: typedWeight(shownWeight) ?? note.previous, locked, onChange: props.onChange };
  const repeat = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopRepeat = () => {
    if (repeat.current) clearInterval(repeat.current);
    repeat.current = null;
  };
  useEffect(() => stopRepeat, []);
  const step = (direction: 1 | -1) => {
    const { from, locked: held, onChange } = latest.current;
    if (from === null || held) return stopRepeat();
    const next = steppedWeight(from, direction);
    latest.current.from = next;
    onChange({ weight: next.toFixed(1) });
  };
  const startRepeat = (direction: 1 | -1) => {
    stopRepeat();
    repeat.current = setInterval(() => step(direction), 110);
  };

  if (saved) {
    const parts = [saved.weight.trim() ? `${saved.weight.trim()} ${saved.unit}` : null, saved.tape ? `${saved.tape} tape ${saved.tape === 1 ? "measurement" : "measurements"}` : null].filter(Boolean).join(" and ");
    return (
      <Screen>
        <View style={styles.card} accessibilityLiveRegion="polite">
          <Text style={styles.overline}>{`Saved · ${saved.loggedDate === todayIso() ? "today" : formatWeekdayShort(saved.loggedDate)}`.toUpperCase()}</Text>
          <Text maxFontSizeMultiplier={ironNumberScaleCap} style={styles.savedValue}>{parts}</Text>
        </View>
        <Button label="Done" variant="primary" size="lg" fullWidth onPress={props.onDone} />
        <GroupedList>
          <ListRow title="See your bodyweight" onPress={() => props.onOpen("weight")} />
          <ListRow title="See your tape measurements" onPress={() => props.onOpen("tape")} />
          <ListRow title={saved.tape ? "Change this check-in" : "Add tape measurements"} tone="accent" onPress={() => {
            const log = logs.find((item) => item.logged_date === saved.loggedDate);
            if (log) props.onEdit(log); else props.onNew();
          }} />
        </GroupedList>
        {props.error ? <Text accessibilityRole="alert" style={styles.error}>{props.error}</Text> : null}
      </Screen>
    );
  }

  const saveArea = (
    <View style={styles.save}>
      {conflicting && !draft.pending ? <GroupedList><ListRow title={`You already checked in ${day}`} subtitle="Open it to change it, or pick another date." onPress={() => props.onEdit(conflicting)} /></GroupedList> : null}
      {draft.pending && !saving ? <Text style={styles.message}>We couldn't confirm your last save. Try again: it won't be added twice.</Text> : null}
      {props.error ? <Text accessibilityRole="alert" style={styles.error}>{props.error}</Text> : null}
      <Button label={draft.pending && !saving ? "Try again" : draft.expected ? "Save changes" : "Save"} accessibilityLabel="Save check-in" variant="primary" size="lg" fullWidth loading={saving}
        disabled={!props.ready || props.unavailable || props.deleting || empty} onPress={props.onSave} />
    </View>
  );

  return (
    <Screen>
      {props.unavailable ? <GroupedList><ListRow title="This check-in isn't here" subtitle="It may have been deleted. Tap to look again." onPress={props.onReloadData} /></GroupedList> : null}
      {props.recoveryFailed ? <GroupedList><ListRow title="Your unfinished check-in didn't load" subtitle="Nothing you saved is affected. Tap to load it again." onPress={props.onReloadDraft} /></GroupedList> : null}
      <GroupedList>
        <DateRow value={draft.loggedDate} maximumDate={todayIso()} disabled={locked} onChange={props.onChangeDate} />
      </GroupedList>
      <View style={styles.card}>
        <Text style={styles.overline}>BODYWEIGHT</Text>
        <View style={styles.weightRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Minus ${weighInStep} ${spoken}`} disabled={locked} onPress={() => step(-1)} onLongPress={() => startRepeat(-1)} onPressOut={stopRepeat} delayLongPress={350} style={pressableFeedback(styles.step)}><Minus size={24} color={palette.ink} /></Pressable>
          <View style={styles.weightValue}>
            <TextInput accessibilityLabel={`Bodyweight in ${spoken}`} style={styles.weightInput} value={shownWeight} editable={!locked} onChangeText={(weight) => props.onChange({ weight })} selectTextOnFocus
              keyboardType="decimal-pad" inputMode="decimal" returnKeyType="done" onSubmitEditing={props.onSave} submitBehavior="blurAndSubmit"
              placeholder={note.previous !== null ? note.previous.toFixed(1) : "0.0"} placeholderTextColor={palette.tertiary} maxFontSizeMultiplier={ironNumberScaleCap} />
            <Text style={styles.weightUnit}>{unit}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Plus ${weighInStep} ${spoken}`} disabled={locked} onPress={() => step(1)} onLongPress={() => startRepeat(1)} onPressOut={stopRepeat} delayLongPress={350} style={pressableFeedback(styles.step)}><Plus size={24} color={palette.ink} /></Pressable>
        </View>
        {note.text ? <Text style={styles.weightNote}>{note.text}</Text> : null}
        {note.previous !== null && !locked ? <Pressable accessibilityElementsHidden={Boolean(draft.weight.trim())} importantForAccessibility={draft.weight.trim() ? "no-hide-descendants" : "auto"} disabled={Boolean(draft.weight.trim())} accessibilityRole="button" accessibilityLabel={`Same as last time, ${note.previous.toFixed(1)} ${spoken}`} onPress={() => props.onChange({ weight: note.previous!.toFixed(1) })} style={pressableFeedback([styles.same, Boolean(draft.weight.trim()) && styles.spent])}>
          <Text style={styles.sameText}>Same as last time</Text>
        </Pressable> : null}
      </View>
      {draft.tapeExpanded ? null : saveArea}

      <GroupedList>
        <ListRow title="Tape measurements" value={tapeCount ? `${tapeCount} entered` : "Optional"} valueTone={tapeCount ? "ink" : "muted"} disabled={!props.ready} chevron={false} accessibilityState={{ expanded: draft.tapeExpanded }}
          trailing={draft.tapeExpanded ? <ChevronUp size={18} color={palette.tertiary} /> : <ChevronDown size={18} color={palette.tertiary} />} onPress={props.onToggleTape} />
        <ListRow title="Note" subtitle={noteOpen ? null : draft.notes.trim() || null} value={draft.notes.trim() ? null : "Optional"} chevron={false} accessibilityState={{ expanded: noteOpen }}
          trailing={noteOpen ? <ChevronUp size={18} color={palette.tertiary} /> : <ChevronDown size={18} color={palette.tertiary} />} onPress={() => setNoteOpen(!noteOpen)} />
        {noteOpen ? <TextInput accessibilityLabel="Note" style={styles.noteInput} value={draft.notes} editable={!locked} onChangeText={(notes) => props.onChange({ notes })} multiline placeholder="Slept badly, just back from holiday…" placeholderTextColor={palette.muted} /> : null}
      </GroupedList>
      {draft.tapeExpanded ? <>
        {(["Torso", "Arms", "Legs"] as const).map((group) => <TapeGroup key={group} group={group} {...props} />)}
        <SectionFooter>Fill in only what you measured. Left and right can differ, so you can record both.</SectionFooter>
        {saveArea}
      </> : null}

      {draft.expected ? <GroupedList>
        <ListRow title="Start a new check-in" tone="accent" disabled={saving || props.deleting || draft.pending !== null} onPress={props.onNew} />
        <ListRow title={props.deleting ? "Deleting…" : "Delete this check-in"} tone="danger" disabled={locked} onPress={() => props.onDelete(draft.expected!)} />
      </GroupedList> : null}
      <GroupedList>
        <ListRow title="Past weigh-ins" onPress={() => props.onOpen("weight")} />
        <ListRow title="Past tape measurements" onPress={() => props.onOpen("tape")} />
      </GroupedList>
    </Screen>
  );
}

function TapeGroup({ group, draft, original, logs, locked, onChangeField }: {
  group: "Torso" | "Arms" | "Legs"; draft: BodyCheckInDraft; original: BodyCheckInDraft | null; logs: readonly BodyMeasurementLog[]; locked: boolean; onChangeField: (key: BodyMeasurementKey, patch: Partial<BodyCheckInField>) => void;
}) {
  const { palette, styles } = useStyles();
  const unit = draft.inputUnits.circumference;
  const box = (key: BodyMeasurementKey, name: string, part: "value" | "left" | "right", placeholder: string) => {
    const text = draft.fields[key][part];
    const saved = original?.fields[key][part];
    return <TextInput accessibilityLabel={`${name} in ${unit === "cm" ? "centimetres" : "inches"}`} style={styles.tapeInput} value={saved && text === saved ? String(Math.round(Number(text) * 10) / 10) : text} editable={!locked} onChangeText={(value) => onChangeField(key, { [part]: value })}
      keyboardType="decimal-pad" inputMode="decimal" returnKeyType="done" placeholder={placeholder} placeholderTextColor={palette.tertiary} selectTextOnFocus maxFontSizeMultiplier={1.4} />;
  };
  return (
    <Section>
      <SectionHeader title={`${group} · ${unit}`} />
      <GroupedList>
        {bodyMeasurementDefinitions.filter((definition) => definition.group === group).map((definition) => {
          const field = draft.fields[definition.key];
          const last = lastTape(logs, draft, definition.key);
          const sides = definition.sided && field.mode === "sides";
          return (
            <View key={definition.key} style={styles.tapeRow}>
              <View style={styles.tapeName}>
                <Text style={styles.tapeTitle}>{definition.label}</Text>
                {"hint" in definition ? <Text style={styles.tapeHint}>{definition.hint}</Text> : null}
                {definition.sided ? <Pressable accessibilityRole="button" accessibilityLabel={sides ? `Use one number for ${definition.label}` : `Enter left and right for ${definition.label}`} disabled={locked} hitSlop={{ top: 8, bottom: 8, right: 12 }}
                  onPress={() => onChangeField(definition.key, { mode: sides ? "single" : "sides" })} style={pressableFeedback(styles.sideToggle)}><Text style={styles.sideToggleText}>{sides ? "Use one number" : "Left and right"}</Text></Pressable> : null}
              </View>
              {sides ? <View style={styles.sides}>
                {(["left", "right"] as const).map((side) => <View key={side} style={styles.side}><Text style={styles.sideName}>{side === "left" ? "L" : "R"}</Text>{box(definition.key, `${definition.label}, ${side}`, side, last?.[side] ?? "—")}</View>)}
              </View> : box(definition.key, definition.label, "value", last?.value ?? "—")}
            </View>
          );
        })}
      </GroupedList>
    </Section>
  );
}

/** The last measurement of a body part, shown faintly in its empty box. It is never saved for you. */
function lastTape(logs: readonly BodyMeasurementLog[], draft: BodyCheckInDraft, key: BodyMeasurementKey) {
  const log = logs.filter((item) => item.id !== draft.expected?.id && item.logged_date <= draft.loggedDate && item.measurements[key] !== undefined).sort((left, right) => right.logged_date.localeCompare(left.logged_date))[0];
  if (!log) return null;
  const value = bodyMeasurementValuesFromStorage(log.measurements, draft.inputUnits.circumference)[key];
  const text = (number: number | undefined) => number === undefined ? undefined : (Math.round(number * 10) / 10).toFixed(1);
  if (typeof value === "number") return { value: text(value), left: undefined, right: undefined };
  if (value?.mode === "single") return { value: text(value.value), left: text(value.value), right: text(value.value) };
  return value ? { value: text(value.left ?? value.right), left: text(value.left), right: text(value.right) } : null;
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  card: { backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, padding: spacing.lg, gap: spacing.md, alignItems: "center" },
  overline: { color: palette.muted, ...hybridType.overline },
  savedValue: { color: palette.ink, ...hybridType.title1, textAlign: "center" },
  weightRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, alignSelf: "stretch", justifyContent: "space-between" },
  step: { width: hybridMetrics.wellButton, height: hybridMetrics.wellButton, borderRadius: hybridMetrics.wellButton / 2, backgroundColor: palette.surfaceAlt, alignItems: "center", justifyContent: "center" },
  weightValue: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 4 },
  weightInput: { minWidth: 96, textAlign: "center", color: palette.ink, ...hybridType.record, lineHeight: undefined, paddingVertical: 0 },
  weightUnit: { color: palette.muted, ...hybridType.headline },
  weightNote: { color: palette.muted, ...hybridType.footnote, textAlign: "center", fontVariant: ["tabular-nums"] },
  same: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.md, marginVertical: -spacing.sm },
  // Keeps its place once used, so Save never moves under a thumb.
  spent: { opacity: 0 },
  sameText: { color: palette.accent, ...hybridType.callout, fontWeight: "600" },
  save: { gap: spacing.md },
  message: { color: palette.ink, ...hybridType.callout, paddingHorizontal: spacing.xs },
  error: { color: palette.danger, ...hybridType.callout, paddingHorizontal: spacing.xs },
  noteInput: { minHeight: 88, textAlignVertical: "top", color: palette.ink, fontSize: 17, paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md },
  tapeRow: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  tapeName: { flex: 1, minWidth: 0, gap: 2 },
  tapeTitle: { color: palette.ink, ...hybridType.body },
  tapeHint: { color: palette.muted, ...hybridType.footnote },
  sideToggle: { minHeight: 28, justifyContent: "center", alignSelf: "flex-start" },
  sideToggleText: { color: palette.accent, ...hybridType.footnote },
  tapeInput: { width: 76, minHeight: 44, textAlign: "center", color: palette.ink, fontSize: 18, fontWeight: "600", fontVariant: ["tabular-nums"], borderRadius: 10, backgroundColor: palette.surfaceAlt, paddingVertical: 0 },
  sides: { gap: spacing.xs },
  side: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  sideName: { color: palette.muted, ...hybridType.footnote, width: 12 }
}));
