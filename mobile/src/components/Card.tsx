import { ReactNode } from "react";
import { StyleProp, View, ViewStyle } from "react-native";

import { useTheme } from "../theme";

/**
 * A separate object you act on — a proposed order, a suggestion. Not a
 * layout device: sections of a screen are separated by space, not boxes,
 * and cards never nest. One hairline, no shadow.
 */
export function Card({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderWidth: 1,
          borderRadius: theme.radius.lg,
          padding: 16,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
