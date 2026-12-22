import { useNavigation } from "@react-navigation/native";
import { View } from "react-native";

import {
  useActionRunStarting,
  useBrokerageConnections,
  useInvestSync,
  useLatestActionRun,
  usePortfolio,
  useSyncBrokerage,
} from "../../api/hooks";
import { useTheme } from "../../theme";
import {
  Banner,
  Button,
  Change,
  EmptyState,
  ErrorState,
  Group,
  GroupRow,
  HeroFigure,
  Icon,
  IconButton,
  ListRow,
  Screen,
  Section,
  Skeleton,
  Tag,
  Text,
} from "../../ui";
import { formatCurrency, formatDate, formatPercent } from "../../utils/format";

/** "3 min ago" — a sync time is only ever read as "how stale is this". */
function since(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms)) return null;
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/**
 * One portfolio page. The two jobs people open this tab for sit at the top as
 * buttons; every other tool is one grouped list underneath, instead of the
 * old nine-tile grid. Practice trading is boxed off and labelled simulated.
 */
export function InvestHomeScreen() {
  const theme = useTheme();
  const navigation = useNavigation<any>();
  const { data, isLoading, isError, refetch, isRefetching } = usePortfolio();
  const sync = useInvestSync();
  const connections = useBrokerageConnections();
  const syncBrokerage = useSyncBrokerage();
  const linked = connections.data ?? [];
  const planRun = useLatestActionRun().data;
  const planStarting = useActionRunStarting();

  const go = (screen: string, params?: object) => navigation.navigate(screen, params);
  const syncing = sync.isPending || syncBrokerage.isPending;
  const syncAll = () => {
    if (linked.length) syncBrokerage.mutate();
    sync.mutate();
  };

  // The plan builds in the background; say so here, so it's clear the work
  // carried on after leaving that screen.
  const planSubtitle =
    planStarting || planRun?.status === "running"
      ? "Building your plan… tap to follow along"
      : planRun?.status === "done" && planRun.result
        ? planRun.result.actions.length
          ? `Plan ready · AI suggests ${planRun.result.actions.length} trade${planRun.result.actions.length === 1 ? "" : "s"}`
          : "Plan ready · no changes suggested"
        : "AI reviews every holding: what to trim, hold or add";

  const newestSync = linked
    .map((c) => c.last_synced_at)
    .filter((v): v is string => !!v)
    .sort()
    .pop();
  const statusLine = syncing
    ? "Syncing…"
    : linked.length
      ? `${linked[0]?.institution_name ?? "Brokerage"} · synced ${since(newestSync) ?? "never"}`
      : data?.prices_as_of
        ? `Prices as of ${formatDate(data.prices_as_of)}`
        : "Portfolio";

  if (isLoading) {
    return (
      <Screen title="Invest">
        <Skeleton lines={6} style={{ marginTop: 24 }} />
      </Screen>
    );
  }
  if (isError || !data) {
    return (
      <Screen title="Invest">
        <ErrorState onRetry={refetch} />
      </Screen>
    );
  }

  // --- Nothing held yet ------------------------------------------------------
  if (!data.connected) {
    return (
      <Screen title="Invest">
        {linked.length > 0 ? (
          // Linked but nothing mirrored means the sync hasn't run — say that,
          // rather than asking for holdings the broker already knows about.
          <EmptyState
            title={`Bring in your ${linked[0]?.institution_name ?? "brokerage"} positions`}
            body="Your account is linked but nothing has come across yet. Syncing copies your positions in."
            action="Sync positions"
            onAction={() => syncBrokerage.mutate()}
            secondary="Enter holdings by hand"
            onSecondary={() => go("Holdings")}
          />
        ) : (
          <EmptyState
            title="Add what you own to begin"
            body="Link your brokerage and positions come across on their own, or enter them by hand. Canadian and US listings both work, shown in CAD. Nothing here places a trade without your approval."
            action="Add holdings"
            onAction={() => go("Holdings")}
            secondary="Link a brokerage"
            onSecondary={() => go("Settings")}
          />
        )}
        <Section title="Explore">
          <Group>
            <GroupRow title="AI committee" subtitle="Ask for a view on any stock" onPress={() => go("Committee")} />
            <GroupRow title="Watchlist" onPress={() => go("Watchlist")} />
          </Group>
          <Group label="Practice" dashed>
            <GroupRow title="Practice account" trailing={<Tag tone="sim">Simulated money</Tag>} onPress={() => go("Paper")} />
          </Group>
        </Section>
      </Screen>
    );
  }

  const acct = data.account;
  const hero = (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginRight: -10 }}>
        <Text variant="label" style={{ color: theme.colors.fieldMuted, flex: 1 }} numberOfLines={1}>
          {statusLine}
        </Text>
        <IconButton label="Sync positions and prices" onPress={syncAll} disabled={syncing}>
          <Icon name="refresh" size={20} color={theme.colors.fieldText} />
        </IconButton>
      </View>
      <Text variant="label" style={{ color: theme.colors.fieldMuted, marginTop: 4 }}>
        Portfolio value
      </Text>
      <HeroFigure amount={acct?.equity ?? 0} color={theme.colors.fieldText} centsColor={theme.colors.fieldMuted} />
      <View style={{ marginTop: 10, gap: 2 }}>
        <Change
          amount={acct?.day_pl}
          pct={acct?.day_pl_pct}
          suffix="today"
          placeholder="No prior close yet"
          onField
        />
        {/* No cost basis means no gain to report: "+100% on $0 invested" is
            a made-up number, so ask for the cost instead. */}
        {(acct?.cost_basis ?? 0) > 0 ? (
          <Change
            amount={acct?.unrealized_pl}
            pct={acct?.unrealized_pl_pct}
            suffix={`all time on ${formatCurrency(acct!.cost_basis)} invested`}
            onField
            style={{ color: theme.colors.fieldBody }}
          />
        ) : (
          <Text variant="label" style={{ color: theme.colors.fieldMuted }}>
            Add what you paid in Holdings to see your all-time gain
          </Text>
        )}
      </View>
    </View>
  );

  return (
    <Screen hero={hero} onRefresh={refetch} refreshing={isRefetching}>
      {data.stale_symbols.length > 0 ? (
        <Banner
          tone="warning"
          action="Sync prices"
          onAction={syncAll}
          style={{ marginHorizontal: 20, marginTop: 20 }}
        >
          {`No recent price for ${data.stale_symbols.join(", ")}, so the value above may be out of date.`}
        </Banner>
      ) : null}
      {syncBrokerage.isError || sync.isError ? (
        <Banner tone="error" action="Try again" onAction={syncAll} style={{ marginHorizontal: 20, marginTop: 20 }}>
          The sync didn't finish. Your last synced positions are shown.
        </Banner>
      ) : null}

      <View style={{ paddingHorizontal: 20, marginTop: 24, gap: 10 }}>
        <Button title="What should I do?" subtitle={planSubtitle} onPress={() => go("Actions")} />
        <Button title="Invest cash" variant="secondary" onPress={() => go("DeployCash")} />
      </View>

      <Section title="Positions">
        {data.positions.map((p, i) => (
          <ListRow
            key={p.symbol}
            onPress={() => go("SymbolChart", { symbol: p.symbol })}
            chevron={false}
            divider={i < data.positions.length - 1}
            accessibilityLabel={`${p.symbol}, ${formatCurrency(p.market_value)}, ${formatPercent(p.weight)} of portfolio`}
            title={<Text style={{ fontWeight: "700" }}>{p.symbol}</Text>}
            subtitle={
              <Text variant="label" tone="muted" numberOfLines={1} tabular>
                {[p.name, formatPercent(p.weight), p.is_synced ? null : "added by hand"].filter(Boolean).join(" · ")}
              </Text>
            }
            value={
              <View style={{ alignItems: "flex-end" }}>
                <Text tabular>{formatCurrency(p.market_value)}</Text>
                <Change
                  amount={p.day_pl}
                  pct={p.day_change_pct}
                  placeholder="—"
                  style={{ fontSize: 13, lineHeight: 18 }}
                />
              </View>
            }
          />
        ))}
        {acct ? (
          <ListRow
            title="Cash"
            subtitle={
              data.usd_cad_rate && data.positions.some((p) => p.currency === "USD")
                ? `US holdings converted at ${data.usd_cad_rate.toFixed(2)} CAD per USD`
                : undefined
            }
            value={formatCurrency(acct.cash)}
            divider={false}
          />
        ) : null}
      </Section>

      <Section title="Analysis">
        <Group label="Understand">
          <GroupRow title="Holdings" value="Edit and add" onPress={() => go("Holdings")} />
          <GroupRow title="Risk" onPress={() => go("Risk")} />
          <GroupRow title="Projections" onPress={() => go("Projections")} />
        </Group>
        <Group label="Test">
          <GroupRow title="Stress test" value="2008, COVID" onPress={() => go("Scenarios")} />
          <GroupRow title="Backtest" onPress={() => go("Backtest")} />
        </Group>
        <Group label="Act">
          <GroupRow title="Rebalance" onPress={() => go("Rebalance")} />
          <GroupRow title="Watchlist" onPress={() => go("Watchlist")} />
          <GroupRow title="AI committee" onPress={() => go("Committee")} />
          <GroupRow title="Auto-trader" onPress={() => go("AutoTrader")} />
        </Group>
        <Group label="Practice" dashed>
          <GroupRow
            title="Practice account"
            trailing={<Tag tone="sim">Simulated money</Tag>}
            onPress={() => go("Paper")}
          />
        </Group>
      </Section>

      <Text variant="caption" tone="muted" style={{ marginHorizontal: 20, marginTop: 24 }}>
        {data.disclaimer}
      </Text>
    </Screen>
  );
}
