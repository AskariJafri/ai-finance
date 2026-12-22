import { useNavigation } from "@react-navigation/native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, ScrollView, View } from "react-native";

import {
  useAcceptActionPlan,
  useActionRunStarting,
  useBrokerageConnections,
  useLatestActionRun,
  usePortfolio,
  useStartActionRun,
} from "../../api/hooks";
import type { ActionHold, FactorPlan, PortfolioAction, Sizing } from "../../api/types";
import { InvestAiCard } from "../../components/InvestAiCard";
import { useTheme } from "../../theme";
import {
  Banner,
  Button,
  Chip,
  EmptyState,
  Screen,
  Section,
  Segmented,
  Tag,
  Text,
  TextInput,
} from "../../ui";
import { formatCurrency, formatPercent } from "../../utils/format";

const PRESETS = [0, 100, 500, 1000] as const;

/**
 * "What should I do?" — the AI's sell-and-buy plan.
 *
 * The plan is built on the server and survives leaving this screen, so the
 * screen just shows the latest run. When there is one, it leads; the
 * question that produced it sits below, ready to ask again.
 */
export function ActionsScreen() {
  const theme = useTheme();
  const navigation = useNavigation<any>();
  const [added, setAdded] = useState("0");
  const [newNames, setNewNames] = useState(2);
  const [sizing, setSizing] = useState<Sizing | null>(null);

  const portfolio = usePortfolio();
  const connections = useBrokerageConnections();
  const latest = useLatestActionRun();
  const start = useStartActionRun();
  const accept = useAcceptActionPlan();

  const linked = (connections.data ?? []).length > 0;
  const effectiveSizing: Sizing = sizing ?? (linked ? "dollars" : "shares");
  const parsed = Number(added.replace(/[^0-9.]/g, "")) || 0;

  const runState = latest.data ?? null;
  // App-wide, not this screen's own mutation: a plan started before the user
  // pressed back is still "starting" when they return.
  const starting = useActionRunStarting();
  const building = starting || runState?.status === "running";
  const result = !building && runState?.status === "done" ? runState.result : null;
  const failed = !building && runState?.status === "failed" ? runState.error : null;

  // Seed the form from the last plan's inputs, once, so asking again asks
  // the same question by default.
  const seeded = useRef(false);
  useEffect(() => {
    const req = runState?.request;
    if (seeded.current || !req) return;
    seeded.current = true;
    if (req.added_cash != null) setAdded(String(req.added_cash));
    if (req.max_new_positions != null) setNewNames(Math.min(3, req.max_new_positions));
    if (req.sizing) setSizing(req.sizing);
  }, [runState?.request]);

  // The start request can drop (app backgrounded, slow network) while the run
  // it started carries on server-side. Once a run from that attempt shows up,
  // the dropped request is not an error worth showing.
  useEffect(() => {
    if (!start.isError || !runState) return;
    if (new Date(runState.created_at).getTime() >= start.submittedAt - 5_000) start.reset();
  }, [runState?.id, runState?.status, start.isError]);

  // Timers pause in the background; check in the moment the app comes back.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") latest.refetch();
    });
    return () => sub.remove();
  }, [latest]);

  const run = (force = false) =>
    start.mutate({ added_cash: parsed, max_new_positions: newNames, sizing: effectiveSizing, force });

  const acceptPlan = () => {
    if (!result?.actions.length) return;
    accept.mutate(
      {
        orders: result.actions.map((a) => ({
          symbol: a.symbol,
          side: a.side,
          amount: a.amount,
          price: a.price,
          qty: a.qty,
          reason: a.reason,
        })),
        sizing: result.sizing,
      },
      { onSuccess: () => navigation.navigate("Rebalance") },
    );
  };

  const sells = result?.actions.filter((a) => a.side === "sell") ?? [];
  const buys = result?.actions.filter((a) => a.side === "buy") ?? [];
  const builtAt = runState
    ? new Date(runState.finished_at ?? runState.created_at).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

  const startError = start.error && !building
    ? ((start.error as any)?.response?.data?.detail ?? "Couldn't reach the server to start a plan.")
    : null;

  const form = (
    <View style={{ paddingHorizontal: 20, gap: 20 }}>
      <View style={{ gap: 8 }}>
        <Text variant="label" tone="muted">Adding new cash (CAD)</Text>
        <TextInput
          value={added}
          onChangeText={setAdded}
          keyboardType="decimal-pad"
          placeholder="0"
          accessibilityLabel="New cash to add, in dollars"
          style={{
            borderWidth: 1,
            borderColor: theme.colors.borderStrong,
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radius.md,
            paddingHorizontal: 14,
            minHeight: 48,
            fontSize: 17,
          }}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {PRESETS.map((p) => (
            <Chip
              key={p}
              label={p === 0 ? "None" : formatCurrency(p, "CAD").replace(".00", "")}
              selected={parsed === p}
              onPress={() => setAdded(String(p))}
            />
          ))}
        </ScrollView>
        <Text variant="caption" tone="muted">
          On top of the {formatCurrency(portfolio.data?.account?.cash ?? 0)} already in the account.
        </Text>
      </View>

      <View style={{ gap: 8 }}>
        <Text variant="label" tone="muted">New positions it may open</Text>
        <Segmented
          options={[
            { value: "0", label: "None" },
            { value: "1", label: "1" },
            { value: "2", label: "2" },
            { value: "3", label: "3" },
          ]}
          value={String(newNames) as "0" | "1" | "2" | "3"}
          onChange={(v) => setNewNames(Number(v))}
        />
      </View>

      <View style={{ gap: 8 }}>
        <Text variant="label" tone="muted">Size each trade in</Text>
        <Segmented
          options={[
            { value: "dollars", label: "Dollars" },
            { value: "shares", label: "Whole shares" },
          ]}
          value={effectiveSizing}
          onChange={setSizing}
        />
      </View>

      <View style={{ gap: 8 }}>
        <Button
          title={result ? "Ask again" : "Build my plan"}
          variant={result ? "secondary" : "primary"}
          onPress={() => run(false)}
          disabled={building}
          loading={building}
        />
        <Text variant="caption" tone="muted">
          Takes 1 to 3 minutes and keeps going if you leave. The same inputs on the same day give the same plan.
        </Text>
        {startError ? <Text variant="label" tone="danger">{startError}</Text> : null}
      </View>
    </View>
  );

  // A plan reviews holdings; with none, the useful next step is adding some.
  if (portfolio.data && !portfolio.data.connected && !result && !building) {
    return (
      <Screen edgesTop={false}>
        <EmptyState
          title="Add your holdings first"
          body="The plan reviews what you own and suggests what to trim, hold or add. Link your brokerage or enter holdings by hand."
          action="Add holdings"
          onAction={() => navigation.navigate("Holdings")}
          secondary="Invest new cash instead"
          onSecondary={() => navigation.navigate("DeployCash")}
        />
      </Screen>
    );
  }

  return (
    <Screen edgesTop={false}>
      {!result && !building ? (
        <Text tone="muted" style={{ paddingHorizontal: 20, paddingTop: 8 }}>
          The AI reviews every holding and the strongest names you don't own, then suggests what to sell, what to buy
          and how much. Nothing is placed until you approve it.
        </Text>
      ) : null}

      {failed ? (
        <Banner tone="error" action="Try again" onAction={() => run(false)} style={{ marginHorizontal: 20, marginTop: 16 }}>
          {failed}
        </Banner>
      ) : null}

      {building ? (
        <View style={{ flexDirection: "row", gap: 14, alignItems: "center", paddingHorizontal: 20, paddingTop: 16 }}>
          <ActivityIndicator color={theme.colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "700" }}>Building your plan</Text>
            <Text variant="label" tone="muted">
              The AI is reviewing each holding. You can leave this screen; the plan will be here when you're back.
            </Text>
          </View>
        </View>
      ) : null}

      {result && runState ? (
        <>
          <View style={{ paddingHorizontal: 20, paddingTop: 8, gap: 12 }}>
            <Banner tone="info" title={result.source === "ai" ? "Suggested by AI" : result.source === "mixed" ? "Partly suggested by AI" : "Rules-based plan"}>
              {result.source === "ai"
                ? `Each suggestion is anchored to price trend and momentum, and the reasons are shown. Built ${builtAt} for the ${runState.period} session${runState.reused ? ", same as earlier today" : ""}.`
                : (result.ai_note ??
                  (result.source === "rules"
                    ? "The AI couldn't be reached, so every verdict below is the rules-based read."
                    : "Some verdicts fell back to the rules-based read; each one says which."))}
            </Banner>
            {result.note ? <Text tone="muted">{result.note}</Text> : null}
          </View>

          {!result.actions.length ? (
            <View style={{ paddingHorizontal: 20, marginTop: 20 }}>
              <Text variant="heading">No changes suggested</Text>
              <Text tone="muted" style={{ marginTop: 4 }}>
                Your holdings look right for now. Check back after a sync or when you add cash.
              </Text>
            </View>
          ) : null}

          {sells.length ? (
            <Section title="Sell first">
              {sells.map((a, i) => (
                <ActionItem key={`${a.side}-${a.symbol}`} action={a} divider={i < sells.length - 1} />
              ))}
            </Section>
          ) : null}

          {buys.length ? (
            <Section title={sells.length ? "Then buy" : "Buy"}>
              {buys.map((a, i) => (
                <ActionItem key={`${a.side}-${a.symbol}`} action={a} divider={i < buys.length - 1} />
              ))}
            </Section>
          ) : null}

          {result.actions.length ? (
            <View style={{ paddingHorizontal: 20, marginTop: 24, gap: 10 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text tone="muted">Cash now</Text>
                <Text tabular>{formatCurrency(result.cash_before)}</Text>
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text tone="muted">Cash after these trades</Text>
                <Text tabular style={{ fontWeight: "700" }}>{formatCurrency(result.cash_after)}</Text>
              </View>
              <Button
                title="Review and approve"
                subtitle="Adds these to your checklist. Nothing goes to the broker yet."
                onPress={acceptPlan}
                loading={accept.isPending}
                style={{ marginTop: 6 }}
              />
              {accept.isError ? (
                <Text variant="label" tone="danger">Couldn't save the checklist. Try again.</Text>
              ) : null}
            </View>
          ) : null}

          {result.holds.length ? (
            <Section title="Leave alone">
              {result.holds.map((h, i) => (
                <HoldItem key={h.symbol} hold={h} divider={i < result.holds.length - 1} />
              ))}
            </Section>
          ) : null}

          {result.factors ? <Factors factors={result.factors} /> : null}
        </>
      ) : null}

      <Section title={result ? "Change the question" : undefined} first={!result}>
        {form}
      </Section>

      {result ? (
        <View style={{ paddingHorizontal: 20, marginTop: 16 }}>
          <Button title="Rebuild from scratch" variant="quiet" onPress={() => run(true)} disabled={building} style={{ alignSelf: "flex-start" }} />
          <Text variant="caption" tone="muted">
            Re-reads prices and news. The AI's verdicts are fixed for the trading day, so this only changes the plan
            if your holdings or the market data did.
          </Text>
        </View>
      ) : null}

      <Section title="Portfolio health check">
        <View style={{ paddingHorizontal: 20 }}>
          <InvestAiCard />
        </View>
      </Section>

      {result?.disclaimer ? (
        <Text variant="caption" tone="muted" style={{ marginHorizontal: 20, marginTop: 24 }}>
          {result.disclaimer}
        </Text>
      ) : null}
    </Screen>
  );
}

