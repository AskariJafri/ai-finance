import { forwardRef } from "react";
import {
  Text as RNText,
  TextInput as RNTextInput,
  StyleProp,
  StyleSheet,
  TextInputProps as RNTextInputProps,
  TextProps as RNTextProps,
  TextStyle,
} from "react-native";

import { fontFiles, type, TypeVariant, useTheme } from "../theme";

type Tone = "default" | "muted" | "faint" | "primary" | "positive" | "negative" | "danger";

/**
 * Picks the Nunito file for a style's weight.
 *
 * Each weight is its own font file, and Android will not synthesise bold
 * from a custom family, so `fontWeight: "700"` has to become
 * `fontFamily: "Nunito_700Bold"`. A style that names another family
 * (monospace for an error dump) is left alone.
 */
function withFont(style: StyleProp<TextStyle>): StyleProp<TextStyle> {
  const flat = StyleSheet.flatten(style) ?? {};
  if (flat.fontFamily && !flat.fontFamily.startsWith("Nunito")) return style;
  const raw = String(flat.fontWeight ?? "400");
  const weight =
    raw === "bold" || raw === "900" ? (raw === "900" ? "800" : "700")
    : raw === "normal" || Number(raw) < 400 ? "400"
    : (raw as keyof typeof fontFiles);
  return [style, { fontFamily: fontFiles[weight] ?? fontFiles["400"], fontWeight: "normal" }];
}

export type TextProps = RNTextProps & {
  variant?: TypeVariant;
  tone?: Tone;
  /** Equal-width digits, for anything that is money or a count in a column. */
  tabular?: boolean;
};

/**
 * The app's only Text. Defaults to body size in the theme's text colour, so
 * nothing ever renders black-on-ink in dark mode.
 */
export const Text = forwardRef<RNText, TextProps>(function Text(
  { variant, tone = "default", tabular, style, ...rest },
  ref,
) {
  const theme = useTheme();
  const color =
    tone === "muted" ? theme.colors.textMuted
    : tone === "faint" ? theme.colors.textFaint
    : tone === "primary" ? theme.colors.primary
    : tone === "positive" ? theme.colors.positive
    : tone === "negative" ? theme.colors.negative
    : tone === "danger" ? theme.colors.danger
    : theme.colors.text;
  return (
    <RNText
      ref={ref}
      {...rest}
      style={withFont([
        { color },
        variant ? type[variant] : type.body,
        tabular ? { fontVariant: ["tabular-nums"] } : null,
        style,
      ])}
    />
  );
});

export const TextInput = forwardRef<RNTextInput, RNTextInputProps>(function TextInput(
  { style, placeholderTextColor, ...rest },
  ref,
) {
  const theme = useTheme();
  return (
    <RNTextInput
      ref={ref}
      placeholderTextColor={placeholderTextColor ?? theme.colors.textMuted}
      selectionColor={theme.colors.primary}
      {...rest}
      style={withFont([{ color: theme.colors.text, fontSize: 16 }, style])}
    />
  );
});
