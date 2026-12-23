import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { Platform, useColorScheme } from "react-native";

const light = {
  bg: "#F3F6FB", card: "#FFFFFF", sunk: "#E8EDF6", line: "#D7DFEC", field: "#7C8AA3",
  ink: "#0F172A", soft: "#4A5873", primary: "#1E40AF", onPrimary: "#FFFFFF", tint: "#E3EAFB",
  good: "#047857", goodTint: "#DDF3EA", warn: "#92400E", warnTint: "#FCEFD8", bad: "#B91C1C", badTint: "#FBE4E4",
  chart: "#2F5BD8", chart2: "#C2570C", mute: "#93A1BA", scrim: "rgba(15,23,42,0.45)",
};
export type Palette = typeof light;
export type ColorName = keyof Palette;
const dark: Palette = {
  bg: "#0F172A", card: "#192134", sunk: "#232D45", line: "#2F3B57", field: "#7485A6",
  ink: "#F1F5FB", soft: "#A9B6CE", primary: "#A9C0FF", onPrimary: "#0F172A", tint: "#24335C",
  good: "#5FD6A8", goodTint: "#143A34", warn: "#F3BE6B", warnTint: "#3D2F1B", bad: "#FF9C9C", badTint: "#452430",
  chart: "#6E93F5", chart2: "#D97B2B", mute: "#61708F", scrim: "rgba(0,0,0,0.6)",
};

const vars = (p: Palette) => Object.entries(p).map(([k, v]) => `--${k}:${v}`).join(";");
/** Web uses CSS variables, so prerendered pages show the right theme at first paint. */
export const themeCss = `:root{color-scheme:light;${vars(light)}}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){color-scheme:dark;${vars(dark)}}}
:root[data-theme=dark]{color-scheme:dark;${vars(dark)}}`;
const webPalette = Object.fromEntries(Object.keys(light).map((k) => [k, `var(--${k})`])) as Palette;

export type Mode = "system" | "light" | "dark";
const KEY = "headroom.theme";
type Ctx = { c: Palette; mode: Mode; setMode: (m: Mode) => void; dark: boolean };
const ThemeContext = createContext<Ctx>({ c: light, mode: "system", setMode: () => {}, dark: false });

function apply(mode: Mode) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  if (mode === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = mode;
}

export function ThemeProvider({ children }: PropsWithChildren) {
  const system = useColorScheme();
  const [mode, set] = useState<Mode>("system");
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => { if (v === "light" || v === "dark") { set(v); apply(v); } })
      .catch(() => undefined);
  }, []);
  const isDark = mode === "system" ? system === "dark" : mode === "dark";
  const value = useMemo<Ctx>(() => ({
    c: Platform.OS === "web" ? webPalette : isDark ? dark : light,
    mode, dark: isDark,
    setMode: (m) => { set(m); apply(m); AsyncStorage.setItem(KEY, m).catch(() => undefined); },
  }), [mode, isDark]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
export const useTheme = () => useContext(ThemeContext);
