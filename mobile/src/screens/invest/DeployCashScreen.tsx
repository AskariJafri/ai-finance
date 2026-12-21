import { useNavigation } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";

import {
  DEPLOY_PLAN_KEY,
  useAcceptDeployPlan,
  useBrokerageConnections,
  useDeployPlan,
  useLastMutation,
  usePortfolio,
} from "../../api/hooks";
import type { DeployPlan, Sizing } from "../../api/types";
import { useTheme } from "../../theme";
import {
  Banner,
  Button,
  Chip,
  Icon,
  ListRow,
  Screen,
  Section,
  Segmented,
  Tag,
  Text,
  TextInput,
} from "../../ui";
import { formatCurrency, formatPercent } from "../../utils/format";

const PRESETS = [500, 1000, 5000] as const;
// Fewer, larger positions is the right default on a small amount: whole
// shares mean a wide split just buys nothing.
const POSITION_CHOICES = ["2", "3", "4", "5"] as const;

/**
 * How the plan was judged. Three states, derived from the verdicts that came
 * back: a scan can get an AI read on some tickers and fall back on others.
 */
function sourceText(source: string): { title: string; body: string } {
  if (source === "ai")
    return { title: "Picked by AI", body: "A rules pass ranked the market, then the AI committee chose from the shortlist." };
  if (source === "mixed")
    return { title: "Partly picked by AI", body: "Some tickers fell back to the rules-based read because the AI didn't answer for them." };
  return { title: "Rules-based picks", body: "The AI couldn't be reached, so these come from the rules-based ranking alone." };
}

