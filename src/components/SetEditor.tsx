import { Trash2 } from "lucide-react-native";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Button } from "@/components/Button";
import type { LoggedSetDraft } from "@/types";
import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { pressableFeedback } from "@/utils/touch";

/** Sets as a small table to type into: weight, reps, warm-up. Quick log and every correction use it. */
export function SetEditor({ sets, weightLabel, placeholders = [], disabled = false, onChange }: {
  sets: LoggedSetDraft[];
  weightLabel: string;
  /** Last time's numbers, shown faintly in empty boxes. */
  placeholders?: Array<{ weight: string; reps: string }>;
  disabled?: boolean;
  onChange: (sets: LoggedSetDraft[]) => void;
}) {
  const { palette, styles } = useStyles();
  const setAt = (index: number, change: Partial<LoggedSetDraft>) => onChange(sets.map((item, at) => at === index ? { ...item, ...change } : item));
  const last = sets.at(-1);
  return (
    <View style={styles.table}>
      <View style={styles.heads}>
        <Text style={[styles.head, styles.headNumber]} />
        <Text style={styles.head}>{weightLabel}</Text>
        <Text style={styles.head}>Reps</Text>
        <Text style={[styles.head, styles.headTail]}>Warm-up</Text>
      </View>
      {sets.map((set, index) => (
        <View key={index} style={styles.row}>
          <Text style={styles.number}>{index + 1}</Text>
          <TextInput accessibilityLabel={`Set ${index + 1}, ${weightLabel}`} value={set.weight} editable={!disabled} onChangeText={(weight) => setAt(index, { weight })} placeholder={placeholders[index]?.weight} placeholderTextColor={palette.tertiary}
            keyboardType="decimal-pad" inputMode="decimal" returnKeyType="done" selectTextOnFocus style={styles.input} />
          <TextInput accessibilityLabel={`Set ${index + 1}, reps`} value={set.reps} editable={!disabled} onChangeText={(reps) => setAt(index, { reps })} placeholder={placeholders[index]?.reps} placeholderTextColor={palette.tertiary}
            keyboardType="number-pad" inputMode="numeric" returnKeyType="done" selectTextOnFocus style={styles.input} />
          <Pressable accessibilityRole="switch" accessibilityLabel={`Set ${index + 1} is a warm-up`} accessibilityState={{ checked: Boolean(set.isWarmup), disabled }} disabled={disabled} onPress={() => setAt(index, { isWarmup: !set.isWarmup })}
            style={pressableFeedback([styles.toggle, set.isWarmup && styles.toggleOn])}><Text style={[styles.toggleText, set.isWarmup && styles.toggleTextOn]}>{set.isWarmup ? "Yes" : "No"}</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove set ${index + 1}`} accessibilityState={{ disabled: disabled || sets.length === 1 }} disabled={disabled || sets.length === 1}
            onPress={() => onChange(sets.filter((_, at) => at !== index))} style={pressableFeedback([styles.remove, sets.length === 1 && styles.off])}><Trash2 size={18} color={palette.danger} /></Pressable>
        </View>
      ))}
      <Button label="Add a set" disabled={disabled} onPress={() => onChange([...sets, { weight: last?.weight ?? "", reps: last?.reps ?? "", isWarmup: false }])} />
    </View>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  table: { gap: spacing.md },
  heads: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: -spacing.sm },
  head: { flex: 1, color: palette.muted, ...hybridType.footnote, textAlign: "center" },
  headNumber: { flex: 0, width: 20 },
  headTail: { flex: 0, width: 64 + 44 + spacing.sm, textAlign: "left", paddingLeft: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  number: { width: 20, color: palette.muted, ...hybridType.callout, fontWeight: "600", textAlign: "center", fontVariant: ["tabular-nums"] },
  input: { flex: 1, minWidth: 0, minHeight: 48, borderRadius: hybridMetrics.radius, backgroundColor: palette.surface, color: palette.ink, fontSize: 18, fontWeight: "600", textAlign: "center", fontVariant: ["tabular-nums"] },
  toggle: { width: 64, minHeight: 48, borderRadius: hybridMetrics.radius, alignItems: "center", justifyContent: "center", backgroundColor: palette.surface },
  toggleOn: { backgroundColor: palette.accentSoft },
  toggleText: { color: palette.muted, ...hybridType.callout },
  toggleTextOn: { color: palette.accent, fontWeight: "600" },
  remove: { width: 44, minHeight: 48, alignItems: "center", justifyContent: "center" },
  off: { opacity: 0.3 }
}));
