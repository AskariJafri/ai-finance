import { useNavigation, useRoute } from "@react-navigation/native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, SectionList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  useCategories,
  useCreateCategory,
  useTransactions,
  useUpdateCategory,
} from "../api/hooks";
import { Transaction } from "../api/types";
import { TransactionRow } from "../components/TransactionRow";
import { useTheme } from "../theme";
import { CAP } from "../ui/Screen";
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Group,
  GroupRow,
  Icon,
  Segmented,
  Sheet,
  Skeleton,
  Text,
  TextInput,
} from "../ui";
import { CUSTOM_CATEGORY_PALETTE } from "../utils/categoryPalette";
import { formatCurrency } from "../utils/format";
import { isIncome, isSpending } from "../utils/totals";

type Filter = "all" | "uncategorized" | "income" | { categoryId: string };

type DaySection = { key: string; title: string; data: Transaction[] };

/** "Today", "Yesterday", else "Friday, Dec 19" (with the year when it isn't this one). */
function dayTitle(iso: string): string {
  const d = new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - d.getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString("en-CA", {
    weekday: "long",
    month: "short",
    day: "numeric",
    ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
  });
}

function groupByDay(txns: Transaction[]): DaySection[] {
  const byKey = new Map<string, DaySection>();
  for (const t of txns) {
    let s = byKey.get(t.date);
    if (!s) {
      s = { key: t.date, title: dayTitle(t.date), data: [] };
      byKey.set(t.date, s);
    }
    s.data.push(t);
  }
  // The API returns newest first, so insertion order is already right.
  return [...byKey.values()];
}

function matches(t: Transaction, q: string): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  return (
    (t.merchant_name ?? t.name).toLowerCase().includes(needle) ||
    (t.category?.name ?? "").toLowerCase().includes(needle) ||
    Math.abs(t.amount).toFixed(2).includes(needle.replace(/[$,]/g, ""))
  );
}

