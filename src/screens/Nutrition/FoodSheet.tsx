import { useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { Check, History, Plus, Star } from "lucide-react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { GroupedList } from "@/components/GroupedList";
import { Button } from "@/components/Button";
import { DatePickerField } from "@/components/DatePickerField";
import { Body, Label } from "@/components/Text";
import { isCalendarDate } from "@/domain/calendar";
import type { CalendarDate } from "@/domain/types";
import { completionEligibility, foodTotals, formatFoodAmounts, formatNumber, parseFoodInput, recentFoods } from "@/services/nutrition/food";
import type { FoodEntry, FoodFavorite } from "@/services/nutrition/types";
import { useNutritionStore } from "@/store/useNutritionStore";
import { formatShortDate } from "@/utils/date";
import { successHaptic, tickHaptic } from "@/utils/haptics";
import { keyboardDismissProps } from "@/utils/keyboard";
import { createRequestId } from "@/utils/requestId";
import { isIron } from "@/utils/ironTheme";
import { pressableFeedback, touchHitSlop } from "@/utils/touch";
import { decimalKeyboard, Field, LinkButton, useNutritionStyles } from "./nutritionUi";
import { AmountField, useNutritionPartStyles } from "./nutritionParts";

type Template = { name: string | null; kcal: number | null; proteinG: number | null };
type SavedFood = Template & { key: string; favorite: boolean };

/** Saved foods shown before "Show more". */
const SAVED_PREVIEW = 4;

/** True when the fields hold exactly this saved food, so the row reads as picked. */
function matchesTemplate(template: Template, fields: { name: string; kcal: string; protein: string }) {
  const amount = (value: number | null) => (value == null ? "" : String(value));
  return (template.name ?? "").trim().toLowerCase() === fields.name.trim().toLowerCase()
    && amount(template.kcal) === fields.kcal.trim().replace(",", ".")
    && amount(template.proteinG) === fields.protein.trim().replace(",", ".");
}

/**
 * Add food, or edit one entry. Entries add up; the sheet shows what the day already holds so a
 * whole day is not counted twice. Saving keeps one request id, so a retry never adds a second
 * entry, and a failed save keeps every typed value.
 */
export function FoodSheet({ date, today, entries, editing, favorites, recents, onClose, onEditEntry, onSaved, onDelete }: {
  date: CalendarDate;
  today: CalendarDate;
  entries: FoodEntry[];
  editing: FoodEntry | null;
  favorites: FoodFavorite[];
  recents: FoodEntry[];
  onClose: () => void;
  onEditEntry: (entry: FoodEntry) => void;
  onSaved: (message: string) => void;
  onDelete: (entry: FoodEntry) => void;
}) {
  const { palette, styles } = useNutritionStyles();
  const { styles: ironStyles } = useNutritionPartStyles();
  const saveFood = useNutritionStore((state) => state.saveFood);
  const saveFavorite = useNutritionStore((state) => state.saveFavorite);
  const setCompletion = useNutritionStore((state) => state.setCompletion);
  const [kcal, setKcal] = useState(editing?.kcal == null ? "" : String(editing.kcal));
  const [protein, setProtein] = useState(editing?.proteinG == null ? "" : String(editing.proteinG));
  const [name, setName] = useState(editing?.name ?? "");
  const proteinRef = useRef<TextInput>(null);
  const [entryDate, setEntryDate] = useState<CalendarDate>(editing?.date ?? date);
  const [requestId] = useState(() => editing?.id ?? createRequestId());
  const [asFavorite, setAsFavorite] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showEntries, setShowEntries] = useState(false);
  const [showAllSaved, setShowAllSaved] = useState(false);

  const parsed = parseFoodInput({ name, kcal, proteinG: protein, date: entryDate });
  const others = entries.filter((entry) => entry.id !== editing?.id);
  const before = foodTotals(others);
  const after = parsed.ok ? foodTotals([...others, parsed.value]) : null;
  const fieldErrors = !parsed.ok && (kcal || protein) ? parsed.errors : {};
  const templates = useMemo(() => {
    const seen = new Set<string>();
    const list: SavedFood[] = [];
    for (const favorite of favorites) {
      seen.add(JSON.stringify([favorite.name.toLowerCase(), favorite.kcal, favorite.proteinG]));
      list.push({ key: `favorite:${favorite.id}`, name: favorite.name, kcal: favorite.kcal, proteinG: favorite.proteinG, favorite: true });
    }
    for (const recent of recentFoods(recents, 8)) {
      const key = JSON.stringify([recent.name?.toLowerCase() ?? null, recent.kcal, recent.proteinG]);
      if (seen.has(key) || !recent.name) continue;
      list.push({ key: `recent:${key}`, ...recent, favorite: false });
    }
    return list.slice(0, 10);
  }, [favorites, recents]);

  // Selection follows the fields: change an amount and the row lets go, so it never claims a
  // saved food the entry no longer matches.
  const selected = editing ? null : templates.find((template) => matchesTemplate(template, { name, kcal, protein })) ?? null;
  const selectedIndex = selected ? templates.indexOf(selected) : -1;
  const visibleTemplates = showAllSaved || selectedIndex >= SAVED_PREVIEW ? templates : templates.slice(0, SAVED_PREVIEW);
  const hiddenCount = templates.length - visibleTemplates.length;

  function applyTemplate(template: SavedFood) {
    tickHaptic();
    const clear = selected?.key === template.key;
    setName(clear ? "" : template.name ?? "");
    setKcal(clear || template.kcal == null ? "" : String(template.kcal));
    setProtein(clear || template.proteinG == null ? "" : String(template.proteinG));
    setError(null);
  }

  async function save(finish: boolean) {
    if (saving) return;
    if (!parsed.ok) { setError(parsed.errors.form ?? parsed.errors.kcal ?? parsed.errors.proteinG ?? parsed.errors.date ?? "Check the amounts."); return; }
    if (entryDate > today) { setError("That day hasn't happened yet. Choose today or an earlier day."); return; }
    setSaving(true);
    setError(null);
    try {
      await saveFood({ id: requestId, date: entryDate, ...parsed.value, expected: editing });
      if (asFavorite && parsed.value.name) {
        await saveFavorite({ id: createRequestId(), name: parsed.value.name, kcal: parsed.value.kcal, proteinG: parsed.value.proteinG }).catch(() => undefined);
      }
      let message = editing ? "Entry updated" : "Food saved";
      if (finish) {
        const dayEntries = useNutritionStore.getState().days[entryDate]?.entries ?? [];
        const calories = completionEligibility(dayEntries, "kcal").eligible;
        const proteinOk = completionEligibility(dayEntries, "proteinG").eligible;
        if (calories || proteinOk) {
          await setCompletion(entryDate, { ...(calories ? { calories: true } : {}), ...(proteinOk ? { protein: true } : {}) });
          message = calories && proteinOk ? "Saved and finished" : calories ? "Saved; calories finished" : "Saved; protein finished";
        }
      }
      successHaptic();
      onSaved(message);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save. Your entry is still here; try again.");
    } finally {
      setSaving(false);
    }
  }

  /** Phones: log a saved food as it is. It keeps the sheet's id, so trying again never adds it twice. */
  async function addNow(template: SavedFood) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await saveFood({ id: requestId, date: entryDate, name: template.name, kcal: template.kcal, proteinG: template.proteinG, expected: null });
      successHaptic();
      onSaved(`Added ${template.name ?? "food"}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't add it. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const title = editing ? "Edit food" : "Add food";
  const dayLabel = entryDate === today ? "Today" : formatShortDate(entryDate);

  if (isIron) {
    // One live line replaces the "already logged" paragraph and the "day after" block: where the day
    // stands, and where it lands once this is saved.
    const kcalText = (totals: ReturnType<typeof foodTotals>) => !totals.entryCount ? "0" : totals.kcal === null ? "—" : formatNumber(totals.kcal);
    const proteinText = (totals: ReturnType<typeof foodTotals>) => !totals.entryCount ? "0" : totals.proteinG === null ? "—" : formatNumber(totals.proteinG);
    // An edit starts from the day as it is now, with the old entry still in it.
    const from = editing ? foodTotals(entries) : before;
    const step = (now: string, next: string) => now === next ? now : `${now} → ${next}`;
    const summary = after ? `${step(kcalText(from), kcalText(after))} kcal · ${step(proteinText(from), proteinText(after))} g` : `${kcalText(from)} kcal · ${proteinText(from)} g`;
    const canFavorite = !editing && Boolean(name.trim()) && !selected?.favorite;
    return (
      <BottomSheet title={title} eyebrow={dayLabel} onClose={onClose} disabled={saving}>
        <ScrollView {...keyboardDismissProps} style={{ flexShrink: 1 }} contentContainerStyle={styles.sheetBody}>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <AmountField label="Calories" unit="kcal" value={kcal} onChangeText={(text) => { setKcal(text); setError(null); }} placeholder="—" error={fieldErrors.kcal}
              autoFocus={!editing && !templates.length} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => proteinRef.current?.focus()} />
            <AmountField inputRef={proteinRef} label="Protein" unit="g" value={protein} onChangeText={(text) => { setProtein(text); setError(null); }} placeholder="—" error={fieldErrors.proteinG} returnKeyType="done" />
          </View>
          <View style={{ gap: 6 }}>
            <Label>Name</Label>
            <View style={ironStyles.nameBox}>
              <TextInput accessibilityLabel="Name (optional)" value={name} onChangeText={setName} placeholder="Optional, e.g. Lunch" placeholderTextColor={palette.muted} maxLength={80}
                returnKeyType="done" onSubmitEditing={() => void save(false)} style={ironStyles.nameInput} />
              {canFavorite ? (
                // The favourite toggle lives in the name field: it only means something once there's a name.
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: asFavorite }} accessibilityLabel="Save as a favourite" hitSlop={touchHitSlop}
                  onPress={() => { tickHaptic(); setAsFavorite(!asFavorite); }} style={pressableFeedback(ironStyles.starButton)}>
                  <Star size={22} strokeWidth={2} color={asFavorite ? palette.accent : palette.muted} fill={asFavorite ? palette.accent : "transparent"} />
                </Pressable>
              ) : null}
            </View>
            <Body style={styles.note}>{asFavorite && canFavorite ? "Will be saved as a favourite." : "Leave a number blank if you don't know it."}</Body>
          </View>
          {editing ? (
            <View style={{ gap: 6 }}>
              <Label>Date</Label>
              <DatePickerField label="Food date" value={entryDate} onChange={(value) => { if (isCalendarDate(value)) setEntryDate(value); }} />
            </View>
          ) : null}
          {!editing && templates.length ? (
            <View style={{ gap: 8 }} accessibilityRole="radiogroup">
              <View style={styles.sectionHeader}>
                <Label accessibilityRole="header">Recent and favourites</Label>
                <Body style={styles.note}>{selected ? "Tap again to clear" : "+ adds it now"}</Body>
              </View>
              <GroupedList>{visibleTemplates.map((template) => {
                const picked = selected?.key === template.key;
                return (
                  <View key={template.key} style={[ironStyles.quickRow, picked && ironStyles.quickRowSelected]}>
                    <Pressable accessibilityRole="radio" accessibilityState={{ checked: picked }} accessibilityLabel={`${template.name ?? "Food"}, ${formatFoodAmounts(template)}${template.favorite ? ", favourite" : ""}`}
                      accessibilityHint={picked ? "Clears the fields" : "Fills in the amounts above so you can change them"} onPress={() => applyTemplate(template)} style={pressableFeedback(ironStyles.quickMain)}>
                      <View style={ironStyles.quickName}>
                        {template.favorite ? <Star size={14} color={palette.accent} fill={palette.accent} /> : null}
                        <Body numberOfLines={1} style={[styles.rowTitle, { flexShrink: 1 }]}>{template.name ?? "Food"}</Body>
                      </View>
                      <Body style={styles.rowDetail}>{formatFoodAmounts(template)}</Body>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Add ${template.name ?? "food"} now`} disabled={saving} onPress={() => void addNow(template)} style={pressableFeedback(ironStyles.quickAdd)}>
                      <Plus size={22} color={palette.accent} strokeWidth={2.4} />
                    </Pressable>
                  </View>
                );
              })}</GroupedList>
              {hiddenCount > 0 || showAllSaved ? (
                <LinkButton label={showAllSaved ? "Show fewer" : `Show ${hiddenCount} more`} tone="muted" onPress={() => setShowAllSaved(!showAllSaved)} />
              ) : null}
            </View>
          ) : null}
          {!editing && (kcal.trim() || protein.trim()) ? <Button label="Save and finish day" variant="ghost" fullWidth disabled={saving} onPress={() => void save(true)} accessibilityLabel="Save and mark this day's food log finished" /> : null}
          {editing ? <Button label="Delete entry" variant="danger" fullWidth disabled={saving} onPress={() => onDelete(editing)} /> : null}
        </ScrollView>
        {entryDate === date ? <View style={ironStyles.summary} accessible accessibilityLiveRegion="polite" accessibilityLabel={`${dayLabel}: ${summary.replace(/→/g, "to")}`}>
          <Label>{dayLabel}</Label>
          <Body style={styles.previewValue}>{summary}</Body>
        </View> : <Body style={styles.note}>{`Moves to ${formatShortDate(entryDate)}.`}</Body>}
        {error ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
        <Button label={error ? "Try again" : editing ? "Save changes" : "Save"} variant="primary" size="lg" fullWidth loading={saving} disabled={!editing && !kcal.trim() && !protein.trim()} onPress={() => void save(false)} />
      </BottomSheet>
    );
  }

  return (
    <BottomSheet title={title} eyebrow={dayLabel} onClose={onClose} disabled={saving}>
      <ScrollView {...keyboardDismissProps} style={{ flexShrink: 1 }} contentContainerStyle={styles.sheetBody}>
        {!editing && others.length ? (
          <View style={styles.preview}>
            <Body style={styles.note}>{`Already logged ${dayLabel === "Today" ? "today" : "this day"}: ${totalsText(before)}. Each entry adds to the day. To change a total, edit an entry instead.`}</Body>
            <LinkButton label={showEntries ? "Hide entries" : "Edit an entry instead"} onPress={() => setShowEntries(!showEntries)} />
            {showEntries ? others.map((entry) => (
              <Pressable key={entry.id} accessibilityRole="button" accessibilityLabel={`Edit ${entry.name ?? "entry"}, ${formatFoodAmounts(entry)}`} onPress={() => onEditEntry(entry)} style={pressableFeedback(styles.row)}>
                <View style={styles.rowCopy}><Body style={styles.rowTitle}>{entry.name ?? "Food"}</Body><Body style={styles.rowDetail}>{formatFoodAmounts(entry)}</Body></View>
              </Pressable>
            )) : null}
          </View>
        ) : null}
        {!editing && templates.length ? (
          <View style={{ gap: 8 }} accessibilityRole="radiogroup">
            <View style={styles.sectionHeader}>
              <Label accessibilityRole="header">Saved foods</Label>
              <Body style={styles.note}>{selected ? "Tap again to clear" : "Tap one to fill in"}</Body>
            </View>
            {visibleTemplates.map((template) => (
              <SavedFoodRow key={template.key} template={template} selected={selected?.key === template.key} onPress={() => applyTemplate(template)} />
            ))}
            {hiddenCount > 0 || showAllSaved ? (
              <LinkButton label={showAllSaved ? "Show fewer" : `Show ${hiddenCount} more`} tone="muted" onPress={() => setShowAllSaved(!showAllSaved)} />
            ) : null}
            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Label style={styles.dividerText}>{selected ? "Adjust if needed" : "Or enter new"}</Label>
              <View style={styles.dividerLine} />
            </View>
          </View>
        ) : null}
        <View style={styles.actions}>
          <Field inline label="Calories" suffix="kcal" value={kcal} onChangeText={(text) => { setKcal(text); setError(null); }} keyboardType={decimalKeyboard} inputMode="decimal" placeholder="—" error={fieldErrors.kcal} autoFocus={!editing && !templates.length} returnKeyType="next" />
          <Field inline label="Protein" suffix="g" value={protein} onChangeText={(text) => { setProtein(text); setError(null); }} keyboardType={decimalKeyboard} inputMode="decimal" placeholder="—" error={fieldErrors.proteinG} returnKeyType="next" />
        </View>
        <Field label="Name (optional)" value={name} onChangeText={setName} placeholder="e.g. Lunch" maxLength={80} returnKeyType="done" onSubmitEditing={() => void save(false)} />
        <Body style={styles.note}>Leave a field blank if you don't know it. Blank isn't zero.</Body>
        {editing ? (
          <View style={{ gap: 6 }}>
            <Label>Date</Label>
            <DatePickerField label="Food date" value={entryDate} onChange={(value) => { if (isCalendarDate(value)) setEntryDate(value); }} />
          </View>
        ) : null}
        <View style={styles.preview} accessible accessibilityLiveRegion="polite">
          <Label>{editing ? "Day after this change" : "Day after saving"}</Label>
          <Body style={styles.previewValue}>{after ? totalsText(after) : totalsText(before)}</Body>
        </View>
        {!editing && name.trim() && !selected?.favorite ? (
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: asFavorite }} onPress={() => setAsFavorite(!asFavorite)} style={pressableFeedback(styles.toggleRow)}>
            {/* The star is the toggle: outlined when off, filled in the accent when on. */}
            <Star size={22} strokeWidth={2} color={asFavorite ? palette.accent : palette.muted} fill={asFavorite ? palette.accent : "transparent"} />
            <Body style={styles.rowTitle}>Save as a favourite</Body>
          </Pressable>
        ) : null}
        {error ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
        <Button label={error ? "Try again" : editing ? "Save changes" : "Save"} variant="primary" size="lg" fullWidth loading={saving} onPress={() => void save(false)} />
        {!editing ? <Button label="Save and finish day" fullWidth disabled={saving} onPress={() => void save(true)} accessibilityLabel="Save and mark this day's food log finished" /> : null}
        {editing ? <Button label="Delete entry" variant="danger" fullWidth disabled={saving} onPress={() => onDelete(editing)} /> : null}
      </ScrollView>
    </BottomSheet>
  );
}

