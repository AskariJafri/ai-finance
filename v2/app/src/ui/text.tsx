import { Text, type TextProps } from "react-native";
import { useTheme, type ColorName } from "@/lib/theme";

const SIZES = { xs: [13, 18], sm: [14, 20], md: [16, 24], lg: [19, 26], xl: [24, 31], xxl: [34, 41], hero: [54, 60] } as const;
const WEIGHTS = { regular: "Nunito_400Regular", semi: "Nunito_600SemiBold", bold: "Nunito_700Bold", heavy: "Nunito_800ExtraBold" } as const;
type Props = TextProps & { size?: keyof typeof SIZES; w?: keyof typeof WEIGHTS; color?: ColorName; h?: 1 | 2 | 3; num?: boolean };

export function Txt({ size = "md", w = "regular", color = "ink", h, num, style, ...rest }: Props) {
  const { c } = useTheme();
  const [fontSize, lineHeight] = SIZES[size];
  return (
    <Text {...(h ? { role: "heading" as const, "aria-level": h } : {})} {...rest}
      style={[{ fontSize, lineHeight, fontFamily: WEIGHTS[w], color: c[color] }, num && { fontVariant: ["tabular-nums"] }, style]} />
  );
}
