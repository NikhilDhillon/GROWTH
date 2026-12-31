import { useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Check, ChevronDown, ChevronUp, Plus, Search } from "lucide-react-native";
import { NewExerciseForm } from "@/components/NewExerciseForm";
import { FilterChips, SearchField } from "@/components/SearchField";
import { Body, SectionTitle } from "@/components/Text";
import { existingExerciseNamed } from "@/services/workouts/customExercises";
import type { CustomExerciseInput, Exercise, MuscleGroup } from "@/types";
import { createThemedStyles } from "@/utils/themedStyles";
import { iron, hybridMetrics, hybridType, isIron } from "@/utils/ironTheme";
import { useFitnessStore } from "@/store/useFitnessStore";
import { formatWeight } from "@/utils/units";
import { formatCompactDate, todayIso } from "@/utils/date";
import { spacing } from "@/utils/theme";
import { fastTouchStyle, pressableFeedback } from "@/utils/touch";

/** Exercises whose name or primary muscle contains the query, alphabetically. */
export function matchingExercises(exercises: readonly Exercise[], query: string) {
  const text = query.trim().toLowerCase();
  return exercises.filter((exercise) => `${exercise.name} ${exercise.primary_muscle}`.toLowerCase().includes(text))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function SearchableExercisePicker({ exercises, selectedId, onSelect, label = "Exercise", caption, suggested, suggestedLabel = "Suggested", disabled = false, onCreate, defaultMuscle, picked }: {
  exercises: Exercise[]; selectedId?: number | null; onSelect: (id: number) => void; label?: string;
  /** Visible heading in place of the label, e.g. "Exercise 2" in a guided workout. */
  caption?: string;
  /** Shown first, in order, before the full alphabetical list is expanded. */
  suggested?: Exercise[]; suggestedLabel?: string;
  disabled?: boolean;
  /** Offers to add an exercise the list lacks when a search names one. */
  onCreate?: (input: CustomExerciseInput) => Promise<Exercise>;
  defaultMuscle?: MuscleGroup | null;
  /** Phones: pick several. onSelect toggles; the list and the search stay as they are. Each row shows its place in the order. */
  picked?: readonly number[];
}) {
  const { palette, styles } = useStyles();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [choosing, setChoosing] = useState(false);
  // Phones (Iron): filter by muscle with underline tabs, and show your best e1RM on each row.
  const [muscle, setMuscle] = useState("All");
  const points = useFitnessStore((state) => isIron ? state.exercisePoints : null);
  const sets = useFitnessStore((state) => isIron ? state.sets : null);
  const sessions = useFitnessStore((state) => isIron ? state.sessions : null);
  const unitSystem = useFitnessStore((state) => state.unitSystem) ?? "lb";
  const best = new Map<number, number>();
  for (const point of points ?? []) if (point.estimated1RM > (best.get(point.exerciseId) ?? 0)) best.set(point.exerciseId, point.estimated1RM);
  // Hybrid rows say when each lift was last logged, and a muscle filter lists the most recent first.
  const lastLogged = useMemo(() => {
    const dates = new Map((sessions ?? []).map((session) => [session.id, session.workout_date]));
    const last = new Map<number, string>();
    for (const set of sets ?? []) {
      const date = dates.get(set.session_id);
      if (date && date > (last.get(set.exercise_id) ?? "")) last.set(set.exercise_id, date);
    }
    return last;
  }, [sets, sessions]);
  // Without suggestions of its own, a phone list starts with what you did last.
  const recent = isIron && !suggested ? exercises.filter((exercise) => lastLogged.has(exercise.id)).sort((a, b) => lastLogged.get(b.id)!.localeCompare(lastLogged.get(a.id)!)) : [];
  const first = suggested ?? recent;
  const muscles = isIron ? ["All", ...[...new Set(exercises.map((exercise) => exercise.primary_muscle))].sort()] : [];
  const selected = exercises.find((exercise) => exercise.id === selectedId);
  const matches = matchingExercises(exercises, query).filter((exercise) => muscle === "All" || exercise.primary_muscle === muscle)
    .sort((a, b) => isIron && muscle !== "All" ? (lastLogged.get(b.id) ?? "").localeCompare(lastLogged.get(a.id) ?? "") : 0);
  const showingSuggestions = !expanded && !query.trim() && muscle === "All" && first.length > 0;
  const visible = expanded || query.trim() ? matches : showingSuggestions ? first.slice(0, 6) : matches.slice(0, 6);
  const canCreate = Boolean(onCreate) && Boolean(query.trim()) && !existingExerciseNamed(exercises, query);
  function choose(exerciseId: number) {
    onSelect(exerciseId);
    if (picked) {
      setCreating(false);
      return;
    }
    setChoosing(false);
    setQuery("");
    setCreating(false);
  }
  return <View style={styles.container}>
    {selected ? <Pressable accessibilityRole="button" accessibilityLabel={`Change ${label.toLowerCase()}`} accessibilityState={{ expanded: choosing }}
      disabled={disabled} onPress={() => setChoosing((value) => !value)} style={pressableFeedback(styles.selection)}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}><Body style={styles.caption}>{caption ?? label}</Body><SectionTitle numberOfLines={1}>{selected.name}</SectionTitle></View>
      <View style={styles.changePill}><Body style={styles.change}>{choosing ? "Done" : "Change"}</Body></View>
    </Pressable> : caption === "" ? null : <SectionTitle>{caption ?? label}</SectionTitle>}
    {(!selected || choosing) && creating && onCreate ? <NewExerciseForm initialName={query} defaultMuscle={defaultMuscle} exercises={exercises} disabled={disabled}
      onCreate={onCreate} onCreated={(exercise) => choose(exercise.id)} onUseExisting={(exercise) => choose(exercise.id)} onCancel={() => setCreating(false)} /> : null}
    {(!selected || choosing) && !creating ? <>
    {isIron ? <SearchField value={query} onChange={setQuery} label="Search by name or muscle" disabled={disabled} /> : <View style={styles.searchField}>
      <Search size={17} color={palette.muted} />
      <TextInput editable={!disabled} accessibilityLabel={`Search ${label.toLowerCase()}s`} value={query} onChangeText={setQuery}
        placeholder="Search by name or muscle" placeholderTextColor={palette.muted} returnKeyType="search" autoCapitalize="none" autoCorrect={false} style={styles.input} />
    </View>}
    {isIron && muscles.length > 2 ? <FilterChips options={muscles} value={muscle} label="Filter by muscle" onChange={(key) => { setMuscle(key); setExpanded(key !== "All"); }} /> : null}
    {showingSuggestions && muscle === "All" ? <Body style={styles.sectionLabel}>{suggested ? suggestedLabel : "Recent"}</Body>
      : isIron && muscle !== "All" ? <Body style={styles.sectionLabel}>{`${muscle} · recent first`}</Body> : null}
    <View style={styles.list}>
      {visible.map((exercise, index) => {
        const order = picked ? picked.indexOf(exercise.id) : -1;
        const active = selectedId === exercise.id || order >= 0;
        const bestText = best.has(exercise.id) ? formatWeight(best.get(exercise.id)!, unitSystem) : null;
        const lastText = lastLogged.has(exercise.id) ? lastLogged.get(exercise.id) === todayIso() ? "today" : formatCompactDate(lastLogged.get(exercise.id)!) : null;
        return <Pressable key={exercise.id} accessibilityRole={picked ? "checkbox" : "button"}
          accessibilityLabel={isIron ? [exercise.name, exercise.primary_muscle, lastText ? `last ${lastText}` : "not logged yet", bestText ? `estimated max ${bestText}` : null].filter(Boolean).join(", ") : `Select ${exercise.name}`}
          accessibilityState={picked ? { checked: active } : { selected: active }}
          disabled={disabled} onPress={() => choose(exercise.id)} style={pressableFeedback([styles.option, index > 0 && styles.optionDivided])}>
          {isIron && index > 0 ? <View style={styles.insetRule} /> : null}
          {isIron ? <View style={styles.optionText}>
            <Body numberOfLines={2} style={[styles.optionTitle, active && styles.optionNameActive]}>{exercise.name}</Body>
            <Body numberOfLines={1} style={styles.muscle}>{`${exercise.primary_muscle} · ${lastText ? `last ${lastText}` : "not logged yet"}`}</Body>
          </View> : <Body numberOfLines={1} style={[styles.optionName, active && styles.optionNameActive]}>{exercise.name}</Body>}
          {isIron && bestText ? <View style={styles.bestBlock}>
            <Body numberOfLines={1} style={styles.best}>{bestText}</Body>
            <Body numberOfLines={1} style={styles.bestLabel}>est. max</Body>
          </View> : null}
          {isIron ? null : <Body style={styles.muscle}>{exercise.primary_muscle}</Body>}
          {picked ? <View style={[styles.pick, active && styles.pickOn]}>{active ? <Body maxFontSizeMultiplier={1.2} style={styles.pickText}>{order + 1}</Body> : <Plus size={16} color={palette.accent} strokeWidth={2.4} />}</View>
            : isIron && !active ? null : <View style={styles.checkSlot}>{active ? <Check size={isIron ? 18 : 16} color={isIron ? palette.accent : palette.ink} /> : null}</View>}
        </Pressable>;
      })}
      {!matches.length ? <Body style={styles.empty}>{isIron ? `Nothing called “${query.trim()}”${muscle === "All" ? "" : ` in ${muscle}`}.${onCreate ? " Add it as your own exercise below." : ""}` : "No matching exercises."}</Body> : null}
      {canCreate ? <Pressable accessibilityRole="button" accessibilityLabel={`Add ${query.trim()} as a new exercise`} disabled={disabled} onPress={() => setCreating(true)}
        style={pressableFeedback([styles.option, styles.optionDivided])}>
        <Plus size={isIron ? 18 : 16} color={isIron ? palette.accent : palette.ink} />
        <Body numberOfLines={isIron ? 2 : 1} style={[styles.optionName, isIron && { color: palette.accent }]}>Add “{query.trim()}” as a new exercise</Body>
      </Pressable> : null}
    </View>
    {!query.trim() && matches.length > 6 ? <Pressable accessibilityRole="button" onPress={() => setExpanded(!expanded)} style={pressableFeedback(styles.more)}>
      {expanded ? <ChevronUp size={16} color={palette.ink} /> : <ChevronDown size={16} color={palette.ink} />}
      <Body style={styles.moreText}>{expanded ? "Show fewer exercises" : `Show all ${matches.length} exercises`}</Body>
    </Pressable> : null}
    </> : null}
  </View>;
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  selection: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.md, ...fastTouchStyle },
  caption: { fontSize: 12 },
  changePill: { minHeight: 32, paddingHorizontal: spacing.md, borderRadius: 999, backgroundColor: palette.surfaceAlt, justifyContent: "center", ...iron({ borderRadius: hybridMetrics.radius }) },
  change: { color: palette.ink, fontWeight: "700", fontSize: 13 },
  container: { gap: spacing.sm },
  searchField: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: palette.border, borderRadius: isIron ? hybridMetrics.radius : 12, backgroundColor: palette.surface, ...iron({ borderRadius: 10, minHeight: 40, borderWidth: 0, backgroundColor: palette.surfaceAlt }) },
  input: { flex: 1, minWidth: 0, minHeight: 44, fontSize: 16, color: palette.ink },
  list: { borderRadius: isIron ? hybridMetrics.radius : 12, backgroundColor: palette.surfaceAlt, overflow: "hidden", ...iron({ borderRadius: hybridMetrics.radius, backgroundColor: palette.surface }) },
  option: { minHeight: 46, paddingHorizontal: spacing.md, flexDirection: "row", alignItems: "center", gap: spacing.sm, ...fastTouchStyle, ...iron({ minHeight: 56, paddingHorizontal: spacing.lg, gap: spacing.md }) },
  optionText: { flex: 1, minWidth: 0, gap: 1 },
  insetRule: { position: "absolute", top: 0, left: spacing.lg, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: palette.border },
  bestBlock: { alignItems: "flex-end" },
  best: { color: palette.ink, ...hybridType.callout, fontWeight: "600", fontVariant: ["tabular-nums"] },
  bestLabel: { color: palette.muted, fontSize: 11, lineHeight: 14 },
  pick: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: palette.accentSoft },
  pickOn: { backgroundColor: palette.accent },
  pickText: { color: palette.onAction, fontSize: 15, lineHeight: 20, fontWeight: "700" },
  optionDivided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border, ...iron({ borderTopWidth: 0 }) },
  optionName: { flex: 1, minWidth: 0, color: palette.ink, fontWeight: "600", ...iron({ ...hybridType.body }) },
  optionTitle: { color: palette.ink, ...hybridType.body },
  optionNameActive: { fontWeight: "800" },
  muscle: { color: palette.muted, fontSize: 13, ...iron({ ...hybridType.footnote }) },
  checkSlot: { width: 18, alignItems: "flex-end" },
  empty: { padding: spacing.md },
  more: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs, borderRadius: 999, alignSelf: "center", paddingHorizontal: spacing.md, ...fastTouchStyle },
  moreText: { color: palette.ink, fontWeight: "700", fontSize: 13, ...iron({ ...hybridType.callout, color: palette.accent, fontWeight: "600" as const }) },
  sectionLabel: { color: palette.muted, fontSize: 12, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", marginBottom: -2, ...iron({ ...hybridType.footnote, fontWeight: "600" as const, letterSpacing: 0, textTransform: "none" as const, marginLeft: spacing.xs, marginTop: spacing.xs }) }
}));
