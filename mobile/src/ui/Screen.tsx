import { useFocusEffect } from "@react-navigation/native";
import { setStatusBarStyle } from "expo-status-bar";
import { ReactNode, useCallback } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleProp,
  View,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../theme";
import { Text } from "./Text";

/**
 * The shell every screen sits in: safe area, optional large title with
 * trailing actions, one scroll, pull-to-refresh.
 *
 * `hero` puts content in the evergreen field that runs up behind the status
 * bar; the status bar turns light while the screen is focused.
 */
/**
 * On a wide browser window, keep content at a phone-to-tablet measure instead
 * of stretching rows and buttons edge to edge. The hero field still bleeds.
 */
export const CAP: ViewStyle = { width: "100%", maxWidth: 720, alignSelf: "center" };

export function Screen({
  title,
  subtitle,
  actions,
  hero,
  children,
  onRefresh,
  refreshing = false,
  scroll = true,
  footer,
  contentStyle,
  edgesTop = true,
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  hero?: ReactNode;
  children?: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** False for screens that manage their own list (FlatList, chat). */
  scroll?: boolean;
  /** Pinned under the scroll, above the tab bar: a primary action. */
  footer?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  /** False inside a stack whose header already covers the status bar. */
  edgesTop?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  useFocusEffect(
    useCallback(() => {
      if (!hero) return;
      setStatusBarStyle("light");
      return () => setStatusBarStyle(theme.dark ? "light" : "dark");
    }, [hero, theme.dark]),
  );

  const header =
    title || actions ? (
      <View
        style={{
          paddingHorizontal: 20,
          paddingTop: hero ? 0 : 8,
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 12,
        }}
      >
        <View style={{ flex: 1 }}>
          {title ? (
            <Text variant="title" accessibilityRole="header">
              {title}
            </Text>
          ) : null}
          {subtitle ? (
            <Text variant="label" tone="muted" style={{ marginTop: 4 }}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {actions ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginRight: -10 }}>
            {actions}
          </View>
        ) : null}
      </View>
    ) : null;

  const topPad = hero || !edgesTop ? 0 : insets.top;
  const body = (
    <>
      {hero ? (
        <View
          style={{
            backgroundColor: theme.colors.field,
            paddingTop: insets.top + 4,
            paddingBottom: 28,
          }}
        >
          {/* Paints the overscroll above the field in the field's colour, so a
              pull-to-refresh never flashes the stone ground behind it. */}
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: -1000,
              height: 1000,
              backgroundColor: theme.colors.field,
            }}
          />
          <View style={[CAP, { paddingHorizontal: 20 }]}>{hero}</View>
        </View>
      ) : null}
      <View style={CAP}>{header}</View>
      <View style={[CAP, { paddingBottom: 40 }, contentStyle]}>{children}</View>
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background, paddingTop: topPad }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {scroll ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={hero ? theme.colors.fieldText : theme.colors.primary}
                  colors={[theme.colors.primary]}
                />
              ) : undefined
            }
          >
            {body}
          </ScrollView>
        ) : (
          <View style={{ flex: 1 }}>{body}</View>
        )}
        {footer ? (
          <View
            style={{
              backgroundColor: theme.colors.background,
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
              paddingHorizontal: 20,
              paddingTop: 12,
              paddingBottom: 14,
            }}
          >
            {footer}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

/** A 44pt icon button for headers and hero rows. */
export function IconButton({
  children,
  onPress,
  label,
  disabled,
}: {
  children: ReactNode;
  onPress: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
      })}
    >
      {children}
    </Pressable>
  );
}
