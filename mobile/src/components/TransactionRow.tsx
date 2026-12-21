import { Pressable, View } from "react-native";

import { Transaction } from "../api/types";
import { useTheme } from "../theme";
import { Text } from "../ui/Text";
import { formatSigned } from "../utils/format";

/**
 * Merchant on top, category label underneath, amount on the right. No
 * avatar, no colour dot: the category label is the only marker.
 *
 * An uncategorised spend shows "Choose category" in its place, so the fix is
 * where the problem is.
 */
export function TransactionRow({
  txn,
  onPress,
  divider = true,
}: {
  txn: Transaction;
  onPress?: () => void;
  divider?: boolean;
}) {
  const theme = useTheme();
  const isInflow = txn.amount < 0;
  const name = txn.merchant_name ?? txn.name;
  const label = txn.is_transfer ? "Transfer" : txn.category?.name ?? null;
  const needsCategory = !label;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`${name}, ${label ?? "no category"}, ${formatSigned(txn.amount, txn.currency)}${txn.pending ? ", pending" : ""}`}
      accessibilityHint={onPress ? "Change category" : undefined}
      style={({ pressed }) => ({ backgroundColor: pressed ? theme.colors.surfaceAlt : "transparent" })}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          minHeight: 60,
          paddingVertical: 8,
          paddingHorizontal: 20,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1}>{name}</Text>
          {needsCategory ? (
            <View
              style={{
                alignSelf: "flex-start",
                marginTop: 3,
                paddingHorizontal: 10,
                minHeight: 26,
                justifyContent: "center",
                borderRadius: 13,
                borderWidth: 1,
                borderStyle: "dashed",
                borderColor: theme.colors.primary,
              }}
            >
              <Text variant="label" tone="primary" style={{ fontWeight: "600" }}>
                Choose category
              </Text>
            </View>
          ) : (
            <Text variant="label" tone="muted" numberOfLines={1} style={{ marginTop: 1 }}>
              {label}
              {txn.pending ? " · Pending" : ""}
            </Text>
          )}
        </View>
        <Text tabular tone={isInflow ? "positive" : "default"}>
          {formatSigned(txn.amount, txn.currency).replace("-", "−")}
        </Text>
      </View>
      {divider ? <View style={{ height: 1, backgroundColor: theme.colors.border, marginLeft: 20 }} /> : null}
    </Pressable>
  );
}
