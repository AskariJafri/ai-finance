import { useLocalSearchParams, useRouter } from "expo-router";
import { Plus } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { useApi, useSend } from "@/lib/data";
import { day, EVERY, isDay, money, month, parseCents, plural, toInput } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import type { Bills, Budget, Budgets, Goal, Series } from "@/lib/types";
import { Button, Card, Check, Columns, Empty, Field, Head, Lines, Load, Page, Progress, Row, Segmented, Sheet, Tag, Txt, useToast, useWide } from "@/ui";
import { CategorySheet } from "@/ui/picker";

type Tab = "budgets" | "goals" | "bills";
export default function Plan() {
  const router = useRouter();
  const p = useLocalSearchParams<{ tab?: Tab }>();
  const tab: Tab = p.tab === "goals" || p.tab === "bills" ? p.tab : "budgets";
  return (
    <Page title="Plan">
      <Segmented label="Section" value={tab} onChange={(t) => router.setParams({ tab: t })} options={[{ value: "budgets", label: "Budgets" }, { value: "goals", label: "Goals" }, { value: "bills", label: "Bills" }]} />
      {tab === "budgets" ? <BudgetsTab /> : tab === "goals" ? <GoalsTab /> : <BillsTab />}
    </Page>
  );
}
const Grid = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>{children}</View>;
const Cell = ({ children }: { children: React.ReactNode }) => { const wide = useWide(); return <View style={{ width: wide ? "48.8%" : "100%" }}>{children}</View>; };