const VERDICT: Record<PortfolioAction["action"], { label: string; tone: "up" | "down" }> = {
  EXIT: { label: "Exit", tone: "down" },
  TRIM: { label: "Trim", tone: "down" },
  ADD: { label: "Add", tone: "up" },
  NEW: { label: "New", tone: "up" },
};

/** One suggested trade: verdict, size, weight change, and the AI's reason. */
function ActionItem({ action, divider }: { action: PortfolioAction; divider: boolean }) {
  const theme = useTheme();
  const isSell = action.side === "sell";
  const v = VERDICT[action.action];
  // Never print a bare `qty ?? 0`: a missing quantity beside a dollar figure
  // reads as "buy zero shares for $94". Derive it from the amount instead.
  const size =
    action.qty != null
      ? `${isSell ? "Sell" : "Buy"} ${action.qty} share${action.qty === 1 ? "" : "s"} at ${formatCurrency(action.price)}`
      : `${isSell ? "Sell" : "Buy"} about ${(action.amount / action.price).toFixed(2)} shares at ${formatCurrency(action.price)}`;
  return (
    <View
      style={{
        paddingHorizontal: 20,
        paddingVertical: 14,
        borderBottomWidth: divider ? 1 : 0,
        borderBottomColor: theme.colors.border,
        gap: 4,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Text style={{ fontWeight: "700", fontSize: 17 }}>{action.symbol}</Text>
        <Tag tone={v.tone}>{v.label}</Tag>
        <Text tabular style={{ marginLeft: "auto", fontWeight: "700" }}>
          {isSell ? "−" : "+"}
          {formatCurrency(action.amount)}
        </Text>
      </View>
      <Text variant="label" tone="muted" tabular>
        {size} · {formatPercent(action.current_weight)} → {formatPercent(action.projected_weight)} of account
      </Text>
      {action.reason ? <Text style={{ marginTop: 4 }}>{action.reason}</Text> : null}
      <Text variant="caption" tone="muted" style={{ marginTop: 2 }}>
        {[signalText(action.signal_score), `AI confidence ${formatPercent(action.confidence)}`, priceText(action.price_source, action.price_as_of)]
          .filter(Boolean)
          .join(" · ")}
      </Text>
    </View>
  );
}

function HoldItem({ hold, divider }: { hold: ActionHold; divider: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: 20,
        paddingVertical: 12,
        borderBottomWidth: divider ? 1 : 0,
        borderBottomColor: theme.colors.border,
        gap: 2,
      }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ fontWeight: "700" }}>{hold.symbol}</Text>
        <Text variant="label" tone="muted" tabular>{formatPercent(hold.weight)} of account</Text>
      </View>
      <Text variant="label" tone="muted">{hold.reason}</Text>
      {hold.signal_score != null ? (
        <Text variant="caption" tone="muted">{signalText(hold.signal_score)}</Text>
      ) : null}
    </View>
  );
}

