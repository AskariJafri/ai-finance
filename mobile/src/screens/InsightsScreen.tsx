import { useNavigation } from "@react-navigation/native";
import { useMemo, useState } from "react";
import { View } from "react-native";

import {
  useBudgetRule,
  useBudgetSettings,
  useMonthlyReport,
  useSetBudgetSettings,
} from "../api/hooks";
import { AdviceCard } from "../components/AdviceCard";
import { BudgetRuleBars } from "../components/BudgetRuleBars";
import { MonthlyBarsChart } from "../components/MonthlyBarsChart";
import { MonthSwitcher } from "../components/MonthSwitcher";
import { useTheme } from "../theme";
import {
  Button,
  EmptyState,
  ErrorState,
  Meter,
  Screen,
  Section,
  Sheet,
  Skeleton,
  Text,
  TextInput,
} from "../ui";
import { formatCurrency, formatPercent } from "../utils/format";

/** The monthly report: opened from Home. */
export function InsightsScreen() {
  const navigation = useNavigation<any>();
  const report = useMonthlyReport(6);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [editingIncome, setEditingIncome] = useState(false);

  const months = report.data?.months ?? [];
  const monthKeys = useMemo(() => months.map((m) => m.month), [months]);
  // Default to the latest month with data.
  const month = selectedMonth ?? monthKeys[monthKeys.length - 1];
  const current = months.find((m) => m.month === month);
  const rule = useBudgetRule(month);

  if (report.isLoading) {
    return (
      <Screen edgesTop={false}>
        <Skeleton lines={6} style={{ marginTop: 16 }} />
      </Screen>
    );
  }
  if (report.isError) {
    return (
      <Screen edgesTop={false}>
        <ErrorState onRetry={report.refetch} />
      </Screen>
    );
  }
  if (months.length === 0 || !month) {
    return (
      <Screen edgesTop={false}>
        <EmptyState
          title="No months to report yet"
          body="Once a bank is connected and transactions have synced, each month's report shows up here."
          action="Connect a bank"
          onAction={() => navigation.navigate("LinkBank")}
        />
      </Screen>
    );
  }

  const spendTotal = current?.spending ?? 0;

  return (
    <Screen
      edgesTop={false}
      onRefresh={() => {
        report.refetch();
        rule.refetch();
      }}
      refreshing={report.isRefetching}
    >
      <View style={{ paddingHorizontal: 12, paddingTop: 4 }}>
        <MonthSwitcher months={monthKeys} selected={month} onSelect={setSelectedMonth} />
      </View>

      {current ? (
        <View style={{ paddingHorizontal: 20, marginTop: 16, flexDirection: "row", flexWrap: "wrap", rowGap: 12 }}>
          <Stat label="Salary" value={formatCurrency(current.income)} />
          {current.other_income > 0 ? (
            <Stat label="Other income" value={formatCurrency(current.other_income)} />
          ) : null}
          <Stat label="Spending" value={formatCurrency(current.spending)} />
          <Stat
            label="Net"
            value={`${current.net >= 0 ? "+" : "−"}${formatCurrency(Math.abs(current.net))}`}
            tone={current.net >= 0 ? "positive" : "negative"}
          />
        </View>
      ) : null}

      <Section title={`Last ${months.length} months`}>
        <View style={{ paddingHorizontal: 20, marginTop: 6 }}>
          <MonthlyBarsChart months={months} selected={month} onSelect={setSelectedMonth} />
        </View>
      </Section>

      {current && current.by_category.length > 0 ? (
        <Section title="Where it went">
          <View style={{ paddingHorizontal: 20, gap: 14, marginTop: 6 }}>
            {current.by_category.map((c) => (
              <View key={c.category} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
                  <Text numberOfLines={1} style={{ flex: 1 }}>{c.category}</Text>
                  <Text tabular>{formatCurrency(c.amount)}</Text>
                </View>
                <Meter
                  value={spendTotal > 0 ? c.amount / spendTotal : 0}
                  accessibilityLabel={`${c.category}, ${formatPercent(spendTotal > 0 ? c.amount / spendTotal : 0)} of spending`}
                />
              </View>
            ))}
          </View>
        </Section>
      ) : null}

      <Section title="Needs, wants, savings" action={rule.data ? "Edit income" : undefined} onAction={() => setEditingIncome(true)}>
        <View style={{ paddingHorizontal: 20 }}>
          {rule.data ? (
            <>
              <Text variant="label" tone="muted" style={{ marginBottom: 14 }}>
                50/30/20 of {formatCurrency(rule.data.income)} salary
                {rule.data.income_source === "detected" ? " (detected from deposits)" : " (set by you)"}
                {rule.data.other_income > 0
                  ? `. ${formatCurrency(rule.data.other_income)} of other income isn't budgeted.`
                  : "."}
              </Text>
              <BudgetRuleBars report={rule.data} />
            </>
          ) : rule.isLoading ? (
            <Skeleton lines={3} style={{ paddingHorizontal: 0 }} />
          ) : rule.isError ? (
            <Text tone="muted">Couldn't load the budget split. Pull down to retry.</Text>
          ) : null}
        </View>
      </Section>

      <Section title="AI advice">
        <View style={{ paddingHorizontal: 20 }}>
          <AdviceCard month={month} />
        </View>
      </Section>

      <IncomeSheet visible={editingIncome} onClose={() => setEditingIncome(false)} />
    </Screen>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "positive" | "negative" }) {
  return (
    <View style={{ width: "50%" }}>
      <Text variant="label" tone="muted">{label}</Text>
      <Text tabular tone={tone} style={{ fontSize: 20, lineHeight: 26, fontWeight: "700" }}>
        {value}
      </Text>
    </View>
  );
}

function IncomeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const settings = useBudgetSettings();
  const save = useSetBudgetSettings();
  const [value, setValue] = useState<string | null>(null);

  const currentOverride = settings.data?.monthly_income_override;
  const text = value ?? (currentOverride != null ? String(currentOverride) : "");
  const parsed = Number(text.replace(/[^0-9.]/g, ""));

  const submit = (override: number | null) => {
    save.mutate(
      { monthly_income_override: override },
      {
        onSuccess: () => {
          setValue(null);
          onClose();
        },
      },
    );
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Monthly income">
      <Text tone="muted">
        Your budget is built from the salary detected in your deposits each month. Set a fixed amount to use that instead.
      </Text>
      <TextInput
        value={text}
        onChangeText={setValue}
        keyboardType="decimal-pad"
        placeholder="e.g. 4500"
        accessibilityLabel="Monthly income in dollars"
        style={{
          marginTop: 16,
          borderWidth: 1,
          borderColor: theme.colors.borderStrong,
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius.md,
          paddingHorizontal: 14,
          minHeight: 48,
        }}
      />
      {save.isError ? (
        <Text tone="danger" variant="label" style={{ marginTop: 8 }}>
          Couldn't save. Check your connection and try again.
        </Text>
      ) : null}
      <View style={{ gap: 10, marginTop: 16 }}>
        <Button title="Save income" loading={save.isPending} disabled={!text || !(parsed > 0)} onPress={() => submit(parsed)} />
        {currentOverride != null ? (
          <Button title="Go back to detected income" variant="secondary" onPress={() => submit(null)} />
        ) : null}
      </View>
    </Sheet>
  );
}
