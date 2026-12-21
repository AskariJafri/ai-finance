import { useState } from "react";
import { View } from "react-native";

import { ProposedOrder } from "../api/types";
import { useTheme } from "../theme";
import { Sheet, Tag } from "../ui/Feedback";
import { Text, TextInput } from "../ui/Text";
import { formatCurrency } from "../utils/format";
import { Button } from "./Button";
import { Card } from "./Card";

/**
 * A proposed trade. Two ways to settle it:
 *
 * * **Manual**: the user places it at their own broker and taps "I placed
 *   this", which records the fill. Always available.
 * * **Live**: with a trade-enabled brokerage link, "Place at broker" submits
 *   the real order. It sits behind its own confirmation because it spends
 *   real money, and never happens without that explicit tap.
 */
export function ProposedOrderCard({
  order,
  onExecuted,
  onReject,
  onApprove,
  onRefresh,
  canTrade = false,
  brokerName,
  busy,
}: {
  order: ProposedOrder;
  onExecuted: (id: string, fillPrice?: number) => void;
  onReject: (id: string) => void;
  onApprove?: (id: string) => void;
  onRefresh?: (id: string) => void;
  canTrade?: boolean;
  brokerName?: string | null;
  busy: boolean;
}) {
  const theme = useTheme();
  const [confirming, setConfirming] = useState(false);
  const [confirmingLive, setConfirmingLive] = useState(false);
  const [price, setPrice] = useState("");
  const isBuy = order.side === "buy";
  const open = order.status === "proposed";
  // A notional order carries no share quantity, and SnapTrade cannot route
  // one, so dollar-sized orders stay manual even with live trading on.
  const live = canTrade && onApprove != null && order.qty != null;
  const pending = order.status === "submitted";

  // Dollar-sized: the amount is the instruction, and the share count it buys
  // is whatever the price is when it's placed.
  const what =
    order.qty != null
      ? `${order.qty} share${order.qty === 1 ? "" : "s"} of ${order.symbol}`
      : order.notional != null
        ? `${formatCurrency(order.notional)} of ${order.symbol}`
        : order.symbol;

  const statusText =
    order.status === "filled"
      ? "Done"
      : order.status === "submitted"
        ? "Sent to broker, waiting for a fill"
        : order.status === "rejected"
          ? "Skipped"
          : order.status.charAt(0).toUpperCase() + order.status.slice(1);

  return (
    <Card style={{ gap: 6, opacity: open || pending ? 1 : 0.75 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Tag tone={isBuy ? "up" : "down"}>{isBuy ? "Buy" : "Sell"}</Tag>
        <Text style={{ fontWeight: "700", fontSize: 17, flex: 1 }}>{order.symbol}</Text>
        <Text tabular style={{ fontWeight: "700" }}>{formatCurrency(order.est_value)}</Text>
      </View>
      <Text tabular>{what}</Text>
      {order.reason ? <Text variant="label" tone="muted">{order.reason}</Text> : null}

      {open ? (
        <View style={{ gap: 4, marginTop: 6 }}>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button
              title={live ? "Place at broker" : "I placed this"}
              onPress={() => (live ? setConfirmingLive(true) : setConfirming(true))}
              disabled={busy}
              style={{ flex: 1 }}
            />
            <Button title="Skip" variant="secondary" onPress={() => onReject(order.id)} disabled={busy} style={{ flex: 1 }} />
          </View>
          {live ? (
            // The user may still trade outside the app.
            <Button title="I placed it myself" variant="quiet" onPress={() => setConfirming(true)} disabled={busy} />
          ) : null}
        </View>
      ) : (
        <View style={{ gap: 8, marginTop: 2 }}>
          <Text variant="label" tone="muted">
            {statusText}
            {order.status_detail ? `. ${order.status_detail}` : ""}
          </Text>
          {pending && onRefresh ? (
            <Button title="Check status" variant="secondary" onPress={() => onRefresh(order.id)} disabled={busy} />
          ) : null}
        </View>
      )}

      <Sheet visible={confirmingLive} onClose={() => setConfirmingLive(false)} title="Place this order for real?">
        {/* Restate the order in full: this is the last screen before real money moves. */}
        <View
          style={{
            borderWidth: 1,
            borderColor: theme.colors.borderStrong,
            borderRadius: theme.radius.md,
            padding: 14,
            gap: 2,
          }}
        >
          <Text style={{ fontWeight: "700", fontSize: 17 }}>
            {isBuy ? "Buy" : "Sell"} {what}
          </Text>
          <Text tone="muted" tabular>About {formatCurrency(order.est_value)}</Text>
        </View>
        <Text tone="muted" style={{ marginTop: 12 }}>
          This sends a real order to {brokerName ?? "your linked brokerage account"} and uses real money. The final
          price can differ from the estimate.
        </Text>
        <View style={{ gap: 10, marginTop: 16 }}>
          <Button
            title={`${isBuy ? "Buy" : "Sell"} ${order.symbol} now`}
            variant="danger"
            loading={busy}
            onPress={() => {
              onApprove?.(order.id);
              setConfirmingLive(false);
            }}
          />
          <Button title="Cancel" variant="secondary" onPress={() => setConfirmingLive(false)} />
        </View>
      </Sheet>

      <Sheet visible={confirming} onClose={() => setConfirming(false)} title="Placed at your broker?">
        <Text tone="muted">
          Confirm you {isBuy ? "bought" : "sold"} {what}. Your holdings update to match.
        </Text>
        <Text variant="label" tone="muted" style={{ marginTop: 16 }}>
          Price per share you got (optional)
        </Text>
        <TextInput
          value={price}
          onChangeText={setPrice}
          keyboardType="decimal-pad"
          placeholder="Leave blank to use the latest close"
          accessibilityLabel="Fill price per share"
          style={{
            marginTop: 6,
            borderWidth: 1,
            borderColor: theme.colors.borderStrong,
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radius.md,
            paddingHorizontal: 14,
            minHeight: 48,
          }}
        />
        <Button
          title="Update my holdings"
          loading={busy}
          onPress={() => {
            const p = Number(price);
            onExecuted(order.id, p > 0 ? p : undefined);
            setConfirming(false);
            setPrice("");
          }}
          style={{ marginTop: 16 }}
        />
      </Sheet>
    </Card>
  );
}
