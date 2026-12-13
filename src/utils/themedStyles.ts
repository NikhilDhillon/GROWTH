import { useColorScheme } from "react-native";
import { darkPalette, lightPalette, ThemePalette } from "@/utils/theme";
import { ironDarkPalette, ironLightPalette, isIron } from "@/utils/ironTheme";

// The phone apps get the Iron palettes; web keeps theme.ts exactly as it is.
const LIGHT = isIron ? ironLightPalette : lightPalette;
const DARK = isIron ? ironDarkPalette : darkPalette;

export function useThemePalette(): ThemePalette {
  return useColorScheme() === "dark" ? DARK : LIGHT;
}

/** Both immutable style sets are created once; mounted consumers follow Appearance updates. */
export function createThemedStyles<T>(factory: (palette: ThemePalette) => T) {
  const lightStyles = factory(LIGHT);
  const darkStyles = factory(DARK);
  return function useStyles() {
    const palette = useThemePalette();
    return { palette, styles: palette === DARK ? darkStyles : lightStyles, colorScheme: palette === DARK ? "dark" as const : "light" as const };
  };
}
