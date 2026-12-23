import { useLocalSearchParams, useRouter } from "expo-router";
import { Download } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { apiText, message } from "@/lib/api";
import { useApi } from "@/lib/data";
import { useEdit } from "@/lib/edits";
import { saveFile } from "@/lib/file";
import { day, money, parseCents, plural, toInput } from "@/lib/format";
import type { Category, Txn, TxnPage } from "@/lib/types";
import { Button, Card, Check, Empty, Field, Load, Page, Row, Segmented, Sheet, Tag, Txt, useToast } from "@/ui";
import { CategorySheet, useCategories } from "@/ui/picker";

type Kind = "all" | "out" | "in" | "uncategorized";
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
export default function ActivityScreen() {
  const router = useRouter();
  const toast = useToast();
  // Filters live in the address, so a view can be bookmarked and Back works.
  const p = useLocalSearchParams<{ q?: string; kind?: Kind; category?: string; account?: string }>();
  const kind = (one(p.kind) || "all") as Kind, category = one(p.category), account = one(p.account);
  const [text, setText] = useState(one(p.q));
  const [limit, setLimit] = useState(50);
  const [cats, setCats] = useState(false);
  const [accounts, setAccounts] = useState(false);
  const [edit, setEdit] = useState<Txn | null>(null);
  const [saving, setSaving] = useState(false);
  const all = useCategories();
  useEffect(() => { const t = setTimeout(() => { if (text !== one(p.q)) router.setParams({ q: text }); }, 300); return () => clearTimeout(t); }, [text, p.q, router]);
  const search = new URLSearchParams({ kind, ...(one(p.q) ? { q: one(p.q) } : {}), ...(category ? { category } : {}), ...(account ? { account } : {}) }).toString();
  const q = useApi<TxnPage>(`/transactions?${search}&limit=${limit}`, { keep: true });
  const exportCsv = async () => {
    setSaving(true);
    try { await saveFile("headroom-transactions.csv", "text/csv", await apiText(`/transactions.csv?${search}`)); }
    catch (e) { toast.show(message(e), { bad: true }); }
    setSaving(false);
  };
  const acc = q.data?.accounts.find((a) => a.id === account);
  const filtered = Boolean(one(p.q) || category || account || kind !== "all");
  return (
    <Page narrow title="Activity" right={<Button small kind="soft" icon={Download} label="Export CSV" busy={saving} onPress={exportCsv} />}>
      <Field label="Search" value={text} onChangeText={setText} inputMode="search" hint="Name, note or amount" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <Segmented label="Type" value={kind} onChange={(k) => router.setParams({ kind: k })} options={[{ value: "all", label: "All" }, { value: "out", label: "Spending" }, { value: "in", label: "Income" }, { value: "uncategorized", label: "No category" }]} />
        <Button small kind={category ? "soft" : "plain"} label={all.data?.find((x) => x.id === category)?.name ?? "Category"} hint="Filter by category" onPress={() => setCats(true)} />
        <Button small kind={account ? "soft" : "plain"} label={acc?.name ?? "Account"} hint="Filter by account" onPress={() => setAccounts(true)} />
        {filtered ? <Button small kind="plain" label="Clear" hint="Clear all filters" onPress={() => { setText(""); router.setParams({ q: "", kind: "all", category: "", account: "" }); }} /> : null}
      </View>
      <Load q={q} rows={10}>{(d) => d.items.length === 0 ? (
        <Card><Empty title={filtered ? "Nothing matches" : "No transactions yet"} text={filtered ? "Try fewer filters or a shorter search." : "Connect a bank or import a CSV file to see your activity."} action={filtered ? undefined : <Button label="Add an account" onPress={() => router.push("/import")} />} /></Card>
      ) : (
        <>
          <Txt color="soft" num aria-live="polite">{plural(d.total, "transaction")}. {money(d.spend_cents)} spent, {money(d.income_cents)} income.</Txt>
          {byDay(d.items).map(([on, rows]) => (
            <View key={on} style={{ gap: 6 }}>
              <Txt h={2} size="sm" w="bold" color="soft">{day(on, { weekday: true, year: true })}</Txt>
              <Card style={{ paddingVertical: 6 }}>{rows.map((t, i) => <TxnRow key={`${t.id}:${t.part}`} t={t} last={i === rows.length - 1} onPress={() => setEdit(t)} />)}</Card>
            </View>
          ))}
          {d.items.length < d.total ? (limit < 200
            ? <Button kind="soft" label="Show more" busy={q.isFetching} onPress={() => setLimit(Math.min(200, limit + 50))} />
            : <Txt color="soft">Showing the latest 200. Search or filter to find older ones, or export them all.</Txt>) : null}
        </>
      )}</Load>
      <CategorySheet open={cats} onClose={() => setCats(false)} value={category} onPick={(x) => { setCats(false); router.setParams({ category: x.id }); }} />
      <Sheet open={accounts} onClose={() => setAccounts(false)} title="Choose an account">
        {(q.data?.accounts ?? []).map((a) => <Row key={a.id} title={a.name} sub={a.mask ? `Ends in ${a.mask}` : undefined} onPress={() => { setAccounts(false); router.setParams({ account: a.id }); }} />)}
      </Sheet>
      {edit ? <Editor key={edit.id} t={edit} parts={(q.data?.items ?? []).filter((x) => x.id === edit.id)} onClose={() => setEdit(null)} /> : null}
    </Page>
  );
}
function byDay(items: Txn[]) {
  const m = new Map<string, Txn[]>();
  for (const t of items) m.set(t.date, [...(m.get(t.date) ?? []), t]);
  return [...m];
}
const KIND: Record<string, string> = { transfer: "Transfer", none: "Not counted", refund: "Refund" };
function TxnRow({ t, onPress, last }: { t: Txn; onPress: () => void; last: boolean }) {
  const into = t.cents < 0;
  const what = t.excluded ? "Left out" : KIND[t.flow] ?? t.category?.name ?? "No category";
  const amount = money(-t.cents, { sign: true });
  return <Row last={last} onPress={onPress} label={`${t.display}, ${amount}, ${what}. Edit`} title={t.display}
    sub={[what, t.account, t.pending ? "Pending" : null, t.note].filter(Boolean).join(", ")}
    value={amount} valueColor={t.excluded ? "soft" : into && t.flow !== "transfer" ? "good" : "ink"} valueSub={t.currency !== "CAD" ? `${money(Math.abs(t.native_cents))} ${t.currency}` : undefined} />;
}

