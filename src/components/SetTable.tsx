import { Check } from "lucide-react-native";
import { Pressable, StyleSheet, Text, useWindowDimensions, View, PixelRatio } from "react-native";

import { PlateGlyph } from "@/components/PlateGlyph";
import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { pressableFeedback } from "@/utils/touch";

export type SetTableStatus = "done" | "now" | "pending";
/** "best" draws the plate glyph; otherwise a short note such as "= last", "+1", "−2" or "warm-up". */
export type SetTableVersus = { kind: "best" } | { kind: "text"; text: string; tone?: "accent" | "muted" } | null;
export type SetTableRow = {
  key: string;
  /** "W", "1", "2"… */
  label: string;
  /** "215 × 8" */
  value: string;
  versus: SetTableVersus;
  status: SetTableStatus;
  /** What VoiceOver reads: "Set 2, 215 pounds, 7 reps, previous 210 by 7". */
  spoken: string;
  onPress?: () => void;
};

/**
 * The logger's sets: label | weight × reps | vs last | status, in 28 | flexible | 84 | 36 columns
 * and 46 pt rows. The current set is tinted and says NOW. At accessibility text sizes each row
 * stacks so nothing truncates.
 */
export function SetTable({ rows }: { rows: SetTableRow[] }) {
  const { styles } = useStyles();
  const stacked = PixelRatio.getFontScale() >= 1.6;
  useWindowDimensions(); // re-render when the text size changes
  return (
    <View style={styles.card}>
      {rows.map((row, index) => <Row key={row.key} row={row} first={index === 0} stacked={stacked} />)}
    </View>
  );
}

function Row({ row, first, stacked }: { row: SetTableRow; first: boolean; stacked: boolean }) {
  const { palette, styles } = useStyles();
  const pending = row.status === "pending";
  const versus = row.versus?.kind === "best"
    ? <View style={styles.versusBest}><PlateGlyph size={16} /><Text maxFontSizeMultiplier={1.4} style={[styles.versusText, { color: palette.accent }]}>Record</Text></View>
    : row.versus ? <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[styles.versusText, { color: row.versus.tone === "accent" ? palette.accent : palette.muted }]}>{row.versus.text}</Text> : null;
  const status = row.status === "done"
    ? <View style={styles.check}><Check size={14} color={palette.onAction} strokeWidth={3.2} /></View>
    : row.status === "now" ? <Text maxFontSizeMultiplier={1.3} style={styles.now}>NOW</Text>
    : <View style={styles.ring} />;
  const body = stacked ? (
    <View style={styles.stack}>
      <View style={styles.stackTop}><Text maxFontSizeMultiplier={1.4} style={[styles.label, pending && styles.faint]}>{row.label}</Text>{status}</View>
      <Text maxFontSizeMultiplier={1.4} style={[styles.value, pending && styles.faint]}>{row.value}</Text>
      {versus}
    </View>
  ) : (
    <>
      <Text maxFontSizeMultiplier={1.4} style={[styles.label, pending && styles.faint]}>{row.label}</Text>
      <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[styles.value, pending && styles.faint]}>{row.value}</Text>
      <View style={styles.versus}>{versus}</View>
      <View style={styles.status}>{status}</View>
    </>
  );
  const rowStyle = [styles.row, !first && styles.divided, row.status === "now" && styles.current];
  if (row.onPress) {
    return <Pressable accessibilityRole="button" accessibilityLabel={row.spoken} accessibilityHint="Corrects this set" onPress={row.onPress} style={pressableFeedback(rowStyle)}>{body}</Pressable>;
  }
  return <View accessible accessibilityLabel={row.spoken} style={rowStyle}>{body}</View>;
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  card: { marginHorizontal: hybridMetrics.margin, backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, overflow: "hidden" },
  row: { minHeight: 46, flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.lg, gap: spacing.sm },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border },
  current: { backgroundColor: palette.accentSoft },
  label: { width: 28, color: palette.muted, ...hybridType.headline, fontVariant: ["tabular-nums"] },
  value: { flex: 1, minWidth: 0, color: palette.ink, ...hybridType.setValue },
  faint: { color: palette.tertiary },
  versus: { width: 84, alignItems: "flex-end" },
  versusBest: { flexDirection: "row", alignItems: "center", gap: 4 },
  versusText: { ...hybridType.footnote, fontWeight: "600", fontVariant: ["tabular-nums"] },
  status: { width: 36, alignItems: "flex-end" },
  check: { width: 22, height: 22, borderRadius: 11, backgroundColor: palette.accent, alignItems: "center", justifyContent: "center" },
  ring: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: palette.tertiary },
  now: { color: palette.accent, ...hybridType.overline, fontSize: 11 },
  stack: { flex: 1, paddingVertical: spacing.sm, gap: 2 },
  stackTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }
}));
