import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Check } from "lucide-react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { GroupedList, ListRow } from "@/components/GroupedList";
import { Body, Label } from "@/components/Text";
import type { CalendarDate, CalendarWeekday } from "@/domain/types";
import { completionEligibility, effectiveCompletion, foodTotals, formatNumber } from "@/services/nutrition/food";
import { allWeekdays, formatDose, slotSuggestions, supplementSuggestions, supplementUnits, validateRoutineDraft, weekdaySummary, currentRoutineVersion, type RoutineDraft } from "@/services/nutrition/supplements";
import type { DayCompletion, Drink, FoodEntry, SupplementRoutine, WaterUnit } from "@/services/nutrition/types";
import { formatWater, parseWaterAmount, waterUnitLabels, fromMillilitres } from "@/services/nutrition/water";
import { useNutritionStore } from "@/store/useNutritionStore";
import { confirmDeletion } from "@/utils/deletion";
import { successHaptic, tickHaptic } from "@/utils/haptics";
import { ironOr, isIron } from "@/utils/ironTheme";
import { keyboardDismissProps } from "@/utils/keyboard";
import { createRequestId } from "@/utils/requestId";
import { pressableFeedback } from "@/utils/touch";
import { Chip, decimalKeyboard, Field, LinkButton, useNutritionStyles } from "./nutritionUi";

/**
 * Confirms that a day's calories, protein or both are fully logged. Only metrics with a known
 * value on every entry can be confirmed; the sheet names the entries that still miss one.
 */
export function FinishSheet({ date, dayLabel, entries, completion, onClose, onEditEntry, onSaved }: {
  date: CalendarDate;
  dayLabel: string;
  entries: FoodEntry[];
  completion: DayCompletion | null;
  onClose: () => void;
  onEditEntry: (entry: FoodEntry) => void;
  onSaved: (message: string) => void;
}) {
  const { palette, styles } = useNutritionStyles();
  const setCompletion = useNutritionStore((state) => state.setCompletion);
  const current = effectiveCompletion(entries, completion);
  const calories = completionEligibility(entries, "kcal");
  const protein = completionEligibility(entries, "proteinG");
  const [choice, setChoice] = useState({ calories: current.caloriesComplete || calories.eligible, protein: current.proteinComplete || protein.eligible });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const totals = foodTotals(entries);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await setCompletion(date, { calories: choice.calories && calories.eligible, protein: choice.protein && protein.eligible });
      successHaptic();
      onSaved(choice.calories || choice.protein ? ironOr("Day finished", "Food log finished") : ironOr("Day reopened", "Food log reopened"));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const option = (key: "calories" | "protein", label: string, eligibility: typeof calories, total: string) => (
    <View key={key} style={{ gap: 4 }}>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: choice[key], disabled: !eligibility.eligible }} disabled={!eligibility.eligible}
        onPress={() => { tickHaptic(); setChoice({ ...choice, [key]: !choice[key] }); }} style={pressableFeedback(styles.toggleRow)}>
        <View style={[styles.checkbox, choice[key] && eligibility.eligible && styles.checkboxOn]}>{choice[key] && eligibility.eligible ? <Check size={16} color={palette.onAction} /> : null}</View>
        <View style={styles.rowCopy}>
          <Body style={styles.rowTitle}>{`${label} complete`}</Body>
          <Body style={styles.rowDetail}>{eligibility.eligible ? total : entries.length ? `${eligibility.missing.length} ${eligibility.missing.length === 1 ? "entry has" : "entries have"} no ${label.toLowerCase()}` : "No entries yet"}</Body>
        </View>
      </Pressable>
      {eligibility.missing.map((entry) => (
        <LinkButton key={entry.id} label={`Add ${label.toLowerCase()} to ${entry.name ?? "an unnamed entry"}`} onPress={() => onEditEntry(entry)} />
      ))}
    </View>
  );

  return (
    <BottomSheet title={ironOr("Finish this day", "Finish food log")} eyebrow={dayLabel} onClose={onClose} disabled={saving}>
      <ScrollView {...keyboardDismissProps} style={{ flexShrink: 1 }} contentContainerStyle={styles.sheetBody}>
        <Body style={styles.note}>{isIron ? "Tick what's fully logged. The weekly review only counts finished days. Changing the food later reopens the day." : "Confirm what's fully logged for this day. Only finished totals count toward the weekly review. Editing food later reopens the affected total."}</Body>
        {option("calories", "Calories", calories, totals.kcal === null ? "" : `${formatNumber(totals.kcal)} kcal`)}
        {option("protein", "Protein", protein, totals.proteinG === null ? "" : `${formatNumber(totals.proteinG)} g`)}
        {error ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
        <Button label="Save" variant="primary" size="lg" fullWidth loading={saving} disabled={!entries.length} onPress={() => void save()} />
      </ScrollView>
    </BottomSheet>
  );
}

