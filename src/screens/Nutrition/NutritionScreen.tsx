import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react-native";

import { SheetModal } from "@/components/SheetModal";
import { Button } from "@/components/Button";
import { DatePickerField } from "@/components/DatePickerField";
import { GroupedList, ListRow, Section, SectionHeader as GroupHeader } from "@/components/GroupedList";
import { Panel } from "@/components/Panel";
import { Screen } from "@/components/Screen";
import { Body, Label, Title } from "@/components/Text";
import { addCalendarDays, isCalendarDate } from "@/domain/calendar";
import type { CalendarDate } from "@/domain/types";
import { barFraction, effectiveCompletion, foodTotals, formatFoodAmounts, formatNumber, remainingLabel } from "@/services/nutrition/food";
import { goalOn } from "@/services/nutrition/goals";
import { adherence, dueSlots, formatDose } from "@/services/nutrition/supplements";
import { defaultNutritionPreferences, type Drink, type FoodEntry, type SupplementEvent } from "@/services/nutrition/types";
import { formatWater, lastDrink, waterPresets, waterTotal, waterUnitLabels } from "@/services/nutrition/water";
import { useNutritionStore } from "@/store/useNutritionStore";
import { formatShortDate } from "@/utils/date";
import { confirmHaptic, tickHaptic } from "@/utils/haptics";
import { isIron } from "@/utils/ironTheme";
import { createRequestId } from "@/utils/requestId";
import { pressableFeedback, touchHitSlop } from "@/utils/touch";
import { useToday } from "@/utils/useToday";
import { FinishSheet, OneOffSheet, RoutinesSheet, WaterSheet } from "./DaySheets";
import { FoodSheet } from "./FoodSheet";
import { GoalSheet } from "./GoalSheet";
import { AddButton, Chip, LinkButton, MetricLine, SectionHeader, useNutritionStyles } from "./nutritionUi";
import { CheckCircle, DayStrip, Meter, MiniStat, useNutritionPartStyles } from "./nutritionParts";

export type NutritionRouteParams = { date?: string; add?: "food" } | undefined;

type Sheet =
  | { kind: "food"; entry: FoodEntry | null }
  | { kind: "finish" }
  | { kind: "water"; drink: Drink | null }
  | { kind: "routines" }
  | { kind: "oneoff" }
  | { kind: "goals" };

type Notice = { message: string; undo?: () => Promise<void> };

/**
 * One day of food, water and supplements. Each tracker works on its own and none needs setup.
 * Goals are optional; without one the screen shows plain amounts.
 */
