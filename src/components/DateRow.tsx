import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Platform, StyleSheet, View } from "react-native";

import { SheetModal } from "@/components/SheetModal";
import { BottomSheet } from "@/components/BottomSheet";
import { ListRow } from "@/components/GroupedList";
import { dateToIso, formatWeekdayShort, midday, todayIso } from "@/utils/date";
import { useThemePalette } from "@/utils/themedStyles";

/** A grouped-list row that names a day and opens the system calendar. */
export function DateRow({ title = "Date", value, onChange, maximumDate, disabled }: {
  title?: string;
  value: string;
  onChange: (value: string) => void;
  /** The latest day that can be picked, as YYYY-MM-DD. */
  maximumDate?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const palette = useThemePalette();
  const date = midday(value);
  const latest = maximumDate ? midday(maximumDate) : undefined;
  const picker = (
    <DateTimePicker value={Number.isFinite(date.getTime()) ? date : new Date()} mode="date" maximumDate={latest} display={Platform.OS === "ios" ? "inline" : "default"} accentColor={Platform.OS === "ios" ? palette.accent : undefined}
      onChange={(event, picked) => {
        setOpen(false);
        if (event.type === "set" && picked) onChange(dateToIso(picked));
      }} />
  );
  const shown = value === todayIso() ? "Today" : formatWeekdayShort(value);
  return (
    <View>
      <ListRow title={title} value={shown} disabled={disabled} accessibilityLabel={`${title}, ${shown}`} accessibilityHint="Opens a calendar" onPress={() => setOpen(true)} />
      {Platform.OS === "ios" ? (
        <SheetModal visible={open} transparent animationType="none" statusBarTranslucent onRequestClose={() => setOpen(false)}>
          {open ? <BottomSheet title={title} onClose={() => setOpen(false)}><View style={styles.picker}>{picker}</View></BottomSheet> : null}
        </SheetModal>
      ) : open ? picker : null}
    </View>
  );
}

const styles = StyleSheet.create({ picker: { alignItems: "center" } });
