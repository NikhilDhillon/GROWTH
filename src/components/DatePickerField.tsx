import DateTimePicker from "@react-native-community/datetimepicker";
import { CalendarDays } from "lucide-react-native";
import { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { Body } from "@/components/Text";
import { dateToIso, formatShortDate, midday } from "@/utils/date";
import { hybridMetrics, iron, isIron } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { fastTouchStyle, pressableFeedback, touchHitSlop } from "@/utils/touch";

/**
 * A date button that opens the system picker. On iOS the calendar opens in place, below the
 * button; pass presentation="sheet" where the button sits in a narrow row (between day arrows,
 * say) so the calendar opens full width in a bottom sheet instead. Don't use "sheet" inside a
 * sheet: iOS can't stack the two modals.
 */
export function DatePickerField({ value, onChange, label = "Workout date", maximumDate, presentation = "inline" }: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  /** Latest date that can be picked, as YYYY-MM-DD. */
  maximumDate?: string;
  presentation?: "inline" | "sheet";
}) {
  const { palette, styles } = useStyles();
  const [showPicker, setShowPicker] = useState(false);
  const date = midday(value);
  const latest = maximumDate ? midday(maximumDate) : undefined;
  const maxDate = latest && Number.isFinite(latest.getTime()) ? latest : undefined;

  if (Platform.OS === "web") {
    return (
      <View style={styles.webField}>
        <CalendarDays size={18} color={palette.ink} />
        <input
          aria-label={label}
          style={{ ...webInputStyle, color: palette.ink }}
          type="date"
          value={value}
          max={maximumDate}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      </View>
    );
  }

  const inSheet = presentation === "sheet" && Platform.OS === "ios";
  const picker = (
    <DateTimePicker
      value={Number.isFinite(date.getTime()) ? date : new Date()}
      mode="date"
      maximumDate={maxDate}
      display={Platform.OS === "ios" ? "inline" : "default"}
      accentColor={isIron && Platform.OS === "ios" ? palette.accent : undefined}
      onChange={(event, selectedDate) => {
        if (Platform.OS !== "ios" || inSheet) setShowPicker(false);
        if (event.type === "set" && selectedDate) onChange(dateToIso(selectedDate));
      }}
    />
  );

  return (
    <View style={styles.wrap}>
      <Pressable accessibilityLabel={`Choose ${label.toLowerCase()}`} hitSlop={touchHitSlop} onPress={() => setShowPicker(true)} style={pressableFeedback(styles.button)}>
        <CalendarDays size={18} color={palette.ink} />
        <Body style={styles.buttonText}>{formatShortDate(value)}</Body>
      </Pressable>
      {inSheet ? (
        <Modal visible={showPicker} transparent animationType="none" statusBarTranslucent onRequestClose={() => setShowPicker(false)}>
          <BottomSheet title={label} onClose={() => setShowPicker(false)}>
            <View style={styles.sheetPicker}>{picker}</View>
          </BottomSheet>
        </Modal>
      ) : showPicker ? picker : null}
    </View>
  );
}

const webInputStyle = {
  flex: 1,
  minHeight: 44,
  borderWidth: 0,
  backgroundColor: "transparent",
  fontWeight: "700",
  fontSize: 16,
  outlineStyle: "none"
} as const;

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  wrap: {
    gap: spacing.sm
  },
  sheetPicker: {
    alignItems: "center"
  },
  button: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 8,
    backgroundColor: palette.surface,
    paddingHorizontal: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    ...fastTouchStyle,
    ...iron({ minHeight: 48, borderWidth: 0, borderRadius: hybridMetrics.radius, paddingHorizontal: spacing.lg })
  },
  buttonText: {
    color: palette.ink,
    fontWeight: "800",
    ...iron({ fontSize: 17, fontWeight: "400" as const })
  },
  webField: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 8,
    backgroundColor: palette.surface,
    paddingHorizontal: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    ...fastTouchStyle
  }
}));
