import { useState } from "react";
import { Pressable, View } from "react-native";

import { Explainer } from "../api/types";
import { useTheme } from "../theme";
import { Sheet } from "../ui/Feedback";
import { Icon } from "../ui/Icon";
import { Text } from "../ui/Text";

/** A metric: label, value, one line of context, and "What is this?" behind ⓘ. */
export function MetricTile({
  label,
  value,
  context,
  explainer,
}: {
  label: string;
  value: string;
  context?: string;
  explainer?: Explainer;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <View style={{ flexGrow: 1, flexBasis: "45%", paddingVertical: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Text variant="label" tone="muted">{label}</Text>
        {explainer ? (
          <Pressable
            onPress={() => setOpen(true)}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={`What is ${label}?`}
          >
            <Icon name="info" size={14} color={theme.colors.primary} strokeWidth={2} />
          </Pressable>
        ) : null}
      </View>
      <Text tabular style={{ fontSize: 22, lineHeight: 28, fontWeight: "700", marginTop: 2 }}>
        {value}
      </Text>
      {context ? (
        <Text variant="caption" tone="muted" style={{ marginTop: 2 }}>
          {context}
        </Text>
      ) : null}

      {explainer ? (
        <ExplainerSheet explainer={explainer} visible={open} onClose={() => setOpen(false)} />
      ) : null}
    </View>
  );
}

export function ExplainerSheet({
  explainer,
  visible,
  onClose,
}: {
  explainer: Explainer;
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={explainer.title}>
      <Text style={{ fontWeight: "700" }}>{explainer.short}</Text>
      <Text style={{ marginTop: 10, lineHeight: 23 }}>{explainer.body}</Text>
      <Text variant="label" tone="muted" style={{ marginTop: 12 }}>
        {explainer.caveat}
      </Text>
    </Sheet>
  );
}
