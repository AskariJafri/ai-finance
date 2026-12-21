import { ActivityIndicator, Pressable, StyleProp, View, ViewStyle } from "react-native";

import { useTheme } from "../theme";
import { Text } from "../ui/Text";

/**
 * Primary: the one main action on a screen. Secondary: an outlined
 * alternative. Quiet: a text button. Danger: destructive, outlined in the
 * loss colour so it can never be mistaken for the primary.
 */
export function Button({
  title,
  subtitle,
  onPress,
  loading,
  disabled,
  variant = "primary",
  style,
  accessibilityLabel,
}: {
  title: string;
  /** Second line on a primary action: "Plan ready · 2 trades". */
  subtitle?: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "quiet" | "danger";
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const isDisabled = disabled || loading;
  const bg = variant === "primary" ? c.primary : variant === "quiet" ? "transparent" : c.surface;
  const fg =
    variant === "primary" ? c.primaryText
    : variant === "danger" ? c.danger
    : variant === "quiet" ? c.primary
    : c.text;
  const border =
    variant === "secondary" ? c.borderStrong : variant === "danger" ? c.danger : "transparent";

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}. ${subtitle}` : title)}
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      style={({ pressed }) => [
        {
          minHeight: variant === "quiet" ? 44 : subtitle ? 64 : 52,
          borderRadius: theme.radius.md,
          backgroundColor: bg,
          borderWidth: variant === "secondary" || variant === "danger" ? 1 : 0,
          borderColor: border,
          paddingHorizontal: variant === "quiet" ? 4 : 18,
          alignItems: subtitle ? "stretch" : "center",
          justifyContent: "center",
          opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : subtitle ? (
        <View>
          <Text style={{ color: fg, fontSize: 17, fontWeight: "700" }}>{title}</Text>
          <Text variant="label" style={{ color: variant === "primary" ? c.primaryTextMuted : c.textMuted }}>
            {subtitle}
          </Text>
        </View>
      ) : (
        <Text style={{ color: fg, fontSize: variant === "quiet" ? 15 : 17, fontWeight: variant === "quiet" ? "600" : "700" }}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}
