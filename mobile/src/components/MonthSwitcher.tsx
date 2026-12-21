import { Pressable, View } from "react-native";

import { useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Text } from "../ui/Text";
import { formatMonth } from "../utils/format";

/** `‹ July 2026 ›`, bounded by the months that actually have data. */
export function MonthSwitcher({
  months,
  selected,
  onSelect,
}: {
  months: string[]; // ascending "YYYY-MM"
  selected: string;
  onSelect: (month: string) => void;
}) {
  const idx = months.indexOf(selected);
  const prev = idx > 0 ? months[idx - 1] : undefined;
  const next = idx >= 0 ? months[idx + 1] : undefined;

  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Arrow dir="chevronLeft" label="Previous month" target={prev} onSelect={onSelect} />
      <Text variant="heading" accessibilityRole="header" accessibilityLiveRegion="polite">
        {formatMonth(selected)}
      </Text>
      <Arrow dir="chevronRight" label="Next month" target={next} onSelect={onSelect} />
    </View>
  );
}

function Arrow({
  dir,
  label,
  target,
  onSelect,
}: {
  dir: "chevronLeft" | "chevronRight";
  label: string;
  target: string | undefined;
  onSelect: (m: string) => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => target && onSelect(target)}
      disabled={!target}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !target }}
      style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
    >
      <Icon name={dir} size={22} strokeWidth={2.2} color={target ? theme.colors.primary : theme.colors.border} />
    </Pressable>
  );
}
