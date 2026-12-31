import { Search, X } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { keyboardDismissProps } from "@/utils/keyboard";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { pressableFeedback, touchHitSlop } from "@/utils/touch";

/** The phones' search box. */
export function SearchField({ value, onChange, label, disabled = false }: { value: string; onChange: (value: string) => void; label: string; disabled?: boolean }) {
  const { palette, styles } = useStyles();
  return (
    <View style={styles.field}>
      <Search size={18} color={palette.muted} />
      <TextInput editable={!disabled} accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={label} placeholderTextColor={palette.muted} returnKeyType="search" autoCapitalize="none" autoCorrect={false} style={styles.input} />
      {value ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={touchHitSlop} onPress={() => onChange("")} style={pressableFeedback(styles.clear)}><X size={18} color={palette.muted} /></Pressable> : null}
    </View>
  );
}

/** One filter from a row that scrolls sideways, so it never pushes the results down. */
export function FilterChips<T extends string>({ options, value, onChange, label }: { options: readonly T[]; value: T; onChange: (value: T) => void; label: string }) {
  const { styles } = useStyles();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} {...keyboardDismissProps} accessibilityLabel={label} style={styles.strip} contentContainerStyle={styles.chips}>
      {options.map((option) => {
        const selected = option === value;
        return (
          <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected }} hitSlop={{ top: 6, bottom: 6 }} onPress={() => onChange(option)} style={pressableFeedback([styles.chip, selected && styles.chipOn])}>
            <Text style={[styles.chipText, selected && styles.chipTextOn]}>{option}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  field: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: hybridMetrics.radius, backgroundColor: palette.surface },
  input: { flex: 1, minWidth: 0, minHeight: 48, color: palette.ink, fontSize: 17 },
  clear: { width: 28, height: 44, alignItems: "center", justifyContent: "center" },
  // Runs to the screen's edges, past the page margin.
  strip: { marginHorizontal: -hybridMetrics.margin, flexGrow: 0 },
  chips: { gap: spacing.sm, paddingHorizontal: hybridMetrics.margin },
  chip: { minHeight: 34, justifyContent: "center", paddingHorizontal: 14, borderRadius: 17, backgroundColor: palette.surface },
  chipOn: { backgroundColor: palette.ink },
  chipText: { color: palette.ink, ...hybridType.callout },
  chipTextOn: { color: palette.background, fontWeight: "600" }
}));