export function NutritionScreen() {
  const { palette, styles } = useNutritionStyles();
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void; setParams: (params: object) => void }>();
  const route = useRoute<{ key: string; name: string; params?: NutritionRouteParams }>();
  const today = useToday();
  const initialDate = route.params?.date && isCalendarDate(route.params.date) && route.params.date <= today ? route.params.date : today;
  const [date, setDate] = useState<CalendarDate>(initialDate);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [waterError, setWaterError] = useState<{ drink: Drink; message: string } | null>(null);
  const [supplementError, setSupplementError] = useState<string | null>(null);
  const [showDrinks, setShowDrinks] = useState(false);
  // Iron's day strip: the last day it shows. It follows the selected day when that moves out of view.
  const [stripEnd, setStripEnd] = useState<CalendarDate>(initialDate);
  const { styles: ironStyles } = useNutritionPartStyles();
  const setup = useNutritionStore((state) => state.setup);
  const setupError = useNutritionStore((state) => state.setupError);
  const day = useNutritionStore((state) => state.days[date]);
  const dayError = useNutritionStore((state) => state.dayErrors[date]);
  const recents = useNutritionStore((state) => state.recentEntries);
  const loadSetup = useNutritionStore((state) => state.loadSetup);
  const loadDay = useNutritionStore((state) => state.loadDay);
  const loadRecentEntries = useNutritionStore((state) => state.loadRecentEntries);
  const deleteFood = useNutritionStore((state) => state.deleteFood);
  const restoreFood = useNutritionStore((state) => state.restoreFood);
  const addDrink = useNutritionStore((state) => state.addDrink);
  const deleteDrink = useNutritionStore((state) => state.deleteDrink);
  const recordSupplement = useNutritionStore((state) => state.recordSupplement);
  const clearSupplement = useNutritionStore((state) => state.clearSupplement);

  // Follow the calendar across midnight while looking at "today"; a past day stays put, and an
  // open sheet keeps the date it was opened for.
  const previousToday = useRef(today);
  const sheetOpen = useRef(false);
  sheetOpen.current = Boolean(sheet);
  useEffect(() => {
    if (previousToday.current !== today) {
      const yesterday = previousToday.current;
      if (!sheetOpen.current) setDate((current) => current === yesterday ? today : current);
      previousToday.current = today;
    }
  }, [today]);

  useEffect(() => { void loadSetup().catch(() => undefined); }, [loadSetup]);
  useEffect(() => { void loadDay(date).catch(() => undefined); }, [date, loadDay]);
  useEffect(() => {
    if (route.params?.add !== "food") return;
    navigation.setParams({ add: undefined });
    openFood(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.add]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.undo ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const preferences = setup?.preferences ?? defaultNutritionPreferences;
  const unit = preferences.waterUnit;
  const goal = setup ? goalOn(setup.goals, date) : null;
  const entries = day?.entries ?? [];
  const totals = foodTotals(entries);
  const complete = effectiveCompletion(entries, day?.completion ?? null);
  const drinks = day?.drinks ?? [];
  const water = waterTotal(drinks);
  const slots = setup ? dueSlots(setup.routines, day?.supplementEvents ?? [], date) : [];
  const oneOffs = (day?.supplementEvents ?? []).filter((event) => event.routineId === null);
  const counts = adherence(slots, date, today);
  const dayLabel = date === today ? "Today" : formatShortDate(date);
  const isToday = date === today;

  function openFood(entry: FoodEntry | null) {
    void loadRecentEntries().catch(() => undefined);
    setSheet({ kind: "food", entry });
  }

  function saved(message: string) {
    setSheet(null);
    setNotice({ message });
  }

  async function removeFood(entry: FoodEntry) {
    setSheet(null);
    try {
      await deleteFood(entry);
      setNotice({ message: `Deleted ${entry.name ?? "entry"}`, undo: async () => { await restoreFood(entry); setNotice({ message: "Entry restored" }); } });
    } catch (caught) {
      setNotice({ message: caught instanceof Error ? caught.message : "Couldn't delete it. Try again." });
    }
  }

  async function pour(ml: number, retry?: Drink) {
    confirmHaptic();
    // Each deliberate tap is its own drink; a retry resends the same one.
    const drink = retry ?? { id: createRequestId(), date, loggedAt: new Date().toISOString(), volumeMl: ml };
    setWaterError(null);
    try {
      await addDrink(drink);
    } catch (caught) {
      setWaterError({ drink, message: caught instanceof Error ? caught.message : "Couldn't add that drink." });
    }
  }

  async function undoPour() {
    const last = lastDrink(drinks);
    if (!last) return;
    tickHaptic();
    try {
      await deleteDrink(last);
      setNotice({ message: `Removed ${formatWater(last.volumeMl, unit)}` });
    } catch (caught) {
      setWaterError({ drink: last, message: caught instanceof Error ? caught.message : "Couldn't remove that drink." });
    }
  }

  async function mark(slot: (typeof slots)[number], status: SupplementEvent["status"]) {
    tickHaptic();
    setSupplementError(null);
    try {
      if (slot.event?.status === status) {
        await clearSupplement(slot.event);
        return;
      }
      await recordSupplement({ id: slot.event?.id ?? createRequestId(), date, routineId: slot.routineId, slot: slot.slot, status, recordedAt: new Date().toISOString(),
        name: slot.name, amount: slot.amount, unit: slot.unit });
    } catch (caught) {
      setSupplementError(caught instanceof Error ? caught.message : "Couldn't save that. Try again.");
    }
  }

  async function removeOneOff(event: SupplementEvent) {
    try {
      await clearSupplement(event);
      setNotice({ message: `Removed ${event.name}`, undo: async () => { await recordSupplement({ ...event, id: createRequestId() }); setNotice({ message: `${event.name} restored` }); } });
    } catch (caught) {
      setSupplementError(caught instanceof Error ? caught.message : "Couldn't remove it.");
    }
  }

  const status = (field: "kcal" | "proteinG", finished: boolean) => {
    if (!entries.length) return null;
    if (finished) return "Finished";
    const unknown = field === "kcal" ? totals.kcalUnknown : totals.proteinUnknown;
    return unknown ? `Partial · ${unknown} unknown` : "Partial";
  };
  const kcalTarget = goal?.calorieTarget ?? null;
  const proteinTarget = goal?.proteinTargetG ?? null;
  const waterTarget = goal?.waterTargetMl ?? null;
  const presets = [...waterPresets(unit), ...(preferences.bottleMl ? [{ ml: preferences.bottleMl, label: `Bottle ${formatWater(preferences.bottleMl, unit)}` }] : [])];
  const last = lastDrink(drinks);
  const sheets = (
    <SheetModal visible={Boolean(sheet)} transparent animationType="none" statusBarTranslucent onRequestClose={() => setSheet(null)}>
      {sheet?.kind === "food" ? (
        <FoodSheet key={sheet.entry?.id ?? "new"} date={date} today={today} entries={entries} editing={sheet.entry} favorites={setup?.favorites ?? []} recents={recents}
          onClose={() => setSheet(null)} onEditEntry={(entry) => setSheet({ kind: "food", entry })} onSaved={saved} onDelete={(entry) => void removeFood(entry)} />
      ) : sheet?.kind === "finish" ? (
        <FinishSheet date={date} dayLabel={dayLabel} entries={entries} completion={day?.completion ?? null} onClose={() => setSheet(null)} onEditEntry={(entry) => openFood(entry)} onSaved={saved} />
      ) : sheet?.kind === "water" ? (
        <WaterSheet key={sheet.drink?.id ?? "new"} date={date} dayLabel={dayLabel} unit={unit} drink={sheet.drink} onClose={() => setSheet(null)} onSaved={saved} />
      ) : sheet?.kind === "routines" && setup ? (
        <RoutinesSheet routines={setup.routines} today={today} onClose={() => setSheet(null)} onSaved={saved} />
      ) : sheet?.kind === "oneoff" ? (
        <OneOffSheet date={date} dayLabel={dayLabel} onClose={() => setSheet(null)} onSaved={saved} />
      ) : sheet?.kind === "goals" && setup ? (
        <GoalSheet setup={setup} today={today} onClose={() => setSheet(null)} onSaved={saved} />
      ) : null}
    </SheetModal>
  );

  if (isIron) {
    const end = date <= stripEnd && date > addCalendarDays(stripEnd, -7) ? stripEnd : date;
    const shiftWeek = (weeks: -1 | 1) => {
      const nextEnd = addCalendarDays(end, weeks * 7);
      const cappedEnd = nextEnd > today ? today : nextEnd;
      const nextDate = addCalendarDays(date, weeks * 7);
      setStripEnd(cappedEnd);
      setDate(nextDate > today ? today : nextDate);
    };
    // The hero: what's left of the calorie goal, or what's been eaten when there's no goal. An empty
    // day has eaten nothing yet, so its whole goal is left.
    const eaten = entries.length ? totals.kcal : 0;
    const difference = kcalTarget && eaten !== null ? kcalTarget - eaten : null;
    const heroLabel = !kcalTarget ? "Calories eaten" : difference !== null && difference < 0 ? "Calories over" : "Calories left";
    const heroValue = !kcalTarget ? eaten === null ? "—" : formatNumber(eaten) : difference === null ? "—" : formatNumber(Math.abs(difference));
    const finished = complete.caloriesComplete && complete.proteinComplete;
    const missing = [totals.kcalUnknown ? `${totals.kcalUnknown} ${totals.kcalUnknown === 1 ? "entry has" : "entries have"} no calories` : null, totals.proteinUnknown ? `${totals.proteinUnknown} ${totals.proteinUnknown === 1 ? "has" : "have"} no protein` : null].filter(Boolean).join(" and ");
    const dayNote = !entries.length ? null : missing ? `${missing[0].toUpperCase()}${missing.slice(1)}, so the total is higher.` : finished ? "Day finished" : null;
    const protein = entries.length ? totals.proteinG : 0;
    const slotState = (slot: (typeof slots)[number]) => slot.event?.status === "taken" ? "taken" as const : slot.event?.status === "skipped" ? "skipped" as const : "none" as const;
    return (
      <Screen>
        {/* Always 44 tall and shared by the date and "Added Lunch", so nothing below moves under a thumb. */}
        <View style={[styles.actions, { minHeight: 44, flexWrap: "nowrap" }]} accessibilityLiveRegion="polite">
          {notice ? <>
            <Body accessibilityRole="alert" style={[styles.notice, { flex: 1 }]}>{notice.message}</Body>
            {notice.undo ? <LinkButton label="Undo" onPress={() => { const undo = notice.undo!; setNotice(null); void undo().catch((caught) => setNotice({ message: caught instanceof Error ? caught.message : "Couldn't undo." })); }} /> : null}
          </> : <>
            <Label style={{ flex: 1 }}>{isToday ? `Today · ${new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}` : new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" })}</Label>
            {!isToday ? <LinkButton label="Today" accessibilityLabel="Back to today" onPress={() => { setStripEnd(today); setDate(today); }} /> : null}
          </>}
        </View>
        <DayStrip date={date} end={end} today={today} onSelect={setDate} onShift={shiftWeek} />

        {setupError ? <View style={styles.actions}><Body style={[styles.error, { flex: 1 }]}>{setupError}</Body><LinkButton label="Retry" onPress={() => void loadSetup(true).catch(() => undefined)} /></View> : null}
        {dayError ? <View style={styles.actions}><Body style={[styles.error, { flex: 1 }]}>{dayError}</Body><LinkButton label="Retry" onPress={() => void loadDay(date, true).catch(() => undefined)} /></View> : null}

        <View style={ironStyles.card}>
          <View style={ironStyles.hero} accessible
            accessibilityLabel={`${heroLabel} ${heroValue === "—" ? "unknown" : `${heroValue} kcal`}${kcalTarget ? `, goal ${formatNumber(kcalTarget)}` : ""}. ${dayNote ?? ""}`}>
            <Text style={ironStyles.overline}>{heroLabel.toUpperCase()}</Text>
            <View style={ironStyles.valueRow}>
              <Body maxFontSizeMultiplier={1.2} style={ironStyles.heroNumber}>{heroValue}</Body>
              <Body style={ironStyles.unit}>{kcalTarget ? `of ${formatNumber(kcalTarget)} kcal` : "kcal"}</Body>
            </View>
            {kcalTarget ? <Meter fraction={barFraction(eaten, kcalTarget)} /> : null}
          </View>
          <View style={ironStyles.minis}>
            <MiniStat label="Protein" value={protein === null ? "—" : formatNumber(protein)} unit="g" target={proteinTarget ? formatNumber(proteinTarget) : null}
              fraction={proteinTarget ? barFraction(protein, proteinTarget) : null}
              accessibilityLabel={`Protein ${protein === null ? "unknown" : `${formatNumber(protein)} grams`}${proteinTarget ? ` of ${formatNumber(proteinTarget)}` : ""}`} />
            <MiniStat label="Water" value={formatWater(water, unit, false)} unit={waterUnitLabels[unit]} target={waterTarget ? formatWater(waterTarget, unit, false) : null}
              fraction={waterTarget ? Math.min(1, water / waterTarget) : null}
              accessibilityLabel={`Water ${formatWater(water, unit)}${waterTarget ? ` of ${formatWater(waterTarget, unit)}` : ""}`} />
          </View>
          {dayNote ? <Text style={ironStyles.dayNote}>{dayNote}</Text> : null}
        </View>
        <Button label="Add food" icon={Plus} variant="primary" size="lg" fullWidth onPress={() => openFood(null)} />

        <Section>
          <GroupHeader title="Food" />
          <GroupedList>
            {entries.length ? entries.map((entry) => <ListRow key={entry.id} title={entry.name ?? "Food"} subtitle={entry.proteinG === null ? "Protein not entered" : `${formatNumber(entry.proteinG)} g protein`}
              value={entry.kcal === null ? "— kcal" : `${formatNumber(entry.kcal)} kcal`} valueTone="ink" accessibilityLabel={`Edit ${entry.name ?? "entry"}, ${formatFoodAmounts(entry)}`} onPress={() => openFood(entry)} />)
              : <ListRow title={day ? isToday ? "Nothing logged yet" : "Nothing logged that day" : dayError ? "Couldn't load this day" : "Loading…"} />}
            {entries.length ? <ListRow title={finished ? "Day finished" : "Finish this day"} subtitle={finished ? "Tap to change it." : "Tell the weekly review that everything is in."} tone={finished ? "ink" : "accent"} onPress={() => setSheet({ kind: "finish" })} /> : null}
          </GroupedList>
        </Section>

        <Section>
          <GroupHeader title="Water" action={last ? "Undo last" : undefined} actionLabel={last ? `Undo last drink, ${formatWater(last.volumeMl, unit)}` : undefined} onAction={() => void undoPour()} />
          <GroupedList>
            <View style={ironStyles.waterRow}>
              {presets.map((preset) => <Chip inset key={preset.label} label={preset.label.startsWith("Bottle") ? preset.label : `+ ${preset.label.replace(/^\+\s*/, "")}`} accessibilityLabel={`Add ${formatWater(preset.ml, unit)} of water`} onPress={() => void pour(preset.ml)} />)}
            </View>
            {waterError ? <ListRow title={waterError.message} subtitle="Tap to try the same drink again." onPress={() => void pour(waterError.drink.volumeMl, waterError.drink)} /> : null}
            <ListRow title="Another amount" tone="accent" onPress={() => setSheet({ kind: "water", drink: null })} />
            {drinks.length ? <ListRow title={showDrinks ? "Hide drinks" : `See ${drinks.length} ${drinks.length === 1 ? "drink" : "drinks"}`} chevron={false} accessibilityState={{ expanded: showDrinks }} onPress={() => setShowDrinks(!showDrinks)} /> : null}
            {showDrinks ? [...drinks].sort((left, right) => left.loggedAt.localeCompare(right.loggedAt)).map((drink) => <ListRow key={drink.id} title={formatWater(drink.volumeMl, unit)}
              value={new Date(drink.loggedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} accessibilityLabel={`Edit drink, ${formatWater(drink.volumeMl, unit)}`} onPress={() => setSheet({ kind: "water", drink })} />) : null}
          </GroupedList>
        </Section>

        <Section>
          <GroupHeader title="Supplements" action={setup?.routines.length ? "Edit" : undefined} actionLabel="Edit your supplements" onAction={() => setSheet({ kind: "routines" })} />
          <GroupedList>
            {setup && !setup.routines.length ? <ListRow title="Set up a daily checklist" subtitle="Add what you take, then tick it off each day." tone="accent" onPress={() => setSheet({ kind: "routines" })} /> : null}
            {setup?.routines.length && !slots.length && !oneOffs.length ? <ListRow title={isToday ? "Nothing to take today" : "Nothing to take that day"} /> : null}
            {slots.map((slot) => {
              const label = [slot.name, slot.slot].filter(Boolean).join(" · ");
              const state = slotState(slot);
              const detail = [formatDose(slot.amount, slot.unit), slot.event ? `${slot.event.status === "taken" ? "Taken" : "Skipped"} ${new Date(slot.event.recordedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : null].filter(Boolean).join(" · ");
              return (
                <View key={`${slot.routineId}:${slot.slot}`} style={ironStyles.checkRow}>
                  {/* The whole row ticks it off; Skip is the quieter second choice. */}
                  <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: state === "taken" }} accessibilityLabel={`${label}${state === "skipped" ? ", skipped" : ""}`} onPress={() => void mark(slot, "taken")} style={pressableFeedback(ironStyles.checkMain)}>
                    <CheckCircle state={state} />
                    <View style={styles.rowCopy}>
                      <Body numberOfLines={2} style={[ironStyles.checkTitle, state !== "none" && { color: palette.muted }]}>{label}</Body>
                      {detail ? <Body style={styles.rowDetail}>{detail}</Body> : null}
                    </View>
                  </Pressable>
                  {state === "taken" ? null : <LinkButton label={state === "skipped" ? "Undo" : "Skip"} tone="muted" accessibilityLabel={`${label}: ${state === "skipped" ? "undo skipped" : "mark skipped"}`} onPress={() => void mark(slot, "skipped")} />}
                </View>
              );
            })}
            {oneOffs.map((event) => (
              <View key={event.id} style={ironStyles.checkRow}>
                <View style={ironStyles.checkMain}>
                  <CheckCircle state="taken" />
                  <View style={styles.rowCopy}><Body style={ironStyles.checkTitle}>{event.name}</Body><Body style={styles.rowDetail}>{["Just this once", formatDose(event.amount, event.unit)].filter(Boolean).join(" · ")}</Body></View>
                </View>
                <LinkButton label="Remove" tone="muted" accessibilityLabel={`Remove ${event.name}`} onPress={() => void removeOneOff(event)} />
              </View>
            ))}
            <ListRow title="Add something you took once" tone="accent" onPress={() => setSheet({ kind: "oneoff" })} />
          </GroupedList>
          {supplementError ? <Body accessibilityRole="alert" style={styles.error}>{supplementError}</Body> : null}
        </Section>

        <GroupedList>
          <ListRow title="Goals" value={goal && (goal.calorieTarget || goal.proteinTargetG || goal.waterTargetMl) ? [goal.calorieTarget ? `${formatNumber(goal.calorieTarget)} kcal` : null, goal.proteinTargetG ? `${formatNumber(goal.proteinTargetG)} g` : null].filter(Boolean).join(" · ") || "Water" : "None"} disabled={!setup} onPress={() => setSheet({ kind: "goals" })} />
          <ListRow title="Weekly review and trends" onPress={() => navigation.navigate("ProgressDetail", { tab: "nutrition" })} />
        </GroupedList>
        {sheets}
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <Title>Nutrition</Title>
      </View>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous day" hitSlop={touchHitSlop} onPress={() => setDate(addCalendarDays(date, -1))} style={pressableFeedback(styles.chip)}>
          <ChevronLeft size={20} color={palette.ink} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 140 }}>
          <DatePickerField label="Nutrition date" presentation="sheet" maximumDate={today} value={date} onChange={(value) => { if (isCalendarDate(value)) setDate(value > today ? today : value); }} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Next day" accessibilityState={{ disabled: isToday }} disabled={isToday} hitSlop={touchHitSlop} onPress={() => setDate(addCalendarDays(date, 1))} style={pressableFeedback([styles.chip, isToday && styles.chipDisabled])}>
          <ChevronRight size={20} color={palette.ink} />
        </Pressable>
        {!isToday ? <LinkButton label="Today" accessibilityLabel="Back to today" onPress={() => setDate(today)} /> : null}
      </View>

      {notice ? (
        <View style={styles.actions} accessibilityLiveRegion="polite">
          <Body accessibilityRole="alert" style={[styles.notice, { flex: 1 }]}>{notice.message}</Body>
          {notice.undo ? <LinkButton label="Undo" onPress={() => { const undo = notice.undo!; setNotice(null); void undo().catch((caught) => setNotice({ message: caught instanceof Error ? caught.message : "Couldn't undo." })); }} /> : null}
        </View>
      ) : null}
      {setupError ? <View style={styles.actions}><Body style={[styles.error, { flex: 1 }]}>{setupError}</Body><LinkButton label="Retry" onPress={() => void loadSetup(true).catch(() => undefined)} /></View> : null}
      {dayError ? <View style={styles.actions}><Body style={[styles.error, { flex: 1 }]}>{dayError}</Body><LinkButton label="Retry" onPress={() => void loadDay(date, true).catch(() => undefined)} /></View> : null}

      <Panel>
        <SectionHeader title="Food" action={entries.length ? <LinkButton label="Finish log" accessibilityLabel={`Finish ${dayLabel.toLowerCase()} food log`} onPress={() => setSheet({ kind: "finish" })} /> : null} />
        <MetricLine label="Calories" value={totals.kcal === null ? "—" : formatNumber(totals.kcal)} unit="kcal" goalText={kcalTarget ? `of ${formatNumber(kcalTarget)}` : null}
          remaining={remainingLabel(totals.kcal, kcalTarget, "kcal")} fraction={kcalTarget ? barFraction(totals.kcal, kcalTarget) : null} status={status("kcal", complete.caloriesComplete)}
          accessibilityLabel={`Calories ${totals.kcal === null ? "not logged" : `${formatNumber(totals.kcal)} kcal`}${kcalTarget ? ` of ${formatNumber(kcalTarget)}` : ""}. ${status("kcal", complete.caloriesComplete) ?? ""}`} />
        <MetricLine label="Protein" value={totals.proteinG === null ? "—" : formatNumber(totals.proteinG)} unit="g" goalText={proteinTarget ? `of ${formatNumber(proteinTarget)}` : null}
          remaining={remainingLabel(totals.proteinG, proteinTarget, "g")} fraction={proteinTarget ? barFraction(totals.proteinG, proteinTarget) : null} status={status("proteinG", complete.proteinComplete)}
          accessibilityLabel={`Protein ${totals.proteinG === null ? "not logged" : `${formatNumber(totals.proteinG)} grams`}${proteinTarget ? ` of ${formatNumber(proteinTarget)}` : ""}. ${status("proteinG", complete.proteinComplete) ?? ""}`} />
        <Button label="Add food" icon={Plus} variant="primary" fullWidth onPress={() => openFood(null)} />
        <View>
          {entries.length ? entries.map((entry) => (
            <Pressable key={entry.id} accessibilityRole="button" accessibilityLabel={`Edit ${entry.name ?? "entry"}, ${formatFoodAmounts(entry)}`} onPress={() => openFood(entry)} style={pressableFeedback(styles.row)}>
              <View style={styles.rowCopy}>
                <Body numberOfLines={1} style={styles.rowTitle}>{entry.name ?? "Food"}</Body>
                <Body style={styles.rowDetail}>{formatFoodAmounts(entry)}</Body>
              </View>
              <ChevronRight size={18} color={palette.muted} />
            </Pressable>
          )) : <Body style={styles.note}>{day ? "No entries" : dayError ? "" : "Loading…"}</Body>}
        </View>
      </Panel>

      <Panel>
        <SectionHeader title="Water" action={<AddButton accessibilityLabel="Add a custom amount of water" onPress={() => setSheet({ kind: "water", drink: null })} />} />
        <MetricLine label="Drunk" value={drinks.length ? formatWater(water, unit, false) : "—"} unit={waterUnitLabels[unit]} goalText={waterTarget ? `of ${formatWater(waterTarget, unit)}` : null}
          remaining={waterTarget ? (water >= waterTarget ? "Target reached" : `${formatWater(waterTarget - water, unit)} to go`) : null} fraction={waterTarget ? Math.min(1, water / waterTarget) : null}
          accessibilityLabel={`Water ${drinks.length ? formatWater(water, unit) : "none logged"}${waterTarget ? ` of ${formatWater(waterTarget, unit)}` : ""}`} />
        <View style={styles.chips}>
          {presets.map((preset) => <Chip key={preset.label} label={preset.label} accessibilityLabel={`Add ${formatWater(preset.ml, unit)} of water`} onPress={() => void pour(preset.ml)} />)}
        </View>
        {waterError ? (
          <View style={styles.actions}>
            <Body accessibilityRole="alert" style={[styles.error, { flex: 1 }]}>{waterError.message}</Body>
            <LinkButton label="Retry" onPress={() => void pour(waterError.drink.volumeMl, waterError.drink)} />
          </View>
        ) : null}
        {drinks.length ? (
          <View style={styles.actions}>
            {last ? <LinkButton label={`Undo last (${formatWater(last.volumeMl, unit)})`} accessibilityLabel={`Undo last drink, ${formatWater(last.volumeMl, unit)}`} onPress={() => void undoPour()} /> : null}
            <LinkButton label={showDrinks ? "Hide drinks" : `${drinks.length} ${drinks.length === 1 ? "drink" : "drinks"}`} tone="muted" onPress={() => setShowDrinks(!showDrinks)} />
          </View>
        ) : null}
        {showDrinks ? [...drinks].sort((left, right) => left.loggedAt.localeCompare(right.loggedAt)).map((drink) => (
          <Pressable key={drink.id} accessibilityRole="button" accessibilityLabel={`Edit drink, ${formatWater(drink.volumeMl, unit)}`} onPress={() => setSheet({ kind: "water", drink })} style={pressableFeedback(styles.row)}>
            <Body style={[styles.rowValue, { flex: 1 }]}>{formatWater(drink.volumeMl, unit)}</Body>
            <Body style={styles.rowDetail}>{new Date(drink.loggedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</Body>
          </Pressable>
        )) : null}
      </Panel>

      <Panel>
        <SectionHeader title="Supplements" action={<LinkButton label={setup?.routines.length ? "Manage" : "Set up"} accessibilityLabel="Manage supplement routines" onPress={() => setSheet({ kind: "routines" })} />} />
        {counts.scheduled ? (
          <Body style={styles.rowDetail}>{`${counts.taken} of ${counts.scheduled} taken${counts.skipped ? ` · ${counts.skipped} skipped` : ""}${counts.unknown ? ` · ${counts.unknown} not recorded` : ""}`}</Body>
        ) : !oneOffs.length ? <Body style={styles.note}>{setup?.routines.length ? "Nothing scheduled this day." : "Add the supplements you take to tick them off each day."}</Body> : null}
        {slots.map((slot) => {
          const label = [slot.name, slot.slot].filter(Boolean).join(" · ");
          return (
            <View key={`${slot.routineId}:${slot.slot}`} style={styles.row}>
              <View style={styles.rowCopy}>
                <Body numberOfLines={2} style={styles.rowTitle}>{label}</Body>
                <Body style={styles.rowDetail}>{[formatDose(slot.amount, slot.unit), slot.event ? `${slot.event.status === "taken" ? "Taken" : "Skipped"} ${new Date(slot.event.recordedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : date < today ? "Not recorded" : null].filter(Boolean).join(" · ")}</Body>
              </View>
              <Chip label="Taken" selected={slot.event?.status === "taken"} accessibilityLabel={`${label}: ${slot.event?.status === "taken" ? "undo taken" : "mark taken"}`} onPress={() => void mark(slot, "taken")} />
              <Chip label="Skip" selected={slot.event?.status === "skipped"} accessibilityLabel={`${label}: ${slot.event?.status === "skipped" ? "undo skipped" : "mark skipped"}`} onPress={() => void mark(slot, "skipped")} />
            </View>
          );
        })}
        {oneOffs.map((event) => (
          <View key={event.id} style={styles.row}>
            <View style={styles.rowCopy}><Body style={styles.rowTitle}>{event.name}</Body><Body style={styles.rowDetail}>{["One-off", formatDose(event.amount, event.unit)].filter(Boolean).join(" · ")}</Body></View>
            <LinkButton label="Remove" tone="muted" accessibilityLabel={`Remove ${event.name}`} onPress={() => void removeOneOff(event)} />
          </View>
        ))}
        {supplementError ? <Body accessibilityRole="alert" style={styles.error}>{supplementError}</Body> : null}
        <LinkButton label="Record a one-off" onPress={() => setSheet({ kind: "oneoff" })} />
      </Panel>

      <View>
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate("Progress", { tab: "nutrition" })} style={pressableFeedback(styles.row)}>
          <Label style={{ flex: 1 }}>Weekly review</Label>
          <ChevronRight size={20} color={palette.muted} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Edit nutrition goals" disabled={!setup} onPress={() => setSheet({ kind: "goals" })} style={pressableFeedback(styles.row)}>
          <Label style={{ flex: 1 }}>Goals</Label>
          <Body style={styles.rowDetail}>{goal && (goal.calorieTarget || goal.proteinTargetG || goal.waterTargetMl) ? [goal.calorieTarget ? `${formatNumber(goal.calorieTarget)} kcal` : null, goal.proteinTargetG ? `${formatNumber(goal.proteinTargetG)} g` : null].filter(Boolean).join(" · ") || "Water" : "None"}</Body>
          <ChevronRight size={20} color={palette.muted} />
        </Pressable>
      </View>

      {sheets}
    </Screen>
  );
}