export function TransactionsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { data, isLoading, isError, refetch, isRefetching } = useTransactions();
  const categories = useCategories();
  const updateCategory = useUpdateCategory();
  const createCategory = useCreateCategory();

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newBucket, setNewBucket] = useState<"needs" | "wants">("wants");
  const [newColor, setNewColor] = useState(CUSTOM_CATEGORY_PALETTE[0]);

  // Home's "N transactions need a category" lands here pre-filtered.
  useEffect(() => {
    const f = route.params?.filter;
    if (f === "uncategorized" || f === "income") {
      setFilter(f);
      navigation.setParams({ filter: undefined });
    }
  }, [route.params?.filter, navigation]);

  const all = useMemo(() => data ?? [], [data]);

  const uncategorizedCount = useMemo(
    () => all.filter((t) => !t.category && !t.is_transfer).length,
    [all],
  );

  // Categories present in the loaded transactions, most spent first, so the
  // chips only offer filters that return something.
  const present = useMemo(() => {
    const map = new Map<string, { id: string; name: string; spent: number }>();
    for (const t of all) {
      if (!t.category) continue;
      const e = map.get(t.category.id) ?? { id: t.category.id, name: t.category.name, spent: 0 };
      if (isSpending(t)) e.spent += t.amount;
      map.set(t.category.id, e);
    }
    return [...map.values()].sort((a, b) => b.spent - a.spent);
  }, [all]);

  const filtered = useMemo(() => {
    let rows = all;
    if (filter === "uncategorized") rows = rows.filter((t) => !t.category && !t.is_transfer);
    else if (filter === "income") rows = rows.filter(isIncome);
    else if (typeof filter === "object") rows = rows.filter((t) => t.category?.id === filter.categoryId);
    return rows.filter((t) => matches(t, query.trim()));
  }, [all, filter, query]);

  const totals = useMemo(() => {
    let out = 0;
    let inc = 0;
    for (const t of filtered) {
      if (isSpending(t)) out += t.amount;
      else if (isIncome(t)) inc += -t.amount;
    }
    return { out, inc };
  }, [filtered]);

  const sections = useMemo(() => groupByDay(filtered), [filtered]);

  const onPick = (categoryId: string) => {
    if (!editing) return;
    updateCategory.mutate(
      { transactionId: editing.id, categoryId },
      { onSettled: () => setEditing(null) },
    );
  };

  const onCreateCategory = () => {
    const name = newName.trim();
    if (!name) return;
    createCategory.mutate(
      { name, group: "expense", color: newColor, budget_bucket: newBucket },
      {
        onSuccess: () => {
          setNewName("");
          setNewBucket("wants");
          setNewColor(CUSTOM_CATEGORY_PALETTE[0]);
          setCreating(false);
        },
      },
    );
  };

  const isOn = (f: Filter) =>
    typeof f === "object" && typeof filter === "object" ? f.categoryId === filter.categoryId : f === filter;

  const header = (
    <View>
      <View style={{ paddingHorizontal: 20, paddingTop: 8 }}>
        <Text variant="title" accessibilityRole="header">
          Activity
        </Text>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            minHeight: 44,
            marginTop: 16,
            paddingHorizontal: 12,
            borderRadius: theme.radius.md,
            backgroundColor: theme.colors.surfaceAlt,
          }}
        >
          <Icon name="search" size={18} color={theme.colors.textMuted} strokeWidth={2} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search merchants, categories, amounts"
            accessibilityLabel="Search transactions"
            returnKeyType="search"
            autoCorrect={false}
            style={{ flex: 1, fontSize: 15, paddingVertical: 10 }}
          />
          {query ? (
            <Pressable onPress={() => setQuery("")} accessibilityLabel="Clear search" hitSlop={10}>
              <Icon name="close" size={16} color={theme.colors.textMuted} strokeWidth={2} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {all.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20, gap: 8, paddingTop: 14 }}
        >
          <Chip label="All" selected={isOn("all")} onPress={() => setFilter("all")} />
          {uncategorizedCount > 0 ? (
            <Chip
              label={`To categorise · ${uncategorizedCount}`}
              selected={isOn("uncategorized")}
              onPress={() => setFilter("uncategorized")}
            />
          ) : null}
          <Chip label="Income" selected={isOn("income")} onPress={() => setFilter("income")} />
          {present.map((p) => (
            <Chip
              key={p.id}
              label={p.name}
              selected={isOn({ categoryId: p.id })}
              onPress={() => setFilter({ categoryId: p.id })}
            />
          ))}
        </ScrollView>
      ) : null}

      {filtered.length > 0 ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 20, marginTop: 20 }}>
          <Text variant="label" tone="muted">
            {filtered.length} transaction{filtered.length === 1 ? "" : "s"}
          </Text>
          <Text variant="label" tone="muted" tabular>
            Out {formatCurrency(totals.out)} · In {formatCurrency(totals.inc)}
          </Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background, paddingTop: insets.top }}>
      <View style={[CAP, { flex: 1 }]}>
      {isLoading ? (
        <>
          {header}
          <Skeleton lines={6} style={{ marginTop: 24 }} />
        </>
      ) : isError ? (
        <>
          {header}
          <ErrorState onRetry={refetch} />
        </>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(t) => t.id}
          ListHeaderComponent={header}
          contentContainerStyle={{ paddingBottom: 40 }}
          refreshing={isRefetching}
          onRefresh={refetch}
          stickySectionHeadersEnabled
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            all.length === 0 ? (
              <EmptyState
                title="No transactions yet"
                body="Connect a bank and your transactions come in on their own, sorted into categories."
                action="Connect a bank"
                onAction={() => navigation.navigate("LinkBank")}
              />
            ) : (
              <EmptyState
                title="Nothing matches"
                body={query ? `No transactions match "${query}".` : "No transactions in this filter."}
                action="Show everything"
                onAction={() => {
                  setQuery("");
                  setFilter("all");
                }}
              />
            )
          }
          renderSectionHeader={({ section }) => (
            <View style={{ backgroundColor: theme.colors.background, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 4 }}>
              <Text variant="label" tone="muted" style={{ fontWeight: "700" }} accessibilityRole="header">
                {section.title}
              </Text>
            </View>
          )}
          renderItem={({ item, index, section }) => (
            <TransactionRow
              txn={item}
              onPress={() => setEditing(item)}
              divider={index < section.data.length - 1}
            />
          )}
        />
      )}
      </View>

      <Sheet
        visible={!!editing && !creating}
        onClose={() => setEditing(null)}
        title={`Category for ${editing?.merchant_name ?? editing?.name ?? ""}`}
      >
        <Text variant="label" tone="muted" style={{ marginBottom: 8 }}>
          {editing?.category_source === "ai"
            ? "Chosen by AI. Your pick also teaches future auto-categorisation."
            : "Your pick also teaches future auto-categorisation."}
        </Text>
        <Button title="New category" variant="quiet" onPress={() => setCreating(true)} style={{ alignSelf: "flex-start" }} />
        <Group style={{ marginHorizontal: -20, marginTop: 4 }}>
          {(categories.data ?? []).map((c) => (
            <GroupRow
              key={c.id}
              title={c.name}
              onPress={() => onPick(c.id)}
              chevron={false}
              trailing={
                editing?.category?.id === c.id ? (
                  <Icon name="check" size={18} color={theme.colors.primary} strokeWidth={2.2} />
                ) : undefined
              }
              accessibilityLabel={`${c.name}${editing?.category?.id === c.id ? ", current" : ""}`}
            />
          ))}
        </Group>
      </Sheet>

      <Sheet visible={creating} onClose={() => setCreating(false)} title="New category">
        <View style={{ gap: 16 }}>
          <TextInput
            value={newName}
            onChangeText={setNewName}
            placeholder="Name, e.g. Pets"
            accessibilityLabel="Category name"
            autoFocus
            style={{
              borderWidth: 1,
              borderColor: theme.colors.borderStrong,
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radius.md,
              paddingHorizontal: 14,
              minHeight: 48,
            }}
          />
          <View style={{ gap: 6 }}>
            <Text variant="label" tone="muted">Counts toward</Text>
            <Segmented
              options={[
                { value: "needs", label: "Needs" },
                { value: "wants", label: "Wants" },
              ]}
              value={newBucket}
              onChange={setNewBucket}
            />
          </View>
          <View style={{ gap: 6 }}>
            <Text variant="label" tone="muted">Colour in charts</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {CUSTOM_CATEGORY_PALETTE.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setNewColor(c)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: newColor === c }}
                  accessibilityLabel={`Colour ${c}`}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    alignItems: "center",
                    justifyContent: "center",
                    borderWidth: 2,
                    borderColor: newColor === c ? theme.colors.text : "transparent",
                  }}
                >
                  <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c }} />
                </Pressable>
              ))}
            </View>
          </View>
          <Button
            title="Create category"
            onPress={onCreateCategory}
            disabled={!newName.trim()}
            loading={createCategory.isPending}
          />
        </View>
      </Sheet>
    </View>
  );
}