type Suggestion = { income_cents: number; items: { category_id: string; name: string; bucket: string; average_cents: number; amount_cents: number }[] };
function BudgetsTab() {
  const q = useApi<Budgets>("/budgets");
  const bills = useApi<Bills>("/bills");
  const [edit, setEdit] = useState<Partial<Budget> | null>(null);
  const [pick, setPick] = useState(false);
  const [start, setStart] = useState(false);
  return (
    <Load q={q} rows={6}>{(d) => {
      const due = (bills.data?.calendar ?? []).filter((b) => b.date.slice(0, 7) === d.month.slice(0, 7)).reduce((s, b) => s + b.cents, 0);
      const used = d.budgets.reduce((s, b) => s + b.spent_cents, 0), total = d.budgets.reduce((s, b) => s + b.available_cents, 0);
      return (
        <>
          {d.budgets.length === 0 ? (
            <Card><Empty title="Set limits you can keep" text="Start from what you’ve actually spent over the last three months, with room for savings. Bills keep their full amount. You can change every amount." action={<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}><Button label="Start from my spending" onPress={() => setStart(true)} /><Button kind="soft" label="Add one myself" onPress={() => setPick(true)} /></View>} /></Card>
          ) : (
            <>
              <Card>
                <Head title={month(d.month)} right={<Button small kind="soft" icon={Plus} label="Add" hint="Add a budget" onPress={() => setPick(true)} />} />
                <Txt size="xl" w="heavy" num>{total - used >= 0 ? `${money(total - used)} left` : `${money(used - total)} over`}</Txt>
                {due > 0 ? <Txt w="semi" num>{money(due, { round: true })} in bills is still due this month.</Txt> : null}
                <Progress label="All budgets used" value={total ? used / total : 0} tone={used > total ? "bad" : "chart"} mark={d.elapsed} />
                <Txt color="soft" num>{money(used)} of {money(total)} used. The line marks today. {money(d.unbudgeted_cents)} went to categories without a budget.</Txt>
              </Card>
              <Grid>{d.budgets.map((b) => {
                const over = b.left_cents < 0;
                const fast = !over && b.available_cents > 0 && b.spent_cents / b.available_cents > d.elapsed + 0.1;
                return (
                  <Cell key={b.id}><Card>
                    <Head title={b.name} right={<Button small kind="plain" label="Edit" hint={`Edit ${b.name} budget`} onPress={() => setEdit(b)} />} />
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <Txt w="bold" num color={over ? "bad" : "ink"}>{over ? `${money(-b.left_cents)} over` : `${money(b.left_cents)} left`}</Txt>
                      {over ? <Tag tone="bad" label="Over" /> : fast ? <Tag tone="warn" label="Going fast" /> : null}
                    </View>
                    <Progress label={`${b.name} used`} value={b.available_cents > 0 ? b.spent_cents / b.available_cents : b.spent_cents > 0 ? 1 : 0} tone={over ? "bad" : "chart"} mark={d.elapsed} />
                    <Txt size="sm" color="soft" num>{money(b.spent_cents)} of {money(b.available_cents)}{b.rollover && b.carried_cents ? `, including ${money(b.carried_cents)} carried over` : ""}</Txt>
                  </Card></Cell>
                );
              })}</Grid>
            </>
          )}
          <CategorySheet only="expense" open={pick} onClose={() => setPick(false)} title="Budget for" onPick={(c) => { setPick(false); setEdit(d.budgets.find((b) => b.category_id === c.id) ?? { category_id: c.id, name: c.name }); }} />
          {edit ? <BudgetSheet b={edit} onClose={() => setEdit(null)} /> : null}
          {start ? <StartSheet onClose={() => setStart(false)} /> : null}
        </>
      );
    }}</Load>
  );
}
function BudgetSheet({ b, onClose }: { b: Partial<Budget>; onClose: () => void }) {
  const [amount, setAmount] = useState(b.amount_cents != null ? toInput(b.amount_cents) : "");
  const [roll, setRoll] = useState(b.rollover ?? false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const save = useSend((v: { amount_cents: number; rollover: boolean }) => api("PUT", "/budgets", [{ category_id: b.category_id, ...v }]), { done: "Budget saved.", onDone: onClose });
  const back = useSend(() => api("PUT", "/budgets", [{ category_id: b.category_id, amount_cents: b.amount_cents, rollover: b.rollover }]));
  const remove = useSend(() => api("DELETE", `/budgets/${b.id}`), { onDone: () => { onClose(); toast.show(`${b.name} budget removed.`, { undo: () => back.mutate() }); } });
  return (
    <Sheet open onClose={onClose} title={b.name ?? "Budget"} footer={<>
      <Button label="Save" busy={save.isPending} onPress={() => { const v = parseCents(amount); if (v == null || v < 0) setError("Enter an amount like 250."); else save.mutate({ amount_cents: v, rollover: roll }); }} />
      {b.id ? <Button kind="plain" label="Remove budget" busy={remove.isPending} onPress={() => remove.mutate()} /> : null}</>}>
      <Field label="Each month" prefix="$" inputMode="decimal" value={amount} onChangeText={(v) => { setAmount(v); setError(null); }} error={error} />
      <Check label="Carry over what’s left" sub="Unused money adds to next month. Overspending is taken off." value={roll} onChange={setRoll} />
    </Sheet>
  );
}
function StartSheet({ onClose }: { onClose: () => void }) {
  const q = useApi<Suggestion>("/budgets/suggest");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const save = useSend((v: { category_id: string; amount_cents: number }[]) => api("PUT", "/budgets", v), { done: "Budgets saved.", onDone: onClose });
  const val = (i: Suggestion["items"][number]) => amounts[i.category_id] ?? toInput(i.amount_cents);
  const items = q.data?.items ?? [];
  const bad = items.some((i) => (parseCents(val(i)) ?? -1) < 0);
  return (
    <Sheet open onClose={onClose} title="Start from my spending" footer={items.length ? <Button label={`Save ${plural(items.length, "budget")}`} disabled={bad} busy={save.isPending} onPress={() => save.mutate(items.map((i) => ({ category_id: i.category_id, amount_cents: parseCents(val(i))! })))} /> : undefined}>
      <Load q={q}>{(d) => d.items.length === 0 ? <Txt>There isn’t a full month of categorized spending yet. Add budgets yourself for now.</Txt> : (
        <>
          <Txt color="soft">{d.income_cents ? `Based on average pay of ${money(d.income_cents)} a month.` : "No regular pay was found, so these are your averages."}</Txt>
          {(["needs", "wants"] as const).map((b) => { const rows = d.items.filter((i) => i.bucket === b); return rows.length ? (
            <View key={b} style={{ gap: 12 }}><Txt w="bold">{b === "needs" ? "Needs" : "Wants"}</Txt>{rows.map((i) => <Field key={i.category_id} label={i.name} prefix="$" inputMode="decimal" value={val(i)} onChangeText={(v) => setAmounts({ ...amounts, [i.category_id]: v })} hint={`You average ${money(i.average_cents)}`} error={parseCents(val(i)) == null ? "Enter an amount like 250." : null} />)}</View>) : null; })}
        </>
      )}</Load>
    </Sheet>
  );
}

function GoalsTab() {
  const q = useApi<Goal[]>("/goals");
  const [edit, setEdit] = useState<Goal | "new" | null>(null);
  return (
    <>
      <Load q={q}>{(goals) => goals.length === 0 ? (
        <Card><Empty title="Save for something" text="A goal’s monthly amount is set aside in your headroom, so you won’t spend it by accident." action={<Button label="Add a goal" onPress={() => setEdit("new")} />} /></Card>
      ) : (
        <>
          <Button small kind="soft" icon={Plus} label="Add a goal" onPress={() => setEdit("new")} />
          <Grid>{goals.map((g) => (
            <Cell key={g.id}><Card>
              <Head title={g.name} right={<Button small kind="plain" label="Edit" hint={`Edit ${g.name}`} onPress={() => setEdit(g)} />} />
              <Txt w="bold" num>{money(g.saved_cents)} of {money(g.target_cents)}</Txt>
              <Progress label={`${g.name} saved`} value={g.saved_cents / g.target_cents} tone="good" />
              <Txt color="soft">{g.done ? "You’ve reached this goal." : g.monthly_cents > 0 && g.finish ? `At ${money(g.monthly_cents)} a month, you’ll get there in ${month(g.finish)}.` : "Set a monthly amount to see when you’ll get there."}</Txt>
              {!g.done && g.on_track === false && g.needed_monthly_cents != null && g.target_date ? <Tag tone="warn" label={`${money(g.needed_monthly_cents)} a month needed for ${month(g.target_date)}`} /> : null}
              {!g.done && g.on_track ? <Tag tone="good" label="On track" /> : null}
            </Card></Cell>
          ))}</Grid>
        </>
      )}</Load>
      {edit ? <GoalSheet g={edit === "new" ? null : edit} onClose={() => setEdit(null)} /> : null}
    </>
  );
}
function GoalSheet({ g, onClose }: { g: Goal | null; onClose: () => void }) {
  const [f, set] = useState({ name: g?.name ?? "", target: g ? toInput(g.target_cents) : "", saved: g ? toInput(g.saved_cents) : "", monthly: g ? toInput(g.monthly_cents) : "", by: g?.target_date ?? "" });
  const [bad, setBad] = useState<Partial<Record<keyof typeof f, string>>>({});
  const toast = useToast();
  const save = useSend((v: object) => (g ? api("PUT", `/goals/${g.id}`, v) : api("POST", "/goals", v)), { done: "Goal saved.", onDone: onClose });
  const back = useSend(() => api("POST", "/goals", { name: g!.name, target_cents: g!.target_cents, saved_cents: g!.saved_cents, monthly_cents: g!.monthly_cents, target_date: g!.target_date }));
  const remove = useSend(() => api("DELETE", `/goals/${g!.id}`), { onDone: () => { onClose(); toast.show(`${g!.name} removed.`, { undo: () => back.mutate() }); } });
  const input = (k: keyof typeof f) => ({ value: f[k], onChangeText: (v: string) => { set({ ...f, [k]: v }); setBad({ ...bad, [k]: undefined }); }, error: bad[k] });
  const submit = () => {
    const target = parseCents(f.target), saved = parseCents(f.saved || "0"), monthly = parseCents(f.monthly || "0");
    const b = { name: f.name.trim() ? undefined : "Give it a name.", target: target && target > 0 ? undefined : "Enter an amount like 5000.", saved: saved != null && saved >= 0 ? undefined : "Enter an amount like 200.", monthly: monthly != null && monthly >= 0 ? undefined : "Enter an amount like 200.", by: !f.by || isDay(f.by) ? undefined : "Use a date like 2027-06-01." };
    setBad(b);
    if (!Object.values(b).some(Boolean)) save.mutate({ name: f.name.trim(), target_cents: target, saved_cents: saved, monthly_cents: monthly, target_date: f.by || null });
  };
  return (
    <Sheet open onClose={onClose} title={g ? "Edit goal" : "New goal"} footer={<><Button label="Save" busy={save.isPending} onPress={submit} />{g ? <Button kind="plain" label="Remove goal" busy={remove.isPending} onPress={() => remove.mutate()} /> : null}</>}>
      <Field label="Name" {...input("name")} maxLength={80} />
      <Field label="Target" prefix="$" inputMode="decimal" {...input("target")} />
      <Field label="Saved so far" prefix="$" inputMode="decimal" {...input("saved")} hint="Update this when you move money. Headroom doesn’t move it for you." />
      <Field label="Set aside each month" prefix="$" inputMode="decimal" {...input("monthly")} />
      <Field label="By (optional)" date {...input("by")} />
    </Sheet>
  );
}

function BillsTab() {
  const { c } = useTheme();
  const q = useApi<Bills>("/bills");
  const toast = useToast();
  const [add, setAdd] = useState(false);
  const undo = useSend((key: string) => api("POST", "/bills/decide", { key, status: "detected" }));
  const hide = useSend((s: Series) => (s.status === "manual" ? api("DELETE", `/bills?key=${encodeURIComponent(s.key)}`) : api("POST", "/bills/decide", { key: s.key, status: "dismissed" })), {
    onDone: (_, s) => toast.show(s.status === "manual" ? `${s.name} deleted.` : `${s.name} is no longer counted as a bill.`, s.status === "manual" ? {} : { undo: () => undo.mutate(s.key) }),
  });
  return (
    <>
      <Load q={q} rows={6}>{(d) => (
        <Columns
          left={<Card>
            <Head title="Repeating bills" sub={d.series.length ? `About ${money(d.monthly_cents)} a month` : undefined} right={<Button small kind="soft" icon={Plus} label="Add" hint="Add a bill" onPress={() => setAdd(true)} />} />
            {d.series.length === 0 ? <Empty title="No bills found yet" text="Bills appear after they’ve repeated a few times. Add rent or anything else you already know about." action={<Button label="Add a bill" onPress={() => setAdd(true)} />} /> : d.series.map((s) => (
              <View key={s.key} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, borderTopWidth: 1, borderColor: c.line, paddingVertical: 8 }}>
                <View style={{ flexGrow: 1, flexBasis: 170 }}>
                  <Txt w="semi">{s.name}</Txt>
                  <Txt size="sm" color="soft" num>Every {EVERY[s.every] ?? s.every}, next {day(s.next_date)}{s.previous_cents ? `. Was ${money(s.previous_cents)}` : ""}{s.status === "manual" ? ". Added by you" : ""}</Txt>
                </View>
                <Txt w="bold" num>{money(s.cents)}</Txt>
                <Button small kind="plain" label={s.status === "manual" ? "Delete" : "Not a bill"} hint={`${s.status === "manual" ? "Delete" : "Not a bill:"} ${s.name}`} onPress={() => hide.mutate(s)} />
              </View>
            ))}
            {d.dismissed.length ? <Button small kind="plain" label={`Bring back ${plural(d.dismissed.length, "hidden bill")}`} onPress={() => d.dismissed.forEach((k) => undo.mutate(k))} /> : null}
          </Card>}
          right={<Card>
            <Head title="Coming up" />
            <Lines>{[...d.calendar.map((x) => ({ ...x, pay: false })), ...d.paydays.map((x) => ({ date: x, cents: 0, label: "Payday", pay: true }))].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 14).map((x, i) => <Row key={`${x.date}${x.label}${i}`} title={x.label} sub={day(x.date, { weekday: true })} value={x.pay ? "Income" : money(x.cents)} valueColor={x.pay ? "good" : "ink"} />)}</Lines>
            {d.calendar.length + d.paydays.length === 0 ? <Txt color="soft">Nothing expected yet.</Txt> : null}
          </Card>}
        />
      )}</Load>
      {add ? <BillSheet onClose={() => setAdd(false)} /> : null}
    </>
  );
}
function BillSheet({ onClose }: { onClose: () => void }) {
  const [f, set] = useState({ name: "", amount: "", next: "" });
  const [every, setEvery] = useState<"weekly" | "biweekly" | "monthly" | "quarterly" | "yearly">("monthly");
  const [bad, setBad] = useState<Partial<Record<keyof typeof f, string>>>({});
  const save = useSend((v: object) => api("POST", "/bills", v), { done: "Bill added.", onDone: onClose });
  const input = (k: keyof typeof f) => ({ value: f[k], onChangeText: (v: string) => { set({ ...f, [k]: v }); setBad({ ...bad, [k]: undefined }); }, error: bad[k] });
  return (
    <Sheet open onClose={onClose} title="Add a bill" footer={<Button label="Add bill" busy={save.isPending} onPress={() => {
      const cents = parseCents(f.amount);
      const b = { name: f.name.trim() ? undefined : "Give it a name.", amount: cents && cents > 0 ? undefined : "Enter an amount like 1500.", next: isDay(f.next) ? undefined : "Enter the next due date." };
      setBad(b);
      if (!Object.values(b).some(Boolean)) save.mutate({ name: f.name.trim(), amount_cents: cents, every, next_date: f.next });
    }} />}>
      <Field label="Name" {...input("name")} maxLength={80} />
      <Field label="Amount" prefix="$" inputMode="decimal" {...input("amount")} />
      <View style={{ gap: 6 }}><Txt size="sm" w="bold">Repeats every</Txt><Segmented label="Repeats every" value={every} onChange={setEvery} options={[{ value: "weekly", label: "Week" }, { value: "biweekly", label: "Two weeks" }, { value: "monthly", label: "Month" }, { value: "quarterly", label: "Quarter" }, { value: "yearly", label: "Year" }]} /></View>
      <Field label="Next due" date {...input("next")} />
    </Sheet>
  );
}
