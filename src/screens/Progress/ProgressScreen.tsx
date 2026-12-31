import { Pressable, StyleSheet, View } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { ProgressTab, ProgressTabs } from "@/components/ProgressTabs";
import { Body } from "@/components/Text";
import { useReportContext } from "@/hooks/useReportContext";
import { AnalyticsScreen } from "@/screens/Analytics/AnalyticsScreen";
import { BodyProgressScreen } from "@/screens/Progress/BodyProgressScreen";
import { NutritionProgressScreen } from "@/screens/Progress/NutritionProgressScreen";
import { BulkAnalyticsScreen } from "@/screens/BulkAnalytics/BulkAnalyticsScreen";
import { useFitnessStore } from "@/store/useFitnessStore";
import { hybridMetrics, isIron } from "@/utils/ironTheme";
import { HybridProgress } from "@/screens/Progress/HybridProgress";
import { HybridLiftScreen, LiftListScreen } from "@/screens/Progress/HybridLift";
import { HybridCompareScreen } from "@/screens/Progress/HybridCompare";
import { HybridTapeScreen } from "@/screens/Progress/HybridBody";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";

const tabs: ProgressTab[] = ["overview", "strength", "body", "bulk", "nutrition"];
function valid(value: unknown): value is { tab: ProgressTab } { return !!value && typeof value === "object" && tabs.includes((value as { tab: ProgressTab }).tab); }
/** Phones: a Progress section as its own pushed page. */
export function ProgressDetailScreen() {
  return <ProgressScreen detail />;
}

export function ProgressScreen({ detail = false }: { detail?: boolean } = {}) {
  const { styles } = useStyles();
  const navigation = useNavigation<any>();
  const route = useRoute();
  const params = route.params as { tab?: ProgressTab; exerciseId?: number; range?: string; comparisonKey?: string; scopeKind?: "overall" | "muscle" | "exercise"; muscleGroup?: import("@/types").MuscleGroup } | undefined;
  const account = useFitnessStore((s) => s.currentUser?.id);
  const preferences = useReportContext(account, "progress", { tab: "strength" as ProgressTab }, valid);
  // Phones open on the one Progress page; its sections push their detail. Old links with a tab still land on that section.
  const phoneOverview = isIron && !detail && (!params?.tab || params.tab === "overview") && params?.exerciseId === undefined;
  const requested = params?.tab && tabs.includes(params.tab) ? params.tab : isIron ? "strength" : preferences.value.tab;
  const tab = requested === "overview" ? "strength" : requested;
  function changeTab(next: ProgressTab) { preferences.update({ tab: next }); navigation.setParams({ tab: next }); }
  if (phoneOverview) return <HybridProgress />;
  if (isIron && tab === "body") return <HybridTapeScreen />;
  if (isIron && tab === "bulk") return <HybridCompareScreen initial={params} />;
  if (isIron && tab === "strength") return params?.exerciseId === undefined ? <LiftListScreen />
    : <HybridLiftScreen exerciseId={params.exerciseId} initialRange={params.range} initialComparisonKey={params.comparisonKey}
      onCompare={(context) => navigation.navigate("ProgressDetail", { tab: "bulk", scopeKind: "exercise", ...context })} />;
  const progressTabs = isIron ? null : <ProgressTabs value={tab === "bulk" ? "strength" : tab} onChange={changeTab} />;
  if (tab === "body") return <BodyProgressScreen progressTabs={progressTabs} />;
  if (tab === "nutrition") return <NutritionProgressScreen progressTabs={progressTabs} />;
  if (tab === "bulk") return <BulkAnalyticsScreen progressTabs={isIron ? null : <View style={styles.header}>{progressTabs}<Pressable accessibilityRole="button" style={styles.button} onPress={() => changeTab("strength")}><Body>Back to strength</Body></Pressable></View>} initialContext={params} onContextChange={(context) => navigation.setParams(context)} />;
  return <AnalyticsScreen progressTabs={progressTabs} initialExerciseId={params?.exerciseId} initialRange={params?.range} initialComparisonKey={params?.comparisonKey} onContextChange={(context) => navigation.setParams(context)} onCompare={(context) => { preferences.update({ tab: "bulk" }); navigation.setParams({ tab: "bulk", scopeKind: "exercise", ...context }); }} />;
}
const useStyles = createThemedStyles((palette) => StyleSheet.create({
  header: { gap: spacing.sm },
  button: { minHeight: 44, padding: spacing.md, borderWidth: 1, borderColor: palette.border, borderRadius: isIron ? hybridMetrics.radius : 8 }
}));
