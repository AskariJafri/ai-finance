import { useColorScheme } from "react-native";

/**
 * "Evergreen statement" — the app's one visual system.
 *
 * A stone ground, one evergreen field at the top of the top-level screens,
 * and a single green that means "you can tap this". Gains and losses carry a
 * sign and an arrow as well as colour, so colour is never the only signal.
 *
 * The original keys (background, surface, primary…) are kept with their old
 * meanings so every screen picks the palette up without an import change.
 */
export type Theme = {
  dark: boolean;
  colors: {
    /** Screen ground. */
    background: string;
    /** Raised surface: grouped lists, sheets, inputs. */
    surface: string;
    /** Quiet fill: search fields, skeletons, segmented tracks. */
    surfaceAlt: string;
    /** Hairlines and dividers. */
    border: string;
    /** Control outlines (secondary buttons, inputs) — stronger than a hairline. */
    borderStrong: string;
    text: string;
    textMuted: string;
    /** Chevrons and other decoration that must not compete with text. */
    textFaint: string;
    /** The one interactive colour. */
    primary: string;
    /** Text and icons on top of `primary`. */
    primaryText: string;
    /** Secondary text on top of `primary`. */
    primaryTextMuted: string;
    positive: string;
    negative: string;
    danger: string;
    warning: string;
    warningBg: string;
    info: string;
    infoBg: string;
    infoBorder: string;
    /** The evergreen band behind hero figures. */
    field: string;
    fieldText: string;
    fieldMuted: string;
    /** Body sentences on the field. */
    fieldBody: string;
    fieldPositive: string;
    fieldNegative: string;
    /** Tab bar and sticky bottom bars. */
    chrome: string;
    /** Verdict tags (TRIM / ADD / SELL / BUY). */
    downBg: string;
    downText: string;
    upBg: string;
    upText: string;
    /** Practice account — simulated money. */
    simBg: string;
    simText: string;
  };
  spacing: (n: number) => number;
  radius: { sm: number; md: number; lg: number; xl: number };
};

const base = {
  // 4pt grid: spacing(4) = 16. Tight inside a group, wide between sections.
  spacing: (n: number) => n * 4,
  radius: { sm: 8, md: 12, lg: 14, xl: 20 },
};

const light: Theme = {
  dark: false,
  colors: {
    background: "#F4F3EF",
    surface: "#FFFFFF",
    surfaceAlt: "#E9E8E2",
    border: "#DEDDD6",
    borderStrong: "#C9C8C0",
    text: "#15201B",
    textMuted: "#5E6862",
    textFaint: "#8A928C",
    primary: "#1E5B45",
    primaryText: "#FFFFFF",
    primaryTextMuted: "#CFE5D9",
    positive: "#23704A",
    negative: "#A3402F",
    danger: "#A3402F",
    warning: "#6B4E00",
    warningBg: "#F3E7C4",
    info: "#1E5B45",
    infoBg: "#E9F0EC",
    infoBorder: "#C9D9D0",
    field: "#143D30",
    fieldText: "#F1EFE6",
    fieldMuted: "#A9C2B6",
    fieldBody: "#D9E3DC",
    fieldPositive: "#BFE3CD",
    fieldNegative: "#F2B8A8",
    chrome: "#FBFAF7",
    downBg: "#F6E3DD",
    downText: "#8A3324",
    upBg: "#DDEEE4",
    upText: "#1B5A3C",
    simBg: "#F3E7C4",
    simText: "#6B4E00",
  },
  ...base,
};

const dark: Theme = {
  dark: true,
  colors: {
    background: "#0E1412",
    surface: "#18201C",
    surfaceAlt: "#212A25",
    border: "#2A332E",
    borderStrong: "#3A443F",
    text: "#E9EAE4",
    textMuted: "#9BA59F",
    textFaint: "#6F7A74",
    primary: "#7FC4A4",
    primaryText: "#0E1412",
    primaryTextMuted: "#1F4A39",
    positive: "#7CC59A",
    negative: "#E98C78",
    danger: "#E98C78",
    warning: "#E8C877",
    warningBg: "#3A3018",
    info: "#7FC4A4",
    infoBg: "#16251E",
    infoBorder: "#2C4538",
    field: "#17352B",
    fieldText: "#F1EFE6",
    fieldMuted: "#A9C2B6",
    fieldBody: "#D9E3DC",
    fieldPositive: "#BFE3CD",
    fieldNegative: "#F2B8A8",
    chrome: "#121917",
    downBg: "#3A211C",
    downText: "#F2A898",
    upBg: "#1C3328",
    upText: "#9FDDB9",
    simBg: "#3A3018",
    simText: "#E8C877",
  },
  ...base,
};

export function useTheme(): Theme {
  const scheme = useColorScheme();
  return scheme === "dark" ? dark : light;
}

/**
 * Type scale. Nothing below 12. `display` is for hero figures only; screen
 * titles use `title`. Sizes are points and scale with the system text size.
 */
export const type = {
  display: { fontSize: 44, lineHeight: 50, fontWeight: "700" as const },
  title: { fontSize: 30, lineHeight: 36, fontWeight: "700" as const },
  heading: { fontSize: 17, lineHeight: 23, fontWeight: "700" as const },
  body: { fontSize: 15, lineHeight: 21, fontWeight: "400" as const },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: "600" as const },
  label: { fontSize: 13, lineHeight: 18, fontWeight: "400" as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: "400" as const },
};
export type TypeVariant = keyof typeof type;

/** Nunito files by weight. Android cannot synthesise bold from a custom font. */
export const fontFiles = {
  "400": "Nunito_400Regular",
  "500": "Nunito_500Medium",
  "600": "Nunito_600SemiBold",
  "700": "Nunito_700Bold",
  "800": "Nunito_800ExtraBold",
} as const;
