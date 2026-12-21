import { TextStyle, View } from "react-native";

import { useTheme } from "../theme";
import { formatCurrency, formatSignedCurrency, formatSignedPercent } from "../utils/format";
import { Text } from "./Text";

/**
 * A hero figure: dollars large, cents smaller and quieter.
 * `$48,215.40` reads as "about forty-eight thousand" first.
 */
export function HeroFigure({
  amount,
  currency = "CAD",
  color,
  centsColor,
}: {
  amount: number;
  currency?: string;
  color?: string;
  centsColor?: string;
}) {
  const theme = useTheme();
  const full = formatCurrency(amount, currency);
  const dot = full.lastIndexOf(".");
  const whole = dot > 0 ? full.slice(0, dot) : full;
  const cents = dot > 0 ? full.slice(dot) : "";
  return (
    <Text
      variant="display"
      tabular
      accessibilityLabel={full}
      style={{ color: color ?? theme.colors.text, letterSpacing: -0.4 }}
    >
      {whole}
      <Text style={{ fontSize: 26, lineHeight: 50, fontWeight: "700", color: centsColor ?? theme.colors.textMuted }}>
        {cents}
      </Text>
    </Text>
  );
}

/**
 * A gain or loss: arrow, sign and colour always agree, so a loss can never
 * be painted green, and colour is never the only cue.
 */
export function Change({
  amount,
  pct,
  currency = "CAD",
  placeholder = "—",
  suffix,
  style,
  onField,
}: {
  amount: number | null | undefined;
  /** Fraction: 0.0124 -> "+1.24%". */
  pct?: number | null;
  currency?: string;
  placeholder?: string;
  suffix?: string;
  style?: TextStyle;
  /** Drawn on the evergreen field: uses the field's lighter state colours. */
  onField?: boolean;
}) {
  const theme = useTheme();
  if (amount == null) {
    return (
      <Text tabular style={[{ color: onField ? theme.colors.fieldMuted : theme.colors.textMuted }, style]}>
        {placeholder}
      </Text>
    );
  }
  const up = amount >= 0;
  const color = onField
    ? up ? theme.colors.fieldPositive : theme.colors.fieldNegative
    : up ? theme.colors.positive : theme.colors.negative;
  return (
    <Text tabular style={[{ color }, style]}>
      {up ? "▲ " : "▼ "}
      {formatSignedCurrency(amount, currency)}
      {pct != null ? ` (${formatSignedPercent(pct)})` : ""}
      {suffix ? ` ${suffix}` : ""}
    </Text>
  );
}

/** A thin labelled bar: share of a whole. Used for weights and budgets. */
export function Meter({
  value,
  marker,
  color,
  height = 4,
  accessibilityLabel,
}: {
  /** 0..1 (clamped). */
  value: number;
  /** Optional tick, 0..1 — a target or "today". */
  marker?: number;
  color?: string;
  height?: number;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <View
      accessible={!!accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
      style={{ height: Math.max(height, marker != null ? 18 : height), justifyContent: "center" }}
    >
      <View style={{ height, borderRadius: height / 2, backgroundColor: theme.colors.border }}>
        <View
          style={{
            width: `${v * 100}%`,
            height,
            borderRadius: height / 2,
            backgroundColor: color ?? theme.colors.primary,
          }}
        />
      </View>
      {marker != null ? (
        <View
          style={{
            position: "absolute",
            left: `${Math.max(0, Math.min(1, marker)) * 100}%`,
            top: 0,
            bottom: 0,
            width: 2,
            marginLeft: -1,
            backgroundColor: theme.colors.text,
          }}
        />
      ) : null}
    </View>
  );
}