/** The trend/momentum score a verdict was anchored to, in words first. */
function signalText(score?: number | null): string | null {
  if (score == null) return null;
  const word = score >= 0.25 ? "strong trend" : score <= -0.25 ? "weak trend" : "flat trend";
  return `Signal ${score >= 0 ? "+" : "−"}${Math.abs(score).toFixed(2)} (${word})`;
}

/** Where an order's price came from and how fresh it is. */
function priceText(source?: string | null, asOf?: string | null): string | null {
  if (!source && !asOf) return null;
  const when = asOf ? new Date(asOf).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null;
  const from = source?.startsWith("broker:")
    ? `live from ${source.slice("broker:".length)}`
    : source === "yahoo"
      ? "market data, TSX may lag 15 min"
      : source === "position value"
        ? "your position's value"
        : source ?? "";
  return `Price${when ? ` at ${when}` : ""}, ${from}`;
}

/**
 * Where the plan's risk comes from, not how much there is. Three tickers can
 * be one bet, and a Canadian holding US names carries a currency nobody
 * chose. Limits that changed the plan come first: they explain why an order is
 * smaller than the AI's conviction would suggest.
 */
function Factors({ factors }: { factors: FactorPlan }) {
  const theme = useTheme();
  if (factors.reason) {
    return (
      <Section title="Where the risk comes from">
        <Text tone="muted" style={{ paddingHorizontal: 20 }}>{factors.reason}</Text>
      </Section>
    );
  }
  const shown = [...factors.factors]
    .filter((f) => Math.abs(f.share_of_risk) >= 0.02 || Math.abs(f.projected_share_of_risk) >= 0.02)
    .sort((a, b) => Math.abs(b.share_of_risk) - Math.abs(a.share_of_risk));

  return (
    <Section title="Where the risk comes from">
      <View style={{ paddingHorizontal: 20, gap: 10 }}>
        {factors.breaches.map((b) => (
          <Banner key={b.key} tone={b.binding ? "warning" : "info"} title={b.binding ? `${b.name} limit: plan cut back` : `${b.name} is over its limit`}>
            {b.message}
          </Banner>
        ))}
      </View>
      {shown.map((f) => {
        const moved = Math.abs(f.projected_exposure - f.exposure) >= 0.01;
        return (
          <View
            key={f.key}
            style={{ paddingHorizontal: 20, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text>{f.name}</Text>
              <Text tabular style={{ fontWeight: "700" }}>
                {f.exposure.toFixed(2)}
                {moved ? <Text tone="muted" tabular>{` → ${f.projected_exposure.toFixed(2)}`}</Text> : null}
              </Text>
            </View>
            <Text variant="caption" tone="muted">
              {formatPercent(f.share_of_risk)} of risk
              {f.duration_years !== null ? ` · ${f.duration_years.toFixed(1)} yr duration` : ""}
            </Text>
          </View>
        );
      })}
      {factors.idiosyncratic_share !== null ? (
        <View style={{ paddingHorizontal: 20, paddingVertical: 10 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text>Single-company risk</Text>
            <Text tabular style={{ fontWeight: "700" }}>{formatPercent(factors.idiosyncratic_share)}</Text>
          </View>
          <Text variant="caption" tone="muted">The part no factor explains, specific to the companies you hold.</Text>
        </View>
      ) : null}
      <Text variant="caption" tone="muted" style={{ paddingHorizontal: 20, marginTop: 8 }}>
        An exposure of 1.00 moves one-for-one with that factor. These limits only ever make the plan buy less; they never
        suggest a sale.
      </Text>
    </Section>
  );
}