function SavedFoodRow({ template, selected, onPress }: { template: SavedFood; selected: boolean; onPress: () => void }) {
  const { palette, styles } = useNutritionStyles();
  const Icon = template.favorite ? Star : History;
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }}
      accessibilityLabel={`${template.name ?? "Food"}, ${formatFoodAmounts(template)}${template.favorite ? ", favourite" : ", recent"}`}
      accessibilityHint={selected ? "Clears the fields" : "Fills in the amounts below"}
      onPress={onPress} style={pressableFeedback([styles.savedRow, selected && styles.savedRowSelected])}>
      <Icon size={18} color={template.favorite ? palette.accent : palette.muted} fill={template.favorite ? palette.accent : "transparent"} />
      <View style={styles.rowCopy}>
        <Body numberOfLines={1} style={styles.rowTitle}>{template.name ?? "Food"}</Body>
        <Body style={styles.rowDetail}>{formatFoodAmounts(template)}</Body>
      </View>
      <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <Check size={14} strokeWidth={3} color={palette.onAction} /> : null}</View>
    </Pressable>
  );
}

function totalsText(totals: ReturnType<typeof foodTotals>) {
  if (!totals.entryCount) return "No entries";
  const kcal = totals.kcal === null ? "— kcal" : `${formatNumber(totals.kcal)} kcal`;
  const protein = totals.proteinG === null ? "— g protein" : `${formatNumber(totals.proteinG)} g protein`;
  return `${kcal} · ${protein}`;
}
