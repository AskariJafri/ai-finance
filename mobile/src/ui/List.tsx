import { Children, Fragment, isValidElement, ReactNode } from "react";
import { Pressable, StyleProp, View, ViewStyle } from "react-native";

import { useTheme } from "../theme";
import { Icon } from "./Icon";
import { Text } from "./Text";

/**
 * A titled block of a screen. No box: sections are separated by space, with
 * more room above a heading than below it.
 */
export function Section({
  title,
  action,
  onAction,
  children,
  style,
  first,
}: {
  title?: string;
  /** Short trailing link ("See all"). */
  action?: string;
  onAction?: () => void;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Drops the top margin for the first section under a hero. */
  first?: boolean;
}) {
  return (
    <View style={[{ marginTop: first ? 24 : 32 }, style]}>
      {title ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "baseline",
            justifyContent: "space-between",
            paddingHorizontal: 20,
            marginBottom: 6,
          }}
        >
          <Text variant="heading" accessibilityRole="header">
            {title}
          </Text>
          {action && onAction ? (
            <Pressable onPress={onAction} hitSlop={12} accessibilityRole="link">
              <Text variant="body" tone="primary" style={{ fontWeight: "600" }}>
                {action}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/**
 * One row: title, optional subtitle, optional trailing value, chevron when it
 * goes somewhere. 56pt tall with a subtitle, never under 48.
 */
export function ListRow({
  title,
  subtitle,
  value,
  valueTone,
  leading,
  trailing,
  onPress,
  chevron,
  divider = true,
  inset = 20,
  accessibilityLabel,
  destructive,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  value?: ReactNode;
  valueTone?: "default" | "muted" | "positive" | "negative";
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  divider?: boolean;
  inset?: number;
  accessibilityLabel?: string;
  destructive?: boolean;
}) {
  const theme = useTheme();
  const content = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: subtitle ? 58 : 48,
        paddingVertical: 8,
        paddingHorizontal: inset,
      }}
    >
      {leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        {typeof title === "string" ? (
          <Text numberOfLines={2} tone={destructive ? "danger" : "default"}>
            {title}
          </Text>
        ) : (
          title
        )}
        {subtitle ? (
          typeof subtitle === "string" ? (
            <Text variant="label" tone="muted" style={{ marginTop: 1 }}>
              {subtitle}
            </Text>
          ) : (
            subtitle
          )
        ) : null}
      </View>
      {value != null ? (
        typeof value === "string" ? (
          <Text
            tabular
            tone={valueTone ?? (onPress ? "muted" : "default")}
            variant={onPress ? "label" : "body"}
          >
            {value}
          </Text>
        ) : (
          value
        )
      ) : null}
      {trailing}
      {chevron ?? !!onPress ? <Icon name="chevronRight" size={16} color={theme.colors.textFaint} strokeWidth={2} /> : null}
    </View>
  );

  return (
    <View>
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          style={({ pressed }) => ({ backgroundColor: pressed ? theme.colors.surfaceAlt : "transparent" })}
        >
          {content}
        </Pressable>
      ) : (
        content
      )}
      {divider ? (
        <View style={{ height: 1, backgroundColor: theme.colors.border, marginLeft: inset }} />
      ) : null}
    </View>
  );
}

/**
 * An inset grouped list: rows on a raised surface with hairlines between
 * them. For settings-shaped content and menus of destinations.
 */
export function Group({
  children,
  label,
  style,
  dashed,
}: {
  children: ReactNode;
  /** Small caption above the group. */
  label?: string;
  style?: StyleProp<ViewStyle>;
  /** Marks something apart from the rest — the simulated practice account. */
  dashed?: boolean;
}) {
  const theme = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={style}>
      {label ? (
        <Text
          variant="label"
          tone="muted"
          style={{ fontWeight: "600", marginHorizontal: 36, marginTop: 20, marginBottom: 6 }}
        >
          {label}
        </Text>
      ) : null}
      <View
        style={{
          marginHorizontal: 20,
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius.md,
          overflow: "hidden",
          borderWidth: dashed ? 1 : 0,
          borderStyle: dashed ? "dashed" : "solid",
          borderColor: theme.colors.borderStrong,
        }}
      >
        {rows.map((row, i) => (
          <Fragment key={i}>
            {i > 0 ? <View style={{ height: 1, backgroundColor: theme.colors.border, marginLeft: 16 }} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

/** A full-bleed hairline. */
export function Divider({ inset = 0 }: { inset?: number }) {
  const theme = useTheme();
  return <View style={{ height: 1, backgroundColor: theme.colors.border, marginLeft: inset }} />;
}

/** A ListRow sized for a Group: the group draws the hairlines. */
export function GroupRow(props: Parameters<typeof ListRow>[0]) {
  return <ListRow divider={false} inset={16} {...props} />;
}
