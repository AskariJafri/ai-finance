import { useNavigation } from "@react-navigation/native";
import { View } from "react-native";

import {
  useActionRunStarting,
  useBudgetRule,
  useDashboard,
  useLatestActionRun,
  useSync,
} from "../api/hooks";
import { BudgetRuleReport, Transaction } from "../api/types";
import { TransactionRow } from "../components/TransactionRow";
import { useTheme } from "../theme";
import {
  EmptyState,
  ErrorState,
  HeroFigure,
  Icon,
  IconButton,
  ListRow,
  Meter,
  Screen,
  Section,
  Skeleton,
  Text,
} from "../ui";
import { formatCurrency, formatPercent } from "../utils/format";

function monthKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

type Pace = {
  spent: number;
  budget: number;
  day: number;
  daysInMonth: number;
  monthName: string;
};

/**
 * The month's spend budget is needs + wants targets from the 50/30/20 report
 * (savings is what's left, not something you spend). Null when there's no
 * income to set targets from.
 */
function paceFrom(rule: BudgetRuleReport | undefined): Pace | null {
  if (!rule || rule.income <= 0) return null;
  const now = new Date();
  return {
    spent: rule.needs.amount + rule.wants.amount,
    budget: rule.needs.target_amount + rule.wants.target_amount,
    day: now.getDate(),
    daysInMonth: new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(),
    monthName: now.toLocaleDateString("en-CA", { month: "long" }),
  };
}

function paceSentence(p: Pace): { lead: string; rest: string } {
  const left = p.budget - p.spent;
  const daysLeft = p.daysInMonth - p.day + 1;
  if (left < 0) {
    return { lead: "Over budget.", rest: `${formatCurrency(-left)} past this month's spending target.` };
  }
  const expected = p.budget * (p.day / p.daysInMonth);
  const perDay = left / Math.max(1, daysLeft);
  const tail = `${formatCurrency(left)} left for ${daysLeft} day${daysLeft === 1 ? "" : "s"}, about ${formatCurrency(Math.floor(perDay))} a day.`;
  return p.spent <= expected
    ? { lead: "Under pace.", rest: tail }
    : { lead: "Ahead of pace.", rest: `Spending is running faster than the month. ${tail}` };
}

type Attention = { key: string; title: string; subtitle: string; onPress: () => void };

