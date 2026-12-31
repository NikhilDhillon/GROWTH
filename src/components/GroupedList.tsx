import { Check, ChevronRight } from "lucide-react-native";
import { Children, Fragment, isValidElement, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type AccessibilityState, type StyleProp, type ViewStyle } from "react-native";

import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { pressableFeedback } from "@/utils/touch";

/** A white (or card-coloured) inset card whose rows are split by 0.5 pt separators inset 16 pt. */
export function GroupedList({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { styles } = useStyles();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[styles.card, style]}>
      {rows.map((row, index) => (
        <Fragment key={row.key ?? index}>
          {index > 0 ? <View style={styles.separator} /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

/** A grouped-list row: optional leading mark, a title over a subtitle, a trailing value or verdict, and a chevron when it opens something. */
export function ListRow({ title, subtitle, leading, trailing, value, valueTone = "muted", tone = "ink", disabled, onPress, accessibilityLabel, accessibilityHint, accessibilityState, accessibilityRole = "button", chevron }: {
  title: string;
  subtitle?: string | null;
  leading?: ReactNode;
  trailing?: ReactNode;
  value?: string | null;
  valueTone?: "muted" | "accent" | "ink";
  /** The title's colour: accent for an action row ("Add a set"), danger for a destructive one. */
  tone?: "ink" | "accent" | "danger";
  disabled?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
  accessibilityRole?: "button" | "radio" | "checkbox" | "switch";
  chevron?: boolean;
}) {
  const { palette, styles } = useStyles();
  const valueColor = valueTone === "accent" ? palette.accent : valueTone === "ink" ? palette.ink : palette.muted;
  const content = (
    <>
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <View style={styles.text}>
        <Text numberOfLines={3} style={[styles.title, tone !== "ink" && { color: tone === "accent" ? palette.accent : palette.danger }]}>{title}</Text>
        {subtitle ? <Text numberOfLines={3} style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {value ? <Text numberOfLines={1} style={[styles.value, { color: valueColor }]}>{value}</Text> : null}
      {trailing}
      {(chevron ?? (Boolean(onPress) && tone === "ink")) ? <ChevronRight size={18} color={palette.tertiary} strokeWidth={2.4} /> : null}
    </>
  );
  const label = accessibilityLabel ?? [title, subtitle, value].filter(Boolean).join(", ");
  if (!onPress) return <View accessible accessibilityLabel={label} style={styles.row}>{content}</View>;
  return (
    <Pressable accessibilityRole={accessibilityRole} accessibilityLabel={label} accessibilityHint={accessibilityHint} accessibilityState={{ disabled, ...accessibilityState }} disabled={disabled} onPress={onPress} style={pressableFeedback([styles.row, disabled && styles.disabled], { backgroundColor: palette.surfaceAlt })}>
      {content}
    </Pressable>
  );
}

/** One choice from a few: each row says what it means, and the chosen one is ticked. */
export function ChoiceList<T extends string | number>({ label, options, value, onChange, disabled }: {
  label: string;
  options: ReadonlyArray<{ key: T; label: string; detail?: string }>;
  value: T;
  onChange: (key: T) => void;
  disabled?: boolean;
}) {
  const { palette } = useStyles();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <GroupedList>
        {options.map((option) => <ListRow key={option.key} title={option.label} subtitle={option.detail} accessibilityRole="radio" accessibilityState={{ checked: option.key === value }} chevron={false} disabled={disabled}
          trailing={option.key === value ? <Check size={20} color={palette.accent} strokeWidth={2.6} /> : null} onPress={() => { if (option.key !== value) onChange(option.key); }} />)}
      </GroupedList>
    </View>
  );
}

/** A setting changed in place: its name on the left, the control on the right (or under it when it needs the width). */
export function ControlRow({ title, subtitle, stacked, children }: { title: string; subtitle?: string | null; stacked?: boolean; children: ReactNode }) {
  const { styles } = useStyles();
  return (
    <View style={[styles.row, stacked && styles.stackedRow]}>
      <View style={stacked ? styles.stackedText : styles.text}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      <View style={stacked ? styles.stackedControl : styles.control}>{children}</View>
    </View>
  );
}

/** A section head above a grouped list, with an optional accent action on the right ("See all", "Edit split"). */
export function SectionHeader({ title, action, onAction, actionLabel }: { title: string; action?: string; onAction?: () => void; actionLabel?: string }) {
  const { styles } = useStyles();
  return (
    <View style={styles.sectionHeader}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? (
        <Pressable accessibilityRole="button" accessibilityLabel={actionLabel ?? action} hitSlop={10} onPress={onAction} style={pressableFeedback(styles.sectionAction)}>
          <Text style={styles.sectionActionText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A heading, its list and its small print, kept together. */
export function Section({ children }: { children: ReactNode }) {
  const { styles } = useStyles();
  return <View style={styles.section}>{children}</View>;
}

/** The small print under a grouped list. */
export function SectionFooter({ children }: { children: ReactNode }) {
  const { styles } = useStyles();
  return <Text style={styles.sectionFooter}>{children}</Text>;
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  card: { backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, overflow: "hidden" },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: hybridMetrics.separatorInset, backgroundColor: palette.border },
  disabled: { opacity: 0.45 },
  row: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 11 },
  stackedRow: { flexDirection: "column", alignItems: "stretch", gap: spacing.sm },
  stackedText: { gap: 2 },
  stackedControl: { alignSelf: "stretch" },
  control: { minWidth: 132 },
  leading: { alignItems: "center", justifyContent: "center" },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: palette.ink, ...hybridType.body },
  subtitle: { color: palette.muted, ...hybridType.footnote, fontVariant: ["tabular-nums"] },
  value: { ...hybridType.callout, fontWeight: "600", fontVariant: ["tabular-nums"], maxWidth: "45%" },
  sectionHeader: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: spacing.md, paddingHorizontal: 4, marginTop: spacing.sm, marginBottom: -spacing.sm },
  section: { gap: spacing.lg },
  sectionTitle: { color: palette.ink, ...hybridType.title2, fontSize: 20, lineHeight: 25 },
  sectionAction: { minHeight: 32, justifyContent: "center" },
  sectionFooter: { color: palette.muted, ...hybridType.footnote, paddingHorizontal: spacing.lg, marginTop: -spacing.sm },
  sectionActionText: { color: palette.accent, ...hybridType.body }
}));
