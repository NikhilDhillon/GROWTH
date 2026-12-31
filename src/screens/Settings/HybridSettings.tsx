import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";

import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { DetailsDisclosure } from "@/components/DetailsDisclosure";
import { ChoiceList, ControlRow, GroupedList, ListRow, SectionFooter, SectionHeader } from "@/components/GroupedList";
import { Panel } from "@/components/Panel";
import { Screen } from "@/components/Screen";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Body } from "@/components/Text";
import type { SettingsSection } from "@/navigation/appNavigation";
import { NutritionSettingsPanel } from "@/screens/Nutrition/NutritionSettingsPanel";
import { confirmLookChange, formatRestChoice, restChoices, sampleImportJson } from "@/screens/Settings/settingsShared";
import { parseImportData, type ImportPreview } from "@/services/import/importService";
import { useFitnessStore } from "@/store/useFitnessStore";
import { saveColorScheme, storedColorScheme, type ColorSchemeChoice } from "@/utils/colorScheme";
import { confirmDeletion } from "@/utils/deletion";
import { appLook, hybridMetrics, hybridType, type AppLook } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";

const schemeLabels: Record<ColorSchemeChoice, string> = { system: "Automatic", light: "Light", dark: "Dark" };
const failed = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

/** Profile: who you are, then every preference as one row that shows its current value. */
export function HybridProfileScreen() {
  const { styles } = useStyles();
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void }>();
  const currentUser = useFitnessStore((state) => state.currentUser);
  const logout = useFitnessStore((state) => state.logout);
  const activeWorkout = useFitnessStore((state) => state.activeWorkout);
  const unitSystem = useFitnessStore((state) => state.unitSystem);
  const bodyUnits = useFitnessStore((state) => state.bodyUnitPreferences);
  const preferences = useFitnessStore((state) => state.guidedWorkoutPreferences);
  const [error, setError] = useState<string | null>(null);
  const open = (section: SettingsSection) => navigation.navigate("SettingsDetail", { section });

  async function confirmLogout() {
    setError(null);
    try {
      const sure = await confirmDeletion({
        title: "Log out of GROWTH?",
        message: activeWorkout ? "Your workout in progress stays saved with this account. Log back in to finish it." : "Your training stays saved with your account. Log back in to see it.",
        confirmLabel: "Log out"
      });
      if (sure) await logout();
    } catch (caught) {
      setError(failed(caught, "Could not log out. Try again."));
    }
  }

  return (
    <Screen>
      <View style={styles.person}>
        <Avatar name={currentUser?.name.trim() || currentUser?.email || "?"} size={60} />
        <View style={styles.personText}>
          <Text accessibilityRole="header" numberOfLines={2} style={styles.personName}>{currentUser ? currentUser.name.trim() || currentUser.email.split("@")[0] : "Not signed in"}</Text>
          {currentUser ? <Text numberOfLines={1} style={styles.personMail}>{currentUser.email}</Text> : null}
        </View>
      </View>

      <SectionHeader title="Training" />
      <GroupedList>
        <ListRow title="Rest timer" value={formatRestChoice(preferences.restSeconds)} onPress={() => open("training")} />
        <ListRow title="Targets and progression" onPress={() => navigation.navigate("GuidedWorkoutSettings")} />
        <ListRow title="Units" value={[...new Set([unitSystem, bodyUnits.weight, bodyUnits.circumference])].join(", ")} onPress={() => open("units")} />
      </GroupedList>

      <SectionHeader title="Nutrition" />
      <GroupedList><ListRow title="Goals, water and supplements" onPress={() => open("nutrition")} /></GroupedList>

      <SectionHeader title="App" />
      <GroupedList>
        <ListRow title="Appearance" value={schemeLabels[storedColorScheme()]} onPress={() => open("appearance")} />
        <ListRow title="How scores work" onPress={() => open("scoring")} />
        <ListRow title="Import a backup" onPress={() => open("data")} />
      </GroupedList>

      {currentUser ? <GroupedList><ListRow title="Log out" tone="danger" onPress={() => void confirmLogout()} /></GroupedList> : null}
      {error ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
    </Screen>
  );
}

/** One preference group, a level below Profile. */
export function SettingsDetailScreen() {
  const { params } = useRoute() as { params?: { section?: SettingsSection } };
  const section = params?.section;
  // An old or mistyped link has no section to show: the list of them is the useful place to land.
  if (!section) return <HybridProfileScreen />;
  return (
    <Screen>
      {section === "training" ? <RestSettings />
        : section === "units" ? <UnitSettings />
        : section === "nutrition" ? <NutritionSettingsPanel />
        : section === "scoring" ? <ScoringHelp />
        : section === "data" ? <ImportSettings />
        : <AppearanceSettings />}
    </Screen>
  );
}

