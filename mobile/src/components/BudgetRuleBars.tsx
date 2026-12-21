import { View } from "react-native";
import { Text } from "../ui/Text";
import { Meter } from "../ui/Money";

import { BucketStat, BudgetRuleReport } from "../api/types";
import { useTheme } from "../theme";
import { formatCurrency, formatPercent } from "../utils/format";

/**
 * Three progress bars (needs/wants/savings) against the 50/30/20 targets.
 * The track represents 100% of income; a tick marks each bucket's target.
 */
export function BudgetRuleBars({ report }: { report: BudgetRuleReport }) {
  const theme = useTheme();

  if (report.income <= 0) {
    return (
      <Text tone="muted">
        No income detected for this month, so the 50/30/20 split can't be
        computed. Set your monthly income manually if that's wrong.
      </Text>
    );
  }

  return (
    <View style={{ gap: 18 }}>
      <Row label="Needs" stat={report.needs} overIsBad />
      <Row label="Wants" stat={report.wants} overIsBad />
      <Row label="Savings" stat={report.savings} overIsBad={false} />
      {report.uncategorized_amount > 0 ? (
        <Text variant="label" tone="muted">
          {formatCurrency(report.uncategorized_amount)} is uncategorized (counted
          as wants) — categorize those transactions for a more accurate split.
        </Text>
      ) : null}
    </View>
  );
}

// Needs/wants: remaining is headroom still available to spend this month.
// Savings: remaining reads the opposite way — a residual, not a spend budget —
// so a positive number means a shortfall against the goal, not room to spend.
function remainingLabel(label: string, remaining: number): string {
  if (label === "Savings") {
    return remaining > 0
      ? `${formatCurrency(remaining)} short of goal`
      : `${formatCurrency(-remaining)} ahead of goal`;
  }
  return remaining >= 0
    ? `${formatCurrency(remaining)} left this month`
    : `${formatCurrency(-remaining)} over`;
}

function Row({
  label,
  stat,
  overIsBad,
}: {
  label: string;
  stat: BucketStat;
  overIsBad: boolean;
}) {
  const theme = useTheme();
  const share = Math.max(stat.share, 0); // savings can be negative; clamp the bar
  // Needs/wants past target are flagged; for savings, reaching the target is the good case.
  const over = overIsBad && share > stat.target;
  const remainingIsBad = label === "Savings" ? stat.remaining > 0 : stat.remaining < 0;

  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
        <Text style={{ fontWeight: "700" }}>{label}</Text>
        <Text tabular tone={remainingIsBad ? "negative" : "default"} style={{ fontWeight: "600" }}>
          {remainingLabel(label, stat.remaining)}
        </Text>
      </View>
      <Meter
        value={share}
        marker={stat.target}
        color={over ? theme.colors.negative : theme.colors.primary}
        height={6}
        accessibilityLabel={`${label}: ${formatPercent(stat.share)} of income, target ${formatPercent(stat.target)}`}
      />
      <Text variant="caption" tone="muted" tabular>
        {formatCurrency(stat.amount)} · {formatPercent(stat.share)} of income · target{" "}
        {formatPercent(stat.target)} ({formatCurrency(stat.target_amount)})
      </Text>
    </View>
  );
}