/** A custom pour, or editing one drink. The id is fixed when the sheet opens, so a retry adds one drink. */
export function WaterSheet({ date, dayLabel, unit, drink, onClose, onSaved }: {
  date: CalendarDate;
  dayLabel: string;
  unit: WaterUnit;
  drink: Drink | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { styles } = useNutritionStyles();
  const addDrink = useNutritionStore((state) => state.addDrink);
  const updateDrink = useNutritionStore((state) => state.updateDrink);
  const deleteDrink = useNutritionStore((state) => state.deleteDrink);
  const [amount, setAmount] = useState(drink ? trimNumber(fromMillilitres(drink.volumeMl, unit)) : "");
  const [requestId] = useState(() => createRequestId());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const parsed = parseWaterAmount(amount, unit);
    if (!parsed.ok) { setError(parsed.error); return; }
    setSaving(true);
    setError(null);
    try {
      if (drink) await updateDrink(drink, parsed.ml);
      else await addDrink({ id: requestId, date, loggedAt: new Date().toISOString(), volumeMl: parsed.ml });
      successHaptic();
      onSaved(drink ? "Drink updated" : `Added ${formatWater(parsed.ml, unit)}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!drink) return;
    setSaving(true);
    try {
      await deleteDrink(drink);
      onSaved("Drink removed");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't remove it. Try again.");
      setSaving(false);
    }
  }

  return (
    <BottomSheet title={drink ? "Edit drink" : "Add water"} eyebrow={dayLabel} onClose={onClose} disabled={saving}>
      <View style={styles.sheetBody}>
        <Field label="Amount" suffix={waterUnitLabels[unit]} value={amount} onChangeText={(text) => { setAmount(text); setError(null); }} keyboardType={decimalKeyboard} inputMode="decimal" autoFocus error={error} returnKeyType="done" onSubmitEditing={() => void save()} />
        <Button label={error ? "Try again" : "Save"} variant="primary" size="lg" fullWidth loading={saving} onPress={() => void save()} />
        {drink ? <Button label="Remove drink" variant="danger" fullWidth disabled={saving} onPress={() => void remove()} /> : null}
      </View>
    </BottomSheet>
  );
}

function trimNumber(value: number) {
  return String(Math.round(value * 100) / 100);
}

/**
 * Supplement routines: the user's own, started from name-only suggestions. Nothing is enabled
 * or dosed by default and units are kept exactly as entered. Editing creates a new version from
 * today, so past days keep the schedule they had; archiving keeps history.
 */
export function RoutinesSheet({ routines, today, onClose, onSaved }: {
  routines: SupplementRoutine[];
  today: CalendarDate;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { styles } = useNutritionStyles();
  const [editing, setEditing] = useState<SupplementRoutine | "new" | null>(routines.some((routine) => !currentRoutineVersion(routine)?.archived) ? null : "new");
  const active = routines.filter((routine) => !currentRoutineVersion(routine)?.archived);
  const archived = routines.filter((routine) => currentRoutineVersion(routine)?.archived);
  const saveRoutineVersion = useNutritionStore((state) => state.saveRoutineVersion);
  const [error, setError] = useState<string | null>(null);

  if (editing) {
    return <RoutineEditor routine={editing === "new" ? null : editing} today={today} onCancel={() => (active.length ? setEditing(null) : onClose())} onClose={onClose}
      onSaved={(message) => { setEditing(null); onSaved(message); }} />;
  }

  async function restore(routine: SupplementRoutine) {
    const version = currentRoutineVersion(routine);
    if (!version) return;
    try {
      await saveRoutineVersion({ ...version, effectiveDate: today, archived: false, createdAt: new Date().toISOString() });
      onSaved(`${version.name} restored`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't restore it.");
    }
  }

  return (
    <BottomSheet title="Supplements" onClose={onClose}>
      <ScrollView {...keyboardDismissProps} style={{ flexShrink: 1 }} contentContainerStyle={styles.sheetBody}>
        {isIron ? <GroupedList>
          {active.map((routine) => {
            const version = currentRoutineVersion(routine)!;
            return <ListRow key={routine.id} title={version.name} subtitle={[formatDose(version.amount, version.unit), weekdaySummary(version.weekdays), version.slots.join(", ")].filter(Boolean).join(" · ")} accessibilityLabel={`Edit ${version.name}`} onPress={() => setEditing(routine)} />;
          })}
          <ListRow title="Add a supplement" tone="accent" onPress={() => setEditing("new")} />
        </GroupedList> : active.map((routine) => {
          const version = currentRoutineVersion(routine)!;
          return (
            <Pressable key={routine.id} accessibilityRole="button" accessibilityLabel={`Edit ${version.name}`} onPress={() => setEditing(routine)} style={pressableFeedback(styles.row)}>
              <View style={styles.rowCopy}>
                <Body style={styles.rowTitle}>{version.name}</Body>
                <Body style={styles.rowDetail}>{[formatDose(version.amount, version.unit), weekdaySummary(version.weekdays), version.slots.join(", ")].filter(Boolean).join(" · ")}</Body>
              </View>
            </Pressable>
          );
        })}
        {isIron ? null : <Button label="Add a supplement" fullWidth onPress={() => setEditing("new")} />}
        {archived.length ? <Label>Archived</Label> : null}
        {archived.map((routine) => {
          const version = currentRoutineVersion(routine)!;
          return (
            <View key={routine.id} style={styles.row}>
              <View style={styles.rowCopy}><Body style={styles.rowTitle}>{version.name}</Body><Body style={styles.rowDetail}>Archived · history kept</Body></View>
              <LinkButton label="Restore" accessibilityLabel={`Restore ${version.name}`} onPress={() => void restore(routine)} />
            </View>
          );
        })}
        {error ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
        <Body style={styles.note}>GROWTH records what you take. It doesn't recommend supplements or doses.</Body>
      </ScrollView>
    </BottomSheet>
  );
}

function RoutineEditor({ routine, today, onCancel, onClose, onSaved }: {
  routine: SupplementRoutine | null;
  today: CalendarDate;
  onCancel: () => void;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { styles } = useNutritionStyles();
  const saveRoutineVersion = useNutritionStore((state) => state.saveRoutineVersion);
  const version = routine ? currentRoutineVersion(routine) : null;
  const [draft, setDraft] = useState<RoutineDraft>({ name: version?.name ?? "", amount: version?.amount ?? "", unit: version?.unit ?? "", weekdays: version?.weekdays ?? [...allWeekdays], slots: version?.slots ?? [], note: version?.note ?? "" });
  const [slotText, setSlotText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [routineId] = useState(() => routine?.id ?? createRequestId());

  async function save(archived = false) {
    const parsed = validateRoutineDraft(draft);
    if (!parsed.ok) { setError(parsed.error); return; }
    if (archived && !await confirmDeletion({ title: `Archive ${parsed.value.name}?`, message: "It stops appearing from today. Past days keep their records.", confirmLabel: "Archive" }).catch(() => false)) return;
    setSaving(true);
    setError(null);
    try {
      await saveRoutineVersion({ ...parsed.value, routineId, effectiveDate: today, archived, createdAt: new Date().toISOString() });
      successHaptic();
      onSaved(archived ? `${parsed.value.name} archived` : routine ? `${parsed.value.name} updated` : `${parsed.value.name} added`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const toggleDay = (day: CalendarWeekday) => setDraft({ ...draft, weekdays: draft.weekdays.includes(day) ? draft.weekdays.filter((item) => item !== day) : [...draft.weekdays, day] });
  const toggleSlot = (slot: string) => setDraft({ ...draft, slots: draft.slots.includes(slot) ? draft.slots.filter((item) => item !== slot) : [...draft.slots, slot] });
  return (
    <BottomSheet title={routine ? "Edit supplement" : "New supplement"} onClose={onClose} disabled={saving}>
      <ScrollView {...keyboardDismissProps} style={{ flexShrink: 1 }} contentContainerStyle={styles.sheetBody}>
        <Field label="Name" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} placeholder="e.g. Vitamin D" maxLength={60} autoFocus={!routine} />
        {!routine ? (
          <View style={styles.chips}>
            {supplementSuggestions.map((name) => <Chip key={name} label={name} selected={draft.name === name} onPress={() => setDraft({ ...draft, name })} />)}
          </View>
        ) : null}
        <View style={styles.actions}>
          <Field inline label="Amount (optional)" value={draft.amount} onChangeText={(amount) => setDraft({ ...draft, amount })} keyboardType={decimalKeyboard} inputMode="decimal" placeholder="—" />
          <Field inline label="Unit" value={draft.unit} onChangeText={(unit) => setDraft({ ...draft, unit })} placeholder="mg" maxLength={20} autoCapitalize="none" />
        </View>
        <View style={styles.chips}>
          {supplementUnits.map((unit) => <Chip key={unit} label={unit} selected={draft.unit === unit} onPress={() => setDraft({ ...draft, unit: draft.unit === unit ? "" : unit })} />)}
        </View>
        <Label>Days</Label>
        <View style={styles.chips}>
          {allWeekdays.map((day) => <Chip key={day} label={day[0].toUpperCase() + day.slice(1, 3)} selected={draft.weekdays.includes(day)} onPress={() => toggleDay(day)} />)}
        </View>
        <Label>Times (optional)</Label>
        <View style={styles.chips}>
          {[...new Set([...slotSuggestions, ...draft.slots])].map((slot) => <Chip key={slot} label={slot} selected={draft.slots.includes(slot)} onPress={() => toggleSlot(slot)} />)}
        </View>
        <View style={styles.actions}>
          <Field inline label="Other time" value={slotText} onChangeText={setSlotText} placeholder="e.g. With lunch" maxLength={30} onSubmitEditing={() => { if (slotText.trim()) { toggleSlot(slotText.trim()); setSlotText(""); } }} />
        </View>
        <Field label="Note (optional)" value={draft.note} onChangeText={(note) => setDraft({ ...draft, note })} placeholder="e.g. With food" maxLength={200} />
        <Body style={styles.note}>{draft.slots.length ? `${draft.slots.length} ${draft.slots.length === 1 ? "time" : "times"} a day` : "Once a day"}{` · ${weekdaySummary(draft.weekdays) || "no days"}`}. Changes apply from today; earlier days keep their schedule.</Body>
        {error && !isIron ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
        {isIron ? null : <Button label="Save" variant="primary" size="lg" fullWidth loading={saving} onPress={() => void save()} />}
        {routine ? <Button label="Archive" variant="danger" fullWidth disabled={saving} onPress={() => void save(true)} /> : null}
        <LinkButton label="Back" onPress={onCancel} tone="muted" />
      </ScrollView>
      {isIron && error ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
      {isIron ? <Button label="Save" variant="primary" size="lg" fullWidth loading={saving} onPress={() => void save()} style={styles.sheetSave} /> : null}
    </BottomSheet>
  );
}

/** Something taken once, outside any routine. It never counts toward adherence. */
export function OneOffSheet({ date, dayLabel, onClose, onSaved }: { date: CalendarDate; dayLabel: string; onClose: () => void; onSaved: (message: string) => void }) {
  const { styles } = useNutritionStyles();
  const recordSupplement = useNutritionStore((state) => state.recordSupplement);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState("");
  const [requestId] = useState(() => createRequestId());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const parsed = validateRoutineDraft({ name, amount, unit, weekdays: [...allWeekdays], slots: [], note: "" });
    if (!parsed.ok) { setError(parsed.error); return; }
    setSaving(true);
    try {
      await recordSupplement({ id: requestId, date, routineId: null, slot: null, status: "taken", recordedAt: new Date().toISOString(), name: parsed.value.name, amount: parsed.value.amount, unit: parsed.value.unit });
      successHaptic();
      onSaved(`${parsed.value.name} recorded`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet title={ironOr("Something you took once", "One-off")} eyebrow={dayLabel} onClose={onClose} disabled={saving}>
      <ScrollView {...keyboardDismissProps} style={{ flexShrink: 1 }} contentContainerStyle={styles.sheetBody}>
        <Field label="Name" value={name} onChangeText={setName} autoFocus maxLength={60} />
        <View style={styles.actions}>
          <Field inline label="Amount (optional)" value={amount} onChangeText={setAmount} keyboardType={decimalKeyboard} inputMode="decimal" placeholder="—" />
          <Field inline label="Unit" value={unit} onChangeText={setUnit} placeholder="mg" maxLength={20} autoCapitalize="none" />
        </View>
        <Body style={styles.note}>{isIron ? "It shows on this day only and isn't added to your checklist." : "One-offs are listed for the day and don't count toward a routine."}</Body>
        {error && !isIron ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
        {isIron ? null : <Button label="Save" variant="primary" size="lg" fullWidth loading={saving} onPress={() => void save()} />}
      </ScrollView>
      {isIron && error ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
      {isIron ? <Button label="Save" variant="primary" size="lg" fullWidth loading={saving} onPress={() => void save()} style={styles.sheetSave} /> : null}
    </BottomSheet>
  );
}