function RestSettings() {
  const { styles } = useStyles();
  const preferences = useFitnessStore((state) => state.guidedWorkoutPreferences);
  const save = useFitnessStore((state) => state.saveGuidedWorkoutPreferences);
  const [pending, setPending] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  return <>
    <ChoiceList label="Rest between sets" value={pending ?? preferences.restSeconds} options={restChoices.map((seconds) => ({ key: seconds, label: formatRestChoice(seconds) }))}
      onChange={(seconds) => {
        setError(null);
        setPending(seconds);
        void save({ ...preferences, restSeconds: seconds }).catch((caught) => setError(failed(caught, "Your rest time wasn't saved. Try again."))).finally(() => setPending(null));
      }} />
    <SectionFooter>Starts by itself each time you log a set. −15 and +15 change only the rest you're in.</SectionFooter>
    {error ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
  </>;
}

function UnitSettings() {
  const { styles } = useStyles();
  const unitSystem = useFitnessStore((state) => state.unitSystem);
  const setUnitSystem = useFitnessStore((state) => state.setUnitSystem);
  const body = useFitnessStore((state) => state.bodyUnitPreferences);
  const setBody = useFitnessStore((state) => state.setBodyUnitPreferences);
  const [error, setError] = useState<string | null>(null);
  const change = (task: Promise<void>) => {
    setError(null);
    void task.catch((caught) => setError(failed(caught, "That wasn't saved. Try again.")));
  };
  return <>
    <GroupedList>
      <ControlRow title="Weights you lift"><SegmentedControl accessibilityLabel="Unit for weights you lift" value={unitSystem} onChange={(unit) => change(setUnitSystem(unit))}
        options={[{ key: "lb", label: "lb", accessibilityLabel: "Pounds" }, { key: "kg", label: "kg", accessibilityLabel: "Kilograms" }]} /></ControlRow>
      <ControlRow title="Bodyweight"><SegmentedControl accessibilityLabel="Unit for bodyweight" value={body.weight} onChange={(weight) => change(setBody({ ...body, weight }))}
        options={[{ key: "lb", label: "lb", accessibilityLabel: "Pounds" }, { key: "kg", label: "kg", accessibilityLabel: "Kilograms" }]} /></ControlRow>
      <ControlRow title="Tape measurements"><SegmentedControl accessibilityLabel="Unit for tape measurements" value={body.circumference} onChange={(circumference) => change(setBody({ ...body, circumference }))}
        options={[{ key: "in", label: "in", accessibilityLabel: "Inches" }, { key: "cm", label: "cm", accessibilityLabel: "Centimetres" }]} /></ControlRow>
    </GroupedList>
    <SectionFooter>Everything you've already logged is converted for you.</SectionFooter>
    <GroupedList>
      <ControlRow title="Body map figure"><SegmentedControl accessibilityLabel="Body map figure" value={body.figure ?? "male"} onChange={(figure) => change(setBody({ ...body, figure }))}
        options={[{ key: "male", label: "Male" }, { key: "female", label: "Female" }]} /></ControlRow>
    </GroupedList>
    <SectionFooter>The outline shown with your tape measurements in Progress.</SectionFooter>
    {error ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
  </>;
}

const looks: ReadonlyArray<{ key: AppLook; label: string; detail: string }> = [
  { key: "iron", label: "Hybrid", detail: "One lift at a time, with orange on warm white or black" },
  { key: "classic", label: "Classic", detail: "The original GROWTH, the same as the website" }
];

function AppearanceSettings() {
  const [scheme, setScheme] = useState<ColorSchemeChoice>(storedColorScheme);
  return <>
    <SectionHeader title="Light or dark" />
    <ChoiceList label="Light or dark" value={scheme} onChange={(choice) => { setScheme(choice); saveColorScheme(choice); }}
      options={[{ key: "system", label: schemeLabels.system, detail: "Matches your phone" }, { key: "light", label: schemeLabels.light }, { key: "dark", label: schemeLabels.dark }]} />
    <SectionFooter>On the Lock Screen, your workout is always dark.</SectionFooter>
    <SectionHeader title="Look" />
    <ChoiceList label="Look" value={appLook} options={looks} onChange={(look) => confirmLookChange(look, looks.find((item) => item.key === look)!.label)} />
    <SectionFooter>Changing the look restarts GROWTH. Your data and any workout in progress stay as they are.</SectionFooter>
  </>;
}

function ScoringHelp() {
  const { styles } = useStyles();
  const items = [
    ["Estimated 1-rep max", "The most you could probably lift once, worked out from a set of several reps. 200 × 5 comes to about 233."],
    ["Record", "Your best estimated 1-rep max on an exercise so far, on the same machine if it uses one."],
    ["Better, steady or below", "Each session is compared with the average of your last three on that exercise: how heavy, how much per set, and how well your reps held up. An extra set alone doesn't count as better."],
    ["Points", "Your first session with two or more sets is 100. A later session at 110 was about 10% stronger overall. Warm-ups never count."]
  ] as const;
  return <>
    <Panel>
      {items.map(([title, text]) => <View key={title} style={styles.helpItem}>
        <Text accessibilityRole="header" style={styles.helpTitle}>{title}</Text>
        <Body style={styles.helpText}>{text}</Body>
      </View>)}
    </Panel>
    <Panel>
      <DetailsDisclosure title="The exact formula">
        <View style={styles.helpItem}>
          <Body style={styles.helpText}>Estimated max = weight × (1 + reps ÷ 30), counting at most 10 reps.</Body>
          <Body style={styles.helpText}>Volume = weight × reps, added up over the session's sets.</Body>
          <Body style={styles.helpText}>Staying power = last set's estimated max ÷ first set's, at most 1.</Body>
          <Body style={styles.helpText}>Points = 45% best estimated max + 35% volume + 20% staying power, each against your first scored session on that exercise and machine, times 100.</Body>
          <Body style={styles.helpText}>A session needs 2.5 points either way to read as better or below.</Body>
        </View>
      </DetailsDisclosure>
    </Panel>
  </>;
}

function ImportSettings() {
  const { palette, styles } = useStyles();
  const exercises = useFitnessStore((state) => state.exercises);
  const accountId = useFitnessStore((state) => state.currentUser?.id ?? null);
  const importTrainingData = useFitnessStore((state) => state.importTrainingData);
  const [text, setText] = useState("");
  const [checked, setChecked] = useState<{ preview: ImportPreview; accountId: string | number | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  function check(next: string) {
    setText(next);
    setDone(null);
    setProblem(null);
    setChecked(null);
    if (!next.trim()) return;
    try {
      setChecked({ preview: parseImportData(next, exercises), accountId });
    } catch (error) {
      setProblem(failed(error, "This isn't a backup GROWTH can read."));
    }
  }

  async function run() {
    if (!checked) return;
    setImporting(true);
    setProblem(null);
    try {
      const result = await importTrainingData({ ...checked.preview, expectedAccountId: checked.accountId ?? undefined });
      const skipped = result.skipped.workouts + result.skipped.bodyCheckIns;
      setText("");
      setChecked(null);
      setDone(`Added ${count(result.inserted.workouts, "workout")} (${count(result.inserted.sets, "set")}) and ${count(result.inserted.bodyCheckIns, "check-in")}.${skipped ? ` Skipped ${skipped} you already had.` : ""}${result.failed ? ` ${result.failed} could not be added.` : ""}`);
    } catch (error) {
      setProblem(`Nothing was imported. ${failed(error, "Try again.")}`);
    } finally {
      setImporting(false);
    }
  }

  const preview = checked?.preview;
  return <>
    <Body style={styles.helpText}>Paste a GROWTH backup to add its workouts and body check-ins. It's checked first, and nothing you already have is replaced.</Body>
    <TextInput accessibilityLabel="Backup text" value={text} onChangeText={check} editable={!importing} multiline textAlignVertical="top" autoCorrect={false} autoCapitalize="none" spellCheck={false}
      placeholder="Paste your backup here" placeholderTextColor={palette.muted} style={styles.paste} />
    {preview ? <GroupedList>
      <ListRow title="Workouts" value={`${preview.workoutCount} (${count(preview.setCount, "set")})`} valueTone="ink" />
      <ListRow title="Body check-ins" value={String(preview.bodyMeasurementCount)} valueTone="ink" />
      <ListRow title="Weigh-ins" value={String(preview.bodyWeightCount)} valueTone="ink" />
    </GroupedList> : null}
    {preview?.warnings.length ? <Body style={styles.helpText}>{preview.warnings.slice(0, 3).join(" ")}</Body> : null}
    {problem ? <Body accessibilityRole="alert" style={styles.error}>{problem}</Body> : null}
    {done ? <Body accessibilityRole="alert" style={styles.done}>{done}</Body> : null}
    <Button label={importing ? "Importing…" : "Import"} variant="primary" size="lg" fullWidth disabled={!preview} loading={importing} onPress={() => void run()} />
    <Panel>
      <DetailsDisclosure title="What a backup looks like">
        <View style={styles.helpItem}>
          <Body style={styles.helpText}>JSON text. Exercise names must match GROWTH's own. Workouts already imported are skipped, and check-ins only fill empty days.</Body>
          <Text selectable style={styles.sample}>{sampleImportJson}</Text>
        </View>
      </DetailsDisclosure>
    </Panel>
  </>;
}

function count(value: number, noun: string) {
  return `${value} ${noun}${value === 1 ? "" : "s"}`;
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  person: { flexDirection: "row", alignItems: "center", gap: spacing.lg, paddingVertical: spacing.sm },
  personText: { flex: 1, minWidth: 0, gap: 2 },
  personName: { color: palette.ink, ...hybridType.title2 },
  personMail: { color: palette.muted, ...hybridType.callout },
  helpItem: { gap: spacing.xs },
  helpTitle: { color: palette.ink, ...hybridType.headline },
  helpText: { color: palette.muted, ...hybridType.callout },
  paste: { minHeight: 150, maxHeight: 280, borderRadius: hybridMetrics.radius, backgroundColor: palette.surface, padding: spacing.lg, color: palette.ink, fontSize: 16, lineHeight: 22 },
  sample: { color: palette.muted, fontFamily: "Menlo", fontSize: 12, lineHeight: 17 },
  done: { color: palette.ink, ...hybridType.callout, fontWeight: "600" },
  error: { color: palette.danger, ...hybridType.callout, fontWeight: "600" }
}));