export function DashboardScreen() {
  const theme = useTheme();
  const navigation = useNavigation<any>();
  const { data, isLoading, isError, refetch, isRefetching } = useDashboard();
  const rule = useBudgetRule(monthKey()).data;
  const sync = useSync();
  const planRun = useLatestActionRun().data;
  const planStarting = useActionRunStarting();

  const pace = paceFrom(rule);
  const hasData = !!data && data.recent_transactions.length > 0;

  const attention: Attention[] = [];
  if (data && data.uncategorized_count > 0) {
    const n = data.uncategorized_count;
    attention.push({
      key: "uncat",
      title: `${n} transaction${n === 1 ? " needs" : "s need"} a category`,
      subtitle: "Categories keep your budget accurate.",
      onPress: () => navigation.navigate("Transactions", { filter: "uncategorized" }),
    });
  }
  if (rule && rule.income > 0) {
    for (const [label, stat] of [["Needs", rule.needs], ["Wants", rule.wants]] as const) {
      if (stat.target_amount > 0 && stat.amount / stat.target_amount >= 0.9) {
        attention.push({
          key: label,
          title: `${label} is at ${formatPercent(stat.amount / stat.target_amount)} of its budget`,
          subtitle: `${formatCurrency(stat.amount)} of ${formatCurrency(stat.target_amount)} this month`,
          onPress: () => navigation.navigate("Insights"),
        });
      }
    }
  }
  if (planStarting || planRun?.status === "running") {
    attention.push({
      key: "plan",
      title: "Building your investing plan",
      subtitle: "AI is reviewing your holdings. Tap to follow along.",
      onPress: () => navigation.navigate("Invest", { screen: "Actions" }),
    });
  } else if (planRun?.status === "done" && planRun.result && planRun.result.actions.length > 0) {
    const n = planRun.result.actions.length;
    attention.push({
      key: "plan",
      title: "Your investing plan is ready",
      subtitle: `AI suggests ${n} trade${n === 1 ? "" : "s"}. Nothing happens until you approve.`,
      onPress: () => navigation.navigate("Invest", { screen: "Actions" }),
    });
  }

  const hero = (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginRight: -10 }}>
        <Text variant="label" style={{ color: theme.colors.fieldMuted }}>
          {sync.isPending ? "Syncing your banks…" : sync.isError ? "Sync failed. Pull down to retry." : "Net worth"}
        </Text>
        <View style={{ flexDirection: "row" }}>
          <IconButton label="Sync banks" onPress={() => sync.mutate()} disabled={sync.isPending}>
            <Icon name="refresh" size={20} color={theme.colors.fieldText} />
          </IconButton>
          <IconButton label="Settings" onPress={() => navigation.navigate("Settings")}>
            <Icon name="settings" size={22} color={theme.colors.fieldText} />
          </IconButton>
        </View>
      </View>
      {isLoading ? (
        <View style={{ height: 50, width: "60%", borderRadius: 10, backgroundColor: "rgba(255,255,255,0.12)", marginTop: 4 }} />
      ) : !data ? (
        // Never print $0.00 for "couldn't load": it reads as a real balance.
        <Text style={{ color: theme.colors.fieldText, fontSize: 44, lineHeight: 50, fontWeight: "700" }} accessibilityLabel="Net worth unavailable">
          —
        </Text>
      ) : (
        <HeroFigure
          amount={data.total_balance}
          color={theme.colors.fieldText}
          centsColor={theme.colors.fieldMuted}
        />
      )}
      {hasData ? (
        <Text style={{ color: theme.colors.fieldBody, marginTop: 8 }}>
          {formatCurrency(data!.cash_balance)} in cash
          {data!.credit_balance > 0 ? `, less ${formatCurrency(data!.credit_balance)} owed on cards and loans.` : ", nothing owed."}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen
      hero={hero}
      onRefresh={() => {
        refetch();
      }}
      refreshing={isRefetching}
    >
      {isLoading ? (
        <Skeleton lines={5} style={{ marginTop: 28 }} />
      ) : isError ? (
        <ErrorState onRetry={refetch} />
      ) : !hasData ? (
        <EmptyState
          title="Connect a bank to get started"
          body="Link an account and your transactions come in on their own, sorted into categories, with a monthly budget built from your income."
          action="Connect a bank"
          onAction={() => navigation.navigate("LinkBank")}
          style={{ marginTop: 8 }}
        />
      ) : (
        <>
          {pace ? <PaceSection pace={pace} /> : null}

          <View style={{ paddingHorizontal: 20, marginTop: pace ? 16 : 24 }}>
            <Text variant="label" tone="muted" tabular>
              {data!.period_label}: in{" "}
              <Text variant="label" style={{ fontWeight: "700" }} tabular>
                {formatCurrency(data!.period_income)}
              </Text>
              {"  ·  "}out{" "}
              <Text variant="label" style={{ fontWeight: "700" }} tabular>
                {formatCurrency(data!.period_spending)}
              </Text>
              {"  ·  "}saving{" "}
              <Text variant="label" style={{ fontWeight: "700" }} tabular>
                {formatPercent(data!.savings_rate)}
              </Text>
            </Text>
          </View>

          {attention.length > 0 ? (
            <Section title="Needs attention">
              {attention.slice(0, 3).map((a, i, arr) => (
                <ListRow
                  key={a.key}
                  title={a.title}
                  subtitle={a.subtitle}
                  onPress={a.onPress}
                  divider={i < arr.length - 1}
                />
              ))}
            </Section>
          ) : null}

          <Section title="Recent" action="See all" onAction={() => navigation.navigate("Transactions")}>
            {data!.recent_transactions.slice(0, 5).map((t: Transaction, i, arr) => (
              <TransactionRow
                key={t.id}
                txn={t}
                onPress={() => navigation.navigate("Transactions")}
                divider={i < arr.length - 1}
              />
            ))}
          </Section>

          <View style={{ marginTop: 20 }}>
            <ListRow
              title={<Text tone="primary" style={{ fontWeight: "600" }}>Monthly report</Text>}
              subtitle="Spending by category, 50/30/20, AI advice"
              onPress={() => navigation.navigate("Insights")}
              divider={false}
            />
          </View>
        </>
      )}
    </Screen>
  );
}

/**
 * The signature element: the month as one rule. Fill is spend against the
 * month's spending target; the tick is today. Fill left of the tick reads
 * as on track without doing any arithmetic.
 */
function PaceSection({ pace }: { pace: Pace }) {
  const progress = pace.budget > 0 ? pace.spent / pace.budget : 0;
  const today = pace.day / pace.daysInMonth;
  const { lead, rest } = paceSentence(pace);
  const theme = useTheme();
  return (
    <Section title={`${pace.monthName} so far`} first>
      <View style={{ paddingHorizontal: 20 }}>
        <Text tabular style={{ marginTop: 4 }}>
          <Text style={{ fontWeight: "700" }} tabular>{formatCurrency(pace.spent)}</Text> spent of{" "}
          {formatCurrency(pace.budget)}
        </Text>
        <View style={{ marginTop: 10 }}>
          <Meter
            value={progress}
            marker={today}
            color={progress > 1 ? theme.colors.negative : theme.colors.primary}
            accessibilityLabel={`${formatPercent(progress)} of the month's spending target used, ${formatPercent(today)} of the month gone`}
          />
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
          <Text variant="caption" tone="muted">{pace.monthName.slice(0, 3)} 1</Text>
          <Text variant="caption" tone="muted">
            Day {pace.day} of {pace.daysInMonth}
          </Text>
          <Text variant="caption" tone="muted">
            {pace.monthName.slice(0, 3)} {pace.daysInMonth}
          </Text>
        </View>
        <Text style={{ marginTop: 12 }}>
          <Text style={{ fontWeight: "700" }}>{lead}</Text>{" "}
          <Text tone="muted">{rest}</Text>
        </Text>
      </View>
    </Section>
  );
}
