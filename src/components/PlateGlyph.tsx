import Svg, { Rect } from "react-native-svg";

import { useThemePalette } from "@/utils/themedStyles";

/**
 * The record mark (from the Ledger direction): three 4 × 18 plates with 1.5 pt corners.
 * Ink is the record lift, accent is this session, and a dashed outline is the next target.
 * Same proportions as the loaded plates in LogoMark, drawn at 17 × 18.
 */
export function PlateGlyph({ size = 18, accessibilityLabel }: { size?: number; accessibilityLabel?: string }) {
  const palette = useThemePalette();
  const scale = size / 18;
  return (
    <Svg
      width={17 * scale}
      height={size}
      viewBox="0 0 17 18"
      accessible={Boolean(accessibilityLabel)}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={!accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? "yes" : "no-hide-descendants"}
    >
      <Rect x={0} y={0} width={4} height={18} rx={1.5} fill={palette.ink} />
      <Rect x={6.5} y={0} width={4} height={18} rx={1.5} fill={palette.accent} />
      <Rect x={13.5} y={0.5} width={3} height={17} rx={1.25} fill="none" stroke={palette.tertiary} strokeWidth={1} strokeDasharray="2 1.5" />
    </Svg>
  );
}