function Editor({ t, parts, onClose }: { t: Txn; parts: Txn[]; onClose: () => void }) {
  const split = parts.length > 1;
  const total = Math.abs(parts.reduce((s, x) => s + x.native_cents, 0)) || Math.abs(t.native_cents);
  const [note, setNote] = useState(t.note ?? "");
  const [excluded, setExcluded] = useState(t.excluded);
  const [cat, setCat] = useState(split ? null : t.category);
  const [remember, setRemember] = useState(false);
  const [rows, setRows] = useState<{ cat: { id: string; name: string } | null; amount: string }[] | null>(split ? parts.map((x) => ({ cat: x.category, amount: toInput(Math.abs(x.native_cents)) })) : null);
  const [pick, setPick] = useState<number | "main" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const edit = useEdit(onClose);
  const left = rows ? total - rows.reduce((s, r) => s + (parseCents(r.amount) ?? 0), 0) : 0;
  const ready = rows?.every((r) => r.cat && parseCents(r.amount)) ?? false;
  const onPick = (x: Category) => {
    if (pick === "main") setCat(x);
    else if (typeof pick === "number") setRows((r) => r!.map((y, i) => (i === pick ? { ...y, cat: x } : y)));
    setPick(null);
  };
  const save = () => {
    const sign = t.native_cents < 0 ? -1 : 1;
    if (rows && (left !== 0 || rows.some((r) => !r.cat || !parseCents(r.amount)))) { setError(left !== 0 ? `The parts must add up to ${money(total)}.` : "Give every part a category and an amount."); return; }
    const change = {
      ...(note.trim() !== (t.note ?? "") ? { note: note.trim() || null } : {}),
      ...(excluded !== t.excluded ? { excluded } : {}),
      ...(rows ? { splits: rows.map((r) => ({ category_id: r.cat!.id, amount_cents: sign * parseCents(r.amount)! })) } : split ? { splits: null } : {}),
      ...(!rows && cat && cat.id !== t.category?.id ? { category_id: cat.id } : {}),
    };
    if (Object.keys(change).length === 0 && !remember) return onClose();
    edit.mutate({ ids: [t.id], edit: remember && cat ? { ...change, category_id: cat.id } : change, remember: remember && !rows, said: "Saved." });
  };
  return (
    <>
      <Sheet open onClose={() => (pick === null ? onClose() : setPick(null))} title={t.display} footer={<><Button label="Save" busy={edit.isPending} onPress={save} /><Button kind="plain" label="Cancel" onPress={onClose} /></>}>
        <View style={{ gap: 4 }}>
          <Txt size="xl" w="heavy" num>{money(total)} {t.currency === "CAD" ? "" : t.currency}</Txt>
          <Txt color="soft">{[day(t.date, { weekday: true, year: true }), t.account, t.name !== t.display ? t.name : null].filter(Boolean).join(", ")}</Txt>
          {t.pending ? <Tag label="Pending" tone="warn" /> : null}
        </View>
        {rows ? (
          <View style={{ gap: 12 }}>
            {rows.map((r, i) => (
              <View key={i} style={{ gap: 6 }}>
                <Field label={`Part ${i + 1}`} prefix="$" inputMode="decimal" value={r.amount} onChangeText={(v) => { setError(null); setRows(rows.map((y, j) => (j === i ? { ...y, amount: v } : y))); }} />
                <Button small kind="soft" label={r.cat?.name ?? "Choose category"} hint={`Category for part ${i + 1}: ${r.cat?.name ?? "not chosen"}`} onPress={() => setPick(i)} />
              </View>
            ))}
            <Txt w="semi" color={left !== 0 ? "warn" : ready ? "good" : "soft"} num aria-live="polite">{left === 0 ? (ready ? "The parts add up." : "Give every part an amount and a category.") : left > 0 ? `${money(left)} left to assign` : `${money(-left)} too much`}</Txt>
            {error ? <Txt role="alert" color="bad" w="semi">{error}</Txt> : null}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Button small kind="soft" label="Add a part" onPress={() => setRows([...rows, { cat: null, amount: left > 0 ? toInput(left) : "" }])} />
              <Button small kind="plain" label="Don’t split" onPress={() => setRows(null)} />
            </View>
          </View>
        ) : (
          <>
            <Row last title="Category" value={cat?.name ?? "Choose"} valueColor="primary" onPress={() => setPick("main")} label={`Category: ${cat?.name ?? "none"}. Change`} />
            {t.merchant && cat ? <Check label={`Always use ${cat.name} for ${t.display}`} value={remember} onChange={setRemember} /> : null}
            <Button small kind="soft" label="Split between categories" onPress={() => setRows([{ cat, amount: toInput(total) }, { cat: null, amount: "" }])} />
          </>
        )}
        <Field label="Note" value={note} onChangeText={setNote} maxLength={500} />
        <Check label="Leave out of totals" sub="For money that isn’t really yours, such as a purchase you were paid back for." value={excluded} onChange={setExcluded} />
        <Txt size="sm" color="soft">Changes are kept in Headroom and don’t alter the original AI Finance app.</Txt>
      </Sheet>
      {pick !== null ? <CategorySheet open onClose={() => setPick(null)} onPick={onPick} value={pick === "main" ? cat?.id : undefined} /> : null}
    </>
  );
}