/** "Invest cash": an amount becomes a specific list of buys. */
export function DeployCashScreen() {
  const theme = useTheme();
  const navigation = useNavigation<any>();
  const [amount, setAmount] = useState("1000");
  const [positions, setPositions] = useState<(typeof POSITION_CHOICES)[number]>("4");
  const [showPassed, setShowPassed] = useState(false);
  const [sizing, setSizing] = useState<Sizing | null>(null);

  const portfolio = usePortfolio();
  const connections = useBrokerageConnections();
  const startPlan = useDeployPlan();
  // Read from the app-wide cache, not this screen's mutation, so pressing back
  // mid-scan and coming back still shows it working (or its answer).
  const plan = useLastMutation<DeployPlan>(DEPLOY_PLAN_KEY);
  const accept = useAcceptDeployPlan();

  // A linked broker means fractional shares are buyable; whole shares stay the
  // default without one, since that's what can be placed by hand.
  const linked = (connections.data ?? []).length > 0;
  const effectiveSizing: Sizing = sizing ?? (linked ? "dollars" : "shares");

  const availableCash = portfolio.data?.account?.cash ?? 0;
  const parsed = Number(amount.replace(/[^0-9.]/g, "")) || 0;
  const result = plan.data;

  const run = () => {
    if (!(parsed > 0)) return;
    setShowPassed(false);
    startPlan.mutate({ amount: parsed, max_positions: Number(positions), sizing: effectiveSizing });
  };

  const acceptPlan = () => {
    if (!result?.picks.length) return;
    accept.mutate(
      {
        orders: result.picks.map((p) => ({ symbol: p.symbol, qty: p.qty, price: p.price, reason: p.rationale })),
        sizing: result.sizing,
      },
      { onSuccess: () => navigation.navigate("Rebalance") },
    );
  };

  const src = result ? sourceText(result.source) : null;

  return (
    <Screen edgesTop={false}>
      <View style={{ paddingHorizontal: 20, paddingTop: 8, gap: 20 }}>
        <View style={{ gap: 8 }}>
          <Text variant="label" tone="muted">Amount to invest (CAD)</Text>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="1000"
            accessibilityLabel="Amount to invest, in dollars"
            style={{
              borderWidth: 1,
              borderColor: theme.colors.borderStrong,
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radius.md,
              paddingHorizontal: 14,
              minHeight: 52,
              fontSize: 20,
              fontWeight: "700",
            }}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {PRESETS.map((p) => (
              <Chip key={p} label={formatCurrency(p).replace(".00", "")} selected={parsed === p} onPress={() => setAmount(String(p))} />
            ))}
            {availableCash > 0 ? (
              <Chip
                label={`All my cash · ${formatCurrency(availableCash)}`}
                selected={parsed === availableCash}
                onPress={() => setAmount(String(availableCash))}
              />
            ) : null}
          </ScrollView>
        </View>

        <View style={{ gap: 8 }}>
          <Text variant="label" tone="muted">Split across up to</Text>
          <Segmented
            options={POSITION_CHOICES.map((n) => ({ value: n, label: `${n} names` }))}
            value={positions}
            onChange={setPositions}
          />
        </View>

        <View style={{ gap: 8 }}>
          <Text variant="label" tone="muted">Size each buy in</Text>
          <Segmented
            options={[
              { value: "dollars", label: "Dollars" },
              { value: "shares", label: "Whole shares" },
            ]}
            value={effectiveSizing}
            onChange={setSizing}
          />
          <Text variant="caption" tone="muted">
            {effectiveSizing === "dollars"
              ? "Spends the full amount, buying fractions of a share where needed. Wealthsimple and Questrade both allow this."
              : "Whole shares only, so some of the amount stays in cash and pricier names may drop out."}
          </Text>
        </View>

        <View style={{ gap: 8 }}>
          <Button
            title={result ? "Build a new plan" : "Build my plan"}
            variant={result ? "secondary" : "primary"}
            onPress={run}
            disabled={!(parsed > 0) || plan.isPending}
            loading={plan.isPending}
          />
          {plan.error ? (
            <Text variant="label" tone="danger">
              {(plan.error as any)?.response?.data?.detail ?? "Couldn't build a plan. Try again."}
            </Text>
          ) : null}
        </View>
      </View>

      {plan.isPending ? <Working /> : null}

      {result && src ? (
        <>
          <View style={{ paddingHorizontal: 20, marginTop: 24, gap: 10 }}>
            <Banner tone="info" title={src.title}>{src.body}</Banner>
            {result.note ? <Text tone="muted">{result.note}</Text> : null}
          </View>

          <Section title={result.picks.length ? "The plan" : "No buys this time"}>
            {result.picks.map((p, i) => (
              <View
                key={p.symbol}
                style={{
                  paddingHorizontal: 20,
                  paddingVertical: 14,
                  gap: 4,
                  borderBottomWidth: i < result.picks.length - 1 ? 1 : 0,
                  borderBottomColor: theme.colors.border,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Text style={{ fontWeight: "700", fontSize: 17 }}>{p.symbol}</Text>
                  <Tag tone="up">Buy</Tag>
                  <Text tabular style={{ marginLeft: "auto", fontWeight: "700" }}>{formatCurrency(p.est_value)}</Text>
                </View>
                <Text variant="label" tone="muted" tabular>
                  {result.sizing === "dollars"
                    ? `About ${p.qty.toFixed(2)} shares at ${formatCurrency(p.price)}`
                    : `${p.qty} share${p.qty === 1 ? "" : "s"} at ${formatCurrency(p.price)}`}
                  {` · ${formatPercent(p.weight)} of the amount`}
                </Text>
                {p.rationale ? <Text style={{ marginTop: 4 }}>{p.rationale}</Text> : null}
                <Text variant="caption" tone="muted">AI confidence {formatPercent(p.confidence)}</Text>
              </View>
            ))}
            {!result.picks.length ? (
              <Text tone="muted" style={{ paddingHorizontal: 20 }}>
                Nothing cleared the bar for this amount. Try more cash, fewer names, or dollar sizing.
              </Text>
            ) : null}
          </Section>

          <View style={{ paddingHorizontal: 20, marginTop: 16, gap: 8 }}>
            <Totals label="Invested" value={formatCurrency(result.invested)} strong />
            <Totals label="Stays in cash" value={formatCurrency(result.cash_remaining)} />
            <Totals label="Tickers considered" value={String(result.considered)} />
            {result.picks.length ? (
              <Button
                title="Review and approve"
                subtitle="Adds these to your checklist. Nothing goes to the broker yet."
                onPress={acceptPlan}
                loading={accept.isPending}
                style={{ marginTop: 8 }}
              />
            ) : null}
            {accept.error ? (
              <Text variant="label" tone="danger">
                {(accept.error as any)?.response?.data?.detail ?? "Couldn't save the plan. Try again."}
              </Text>
            ) : null}
          </View>

          {result.passed.length ? (
            <View style={{ marginTop: 20 }}>
              <ListRow
                title={`Considered and passed (${result.passed.length})`}
                onPress={() => setShowPassed((s) => !s)}
                chevron={false}
                trailing={
                  <Icon name={showPassed ? "chevronDown" : "chevronRight"} size={18} color={theme.colors.textMuted} />
                }
                accessibilityLabel={`${showPassed ? "Hide" : "Show"} ${result.passed.length} tickers considered and passed`}
                divider={showPassed}
              />
              {showPassed
                ? result.passed.map((p) => (
                    <View key={`${p.symbol}-${p.action}`} style={{ paddingHorizontal: 20, paddingVertical: 8 }}>
                      <Text style={{ fontWeight: "700" }}>
                        {p.symbol} <Text variant="label" tone="muted">{p.action}</Text>
                      </Text>
                      <Text variant="label" tone="muted">{p.reason}</Text>
                    </View>
                  ))
                : null}
            </View>
          ) : null}

          <Text variant="caption" tone="muted" style={{ marginHorizontal: 20, marginTop: 24 }}>
            {result.disclaimer}
          </Text>
        </>
      ) : !plan.isPending ? (
        <Text tone="muted" style={{ paddingHorizontal: 20, marginTop: 24 }}>
          You get a specific list of buys, with the AI's reasoning for every name it picked and every one it passed on.
        </Text>
      ) : null}
    </Screen>
  );
}

function Totals({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <Text tone="muted">{label}</Text>
      <Text tabular style={strong ? { fontWeight: "700" } : undefined}>{value}</Text>
    </View>
  );
}

/** A bare spinner reads as "stuck" over several minutes, so name the stage. */
function Working() {
  const theme = useTheme();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const stage = seconds < 10 ? "Ranking candidates on trend and momentum" : "The AI committee is weighing the shortlist";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 20, marginTop: 24 }}>
      <ActivityIndicator color={theme.colors.primary} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: "700" }}>{stage}</Text>
        <Text variant="label" tone="muted" tabular>
          {Math.floor(seconds / 60)}m {seconds % 60}s so far · usually 2 to 4 minutes. You can leave this screen.
        </Text>
      </View>
    </View>
  );
}
