import { Pressable, StyleSheet, View } from "react-native";

import { Body } from "@/components/Text";
import { createThemedStyles } from "@/utils/themedStyles";
import { hybridDarkPalette, hybridType, iron, isIron } from "@/utils/ironTheme";
import type { ThemePalette } from "@/utils/theme";
import { spacing } from "@/utils/theme";
import { pressableFeedback } from "@/utils/touch";

export type SegmentOption<T extends string> = { key: T; label: string; accessibilityLabel?: string };

/**
 * Equal-width segments on one track, so neighbouring selectors share edges and
 * never wrap into ragged rows. "pills" is the quieter chart-range variant.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  variant = "track",
  accessibilityLabel
}: {
  options: Array<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  variant?: "track" | "pills";
  accessibilityLabel?: string;
}) {
  const { styles } = useStyles();
  const pills = variant === "pills";
  return (
    <View accessibilityRole="tablist" accessibilityLabel={accessibilityLabel} style={pills ? styles.pillRow : styles.track}>
      {options.map((option) => {
        const selected = option.key === value;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="tab"
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            accessibilityState={{ selected }}
            hitSlop={isIron ? segmentSlop : undefined}
            onPress={() => onChange(option.key)}
            style={pressableFeedback([pills ? styles.pill : styles.segment, selected && (pills ? styles.pillActive : styles.segmentActive)])}
          >
            <Body numberOfLines={1} {...(isIron ? { maxFontSizeMultiplier: 1.4, adjustsFontSizeToFit: true, minimumFontScale: 0.7 } : {})} style={[pills ? styles.pillText : styles.segmentText, selected && (pills ? styles.pillTextActive : styles.segmentTextActive)]}>{option.label}</Body>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The Hybrid draws segments the native way: a fill-colour track with a card-coloured thumb under
 * the selected one ("7 days · 30 days · 365 days"). Both variants look the same on phones.
 */
/** 36 pt segments that take touches 44 pt tall. */
const segmentSlop = { top: 5, bottom: 5 } as const;
const nativeTrack = (palette: ThemePalette) => iron({ padding: 2, gap: 2, borderRadius: 9, borderWidth: 0, backgroundColor: palette.surfaceAlt, justifyContent: "flex-start" as const });
const nativeItem = iron({ flex: 1, minHeight: 36, borderRadius: 7, paddingHorizontal: spacing.xs });
/** The chosen segment sits above its track, so in dark it is the lighter of the two. */
const raised = (palette: ThemePalette) => palette.background === hybridDarkPalette.background ? "#444444" : palette.surface;
const nativeActive = (palette: ThemePalette) => iron({ backgroundColor: raised(palette), shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 });
const nativeText = (palette: ThemePalette) => iron({ ...hybridType.label, color: palette.ink, fontWeight: "500" as const });

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  track: {
    flexDirection: "row",
    padding: 3,
    gap: 3,
    borderRadius: 12,
    backgroundColor: palette.surfaceAlt,
    borderWidth: 1,
    borderColor: palette.border,
    ...nativeTrack(palette)
  },
  segment: {
    flex: 1,
    minWidth: 0,
    minHeight: 38,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
    ...nativeItem
  },
  segmentActive: {
    backgroundColor: palette.action,
    ...nativeActive(palette)
  },
  segmentText: {
    color: palette.muted,
    fontSize: 14,
    fontWeight: "700",
    ...nativeText(palette)
  },
  segmentTextActive: {
    color: palette.onAction,
    ...iron({ color: palette.ink, fontWeight: "600" as const })
  },
  pillRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.xs,
    ...nativeTrack(palette)
  },
  pill: {
    flex: 1,
    minWidth: 0,
    minHeight: 34,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
    ...nativeItem
  },
  pillActive: {
    backgroundColor: palette.accentSoft,
    ...nativeActive(palette)
  },
  pillText: {
    color: palette.muted,
    fontSize: 13,
    fontWeight: "700",
    ...nativeText(palette)
  },
  pillTextActive: {
    color: palette.ink,
    ...iron({ fontWeight: "600" as const })
  }
}));
