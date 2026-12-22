import { ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleProp, View, ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../theme";
import { Button } from "../components/Button";
import { Icon, IconName } from "./Icon";
import { Text } from "./Text";

/**
 * A notice inside a screen: what happened, and a way forward. Full border
 * and tint, never a stripe down one side.
 */
export function Banner({
  tone = "info",
  title,
  children,
  action,
  onAction,
  style,
}: {
  tone?: "info" | "warning" | "error";
  title?: string;
  children?: ReactNode;
  action?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const palette =
    tone === "warning" ? { bg: c.warningBg, border: c.warningBg, fg: c.warning, icon: "alert" as IconName }
    : tone === "error" ? { bg: c.downBg, border: c.downBg, fg: c.downText, icon: "alert" as IconName }
    : { bg: c.infoBg, border: c.infoBorder, fg: c.info, icon: "info" as IconName };
  return (
    <View
      accessibilityRole={tone === "error" ? "alert" : undefined}
      style={[
        {
          flexDirection: "row",
          gap: 10,
          padding: 14,
          borderRadius: theme.radius.md,
          borderWidth: 1,
          borderColor: palette.border,
          backgroundColor: palette.bg,
        },
        style,
      ]}
    >
      <View style={{ marginTop: 1 }}>
        <Icon name={palette.icon} size={18} color={palette.fg} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        {title ? (
          <Text style={{ fontWeight: "700", color: tone === "info" ? c.text : palette.fg }}>{title}</Text>
        ) : null}
        {typeof children === "string" ? (
          <Text variant="label" style={{ color: tone === "info" ? c.text : palette.fg, fontSize: 14, lineHeight: 20 }}>
            {children}
          </Text>
        ) : (
          children
        )}
        {action && onAction ? (
          <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button" style={{ marginTop: 4, alignSelf: "flex-start", minHeight: 32, justifyContent: "center" }}>
            <Text style={{ fontWeight: "700", color: tone === "info" ? c.primary : palette.fg }}>{action}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Nothing here yet — and what to do about it. Every empty state carries an
 * action, so it is never a dead end.
 */
export function EmptyState({
  title,
  body,
  action,
  onAction,
  secondary,
  onSecondary,
  style,
}: {
  title: string;
  body?: string;
  action?: string;
  onAction?: () => void;
  secondary?: string;
  onSecondary?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ paddingHorizontal: 20, paddingVertical: 24, gap: 8 }, style]}>
      <Text variant="heading">{title}</Text>
      {body ? <Text tone="muted">{body}</Text> : null}
      {action && onAction ? <Button title={action} onPress={onAction} style={{ marginTop: 8 }} /> : null}
      {secondary && onSecondary ? (
        <Button title={secondary} variant="secondary" onPress={onSecondary} />
      ) : null}
    </View>
  );
}

/** A failed load, with a retry. */
export function ErrorState({
  message = "Couldn't reach the server.",
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <EmptyState
      title="Something went wrong"
      body={`${message} Check your connection and try again.`}
      action={onRetry ? "Try again" : undefined}
      onAction={onRetry}
    />
  );
}

/** Grey blocks in the shape of what's loading. Content lands where they sit. */
export function Skeleton({
  lines = 3,
  style,
}: {
  lines?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <View
      style={[{ paddingHorizontal: 20, gap: 14 }, style]}
      accessibilityLabel="Loading"
      accessibilityRole="progressbar"
    >
      {Array.from({ length: lines }).map((_, i) => (
        <View key={i} style={{ gap: 6 }}>
          <View style={{ height: 14, width: i % 2 ? "55%" : "75%", borderRadius: 7, backgroundColor: theme.colors.surfaceAlt }} />
          <View style={{ height: 12, width: "35%", borderRadius: 6, backgroundColor: theme.colors.surfaceAlt }} />
        </View>
      ))}
    </View>
  );
}

/**
 * A bottom sheet for a focused, dismissible sub-task: an explainer, a
 * picker, a short form. Tap outside or Close to dismiss.
 */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  maxHeight = "85%",
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  maxHeight?: number | `${number}%`;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(8,14,11,0.5)" }}
          onPress={onClose}
          accessibilityLabel="Close"
        />
        <View
          accessibilityViewIsModal
          style={{
            maxHeight,
            backgroundColor: theme.colors.background,
            borderTopLeftRadius: theme.radius.xl,
            borderTopRightRadius: theme.radius.xl,
            paddingBottom: insets.bottom + 12,
            shadowColor: "#000",
            shadowOpacity: 0.18,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: -6 },
            elevation: 12,
          }}
        >
          <View style={{ alignItems: "center", paddingTop: 8 }}>
            <View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: theme.colors.borderStrong }} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 20, paddingRight: 8, paddingTop: 4 }}>
            <Text variant="heading" style={{ flex: 1 }} accessibilityRole="header">
              {title ?? ""}
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="close" size={20} color={theme.colors.textMuted} strokeWidth={2} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** A small label with a tint: verdicts, "Simulated money", "Transfer". */
export function Tag({
  children,
  tone = "neutral",
}: {
  children: string;
  tone?: "neutral" | "up" | "down" | "sim" | "info";
}) {
  const theme = useTheme();
  const c = theme.colors;
  const [bg, fg] =
    tone === "up" ? [c.upBg, c.upText]
    : tone === "down" ? [c.downBg, c.downText]
    : tone === "sim" ? [c.simBg, c.simText]
    : tone === "info" ? [c.infoBg, c.info]
    : [c.surfaceAlt, c.textMuted];
  return (
    <View style={{ alignSelf: "flex-start", backgroundColor: bg, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
      <Text variant="caption" style={{ color: fg, fontWeight: "700" }}>
        {children}
      </Text>
    </View>
  );
}

/**
 * Two to four mutually exclusive options. Replaces the hand-rolled pill rows
 * each screen used to draw.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      style={[
        { flexDirection: "row", backgroundColor: theme.colors.surfaceAlt, borderRadius: 10, padding: 3 },
        style,
      ]}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            // One choice from a set: a radio, not a tab.
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={{
              flex: 1,
              minHeight: 40,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 8,
              borderWidth: 1,
              // In dark mode "surface" is darker than the track and reads as
              // pressed-in; lift the selection instead, in both themes.
              borderColor: on ? theme.colors.borderStrong : "transparent",
              backgroundColor: on ? (theme.dark ? theme.colors.borderStrong : theme.colors.surface) : "transparent",
            }}
          >
            <Text variant="label" style={{ fontWeight: on ? "700" : "500", color: on ? theme.colors.text : theme.colors.textMuted }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A filter chip: toggles on/off. */
export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => ({
        minHeight: 36,
        paddingHorizontal: 14,
        borderRadius: 18,
        justifyContent: "center",
        borderWidth: 1,
        borderColor: selected ? theme.colors.text : theme.colors.border,
        backgroundColor: selected ? theme.colors.text : theme.colors.surface,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text variant="label" style={{ fontSize: 14, color: selected ? theme.colors.background : theme.colors.text, fontWeight: selected ? "600" : "400" }}>
        {label}
      </Text>
    </Pressable>
  );
}
