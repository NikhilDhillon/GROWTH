import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { CalendarDate } from "@/domain/types";
import { monthGrid, shiftMonth } from "@/utils/monthGrid";
import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { fastTouchStyle, pressableFeedback, touchHitSlop } from "@/utils/touch";

const initials = ["M", "T", "W", "T", "F", "S", "S"];

const monthName = (month: string) => new Date(`${month}-01T12:00:00Z`).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
const spoken = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { month: "long", day: "numeric", timeZone: "UTC" });

/**
 * History's month card (Hybrid): trained days filled with the accent, a dot under days with a new
 * best, a ring on the chosen day. Future days are muted; chevrons move a month, never past this one.
 */
export function MonthCalendar({ month, today, trained, records, selected, summary, onSelect, onMonth }: {
  month: string;
  today: CalendarDate;
  trained: ReadonlySet<string>;
  records: ReadonlySet<string>;
  selected: string | null;
  summary: string;
  onSelect: (date: CalendarDate | null) => void;
  onMonth: (month: string) => void;
}) {
  const { palette, styles } = useStyles();
  const days = monthGrid(month);
  const weeks = Array.from({ length: Math.ceil(days.length / 7) }, (_, row) => Array.from({ length: 7 }, (_, column) => days[row * 7 + column] ?? null));
  const atLatest = month >= today.slice(0, 7);
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous month" hitSlop={touchHitSlop} onPress={() => onMonth(shiftMonth(month, -1))} style={pressableFeedback(styles.arrow)}>
          <ChevronLeft size={20} color={palette.accent} strokeWidth={2.4} />
        </Pressable>
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={styles.month}>{monthName(month)}</Text>
          <Text style={styles.summary}>{summary}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" accessibilityState={{ disabled: atLatest }} disabled={atLatest} hitSlop={touchHitSlop}
          onPress={() => onMonth(shiftMonth(month, 1))} style={pressableFeedback([styles.arrow, atLatest && styles.hidden])}>
          <ChevronRight size={20} color={palette.accent} strokeWidth={2.4} />
        </Pressable>
      </View>
      <View style={styles.week}>
        {initials.map((letter, index) => <Text key={`h${index}`} style={styles.weekday} importantForAccessibility="no">{letter}</Text>)}
      </View>
      {/* One row per week: seven rounded percentages can overflow a narrow phone and wrap a day. */}
      <View>
        {weeks.map((week, row) => <View key={`w${row}`} style={styles.week}>{week.map((date, index) => {
          if (!date) return <View key={`e${index}`} style={styles.cell} />;
          const didTrain = trained.has(date);
          const record = records.has(date);
          const future = date > today;
          const chosen = selected === date;
          return (
            <View key={date} style={styles.cell}>
              <Pressable accessibilityRole="button" disabled={future}
                accessibilityLabel={`${spoken(date)}${didTrain ? ", trained" : ""}${record ? ", record" : ""}${date === today ? ", today" : ""}`}
                accessibilityState={{ selected: chosen, disabled: future }}
                onPress={() => onSelect(chosen ? null : date)}
                style={pressableFeedback(styles.dayTouch)}>
                <View style={[styles.day, didTrain && styles.trained, date === today && !didTrain && styles.today, chosen && styles.chosen]}>
                  <Text maxFontSizeMultiplier={1.3} style={[styles.dayText, didTrain && styles.trainedText, future && styles.futureText]}>{Number(date.slice(8))}</Text>
                  {record ? <View style={[styles.dot, { backgroundColor: didTrain ? palette.onAction : palette.accent }]} /> : null}
                </View>
              </Pressable>
            </View>
          );
        })}</View>)}
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  card: { backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, padding: spacing.sm, gap: spacing.sm },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  headerText: { flex: 1, minWidth: 0, gap: 1 },
  arrow: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", ...fastTouchStyle },
  hidden: { opacity: 0 },
  month: { color: palette.ink, ...hybridType.headline },
  summary: { color: palette.muted, ...hybridType.footnote, fontVariant: ["tabular-nums"] },
  week: { flexDirection: "row" },
  weekday: { flex: 1, textAlign: "center", color: palette.muted, fontSize: 12, lineHeight: 16, fontWeight: "600", paddingBottom: 4 },
  cell: { flex: 1, alignItems: "center", paddingVertical: 2 },
  // A circle inside a cell-wide, 44 pt touch area.
  dayTouch: { width: "100%", height: 42, alignItems: "center", justifyContent: "center", ...fastTouchStyle },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", ...fastTouchStyle },
  trained: { backgroundColor: palette.accent },
  today: { borderWidth: 1.5, borderColor: palette.accent },
  chosen: { borderWidth: 2, borderColor: palette.ink },
  dayText: { color: palette.ink, fontSize: 15, fontVariant: ["tabular-nums"] },
  trainedText: { color: palette.onAction, fontWeight: "700" },
  futureText: { color: palette.tertiary },
  dot: { position: "absolute", bottom: 3, width: 4, height: 4, borderRadius: 2 }
}));
