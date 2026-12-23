import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { useApi, useSend } from "@/lib/data";
import { ago, dollars, money, parseCents, percent, plainReason } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import type { ActionRun, DeployPlan, Order, Portfolio, Today } from "@/lib/types";
import { Banner, Button, Card, Check, Columns, Field, Head, Load, Segmented, Tag, Txt } from "@/ui";

type Sizing = "shares" | "dollars";
const SIZES = [{ value: "shares" as const, label: "Whole shares" }, { value: "dollars" as const, label: "Dollar amounts" }];
const sure = (n: number) => (n >= 0.7 ? "Strong signal" : n >= 0.55 ? "Moderate signal" : "Weak signal");
export function Invest({ amount }: { amount?: string }) {
  return <Columns ratio={[1, 1]} left={<NewMoney start={amount} />} right={<Existing />} />;
}
const Source = ({ s, note }: { s: string; note?: string | null }) => <Tag label={s === "ai" ? "AI and price signals" : s === "mixed" ? "Partly AI, partly price rules" : "Price rules only"} tone={note || s !== "ai" ? "warn" : "soft"} />;

function NewMoney({ start }: { start?: string }) {
  const router = useRouter();
  const { c } = useTheme();
  const today = useApi<Today>("/today");
  const [amount, setAmount] = useState(start ?? "");
  const [sizing, setSizing] = useState<Sizing>("shares");
  const [error, setError] = useState<string | null>(null);
  const [out, setOut] = useState<string[]>([]);
  const plan = useSend<object, DeployPlan>((v) => api("POST", "/v1/invest/deploy/propose", v), { onDone: () => setOut([]) });
  const accept = useSend((v: object) => api("POST", "/v1/invest/deploy/accept", v), { done: "Draft orders saved. Nothing has been bought.", onDone: () => router.setParams({ tab: "orders" }) });
  const orders = useApi<Order[]>("/v1/invest/orders/proposed");
  // Drafts already waiting have a claim on the same cash.
  const waiting = Math.round((orders.data ?? []).filter((o) => o.side === "buy" && o.status === "proposed").reduce((n, o) => n + o.est_value, 0) * 100);
  const safe = Math.max(0, (today.data?.safe_to_invest_cents ?? 0) - waiting);
  const cents = parseCents(amount);
  const d = plan.data;
  const chosen = d?.picks.filter((p) => !out.includes(p.symbol)) ?? [];
  return (
    <Card>
      <Head title="Invest new money" sub="Get a draft you can change. Nothing is bought until you approve an order." />
      <Field label="Amount" prefix="$" inputMode="decimal" value={amount} onChangeText={(v) => { setAmount(v); setError(null); }} error={error} hint={today.data?.headroom.status === "ok" ? `${safe > 0 ? `${money(safe, { round: true })} looks spare in your forecast` : "Your forecast shows no spare cash right now"}${waiting ? `, after ${money(waiting, { round: true })} in draft orders` : ""}.` : undefined} />
      {cents != null && today.data?.headroom.status === "ok" && cents > safe ? <Banner title="More than your spare cash">Investing this much could leave you short of a bill or your buffer.</Banner> : null}
      <Segmented label="Size orders by" value={sizing} onChange={setSizing} options={SIZES} />
      {sizing === "dollars" ? <Txt size="sm" color="soft">Dollar amounts need a broker that sells part shares. You place these yourself.</Txt> : null}
      <Button label={d ? "Draft again" : "Draft a plan"} busy={plan.isPending} onPress={() => { if (!cents || cents <= 0) setError("Enter an amount like 500."); else plan.mutate({ amount: cents / 100, sizing }); }} />
      {plan.isPending ? <Txt color="soft">Comparing investments. This can take a minute or two.</Txt> : null}
      {d ? (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}><Txt w="bold" num>{dollars(d.invested)} in, {dollars(d.cash_remaining)} left as cash</Txt><Source s={d.source} /></View>
          {d.note ? <Txt color="soft">{d.note}</Txt> : null}
          {d.picks.map((p) => (
            <View key={p.symbol} style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 8 }}>
              <Check label={`${p.symbol}, ${dollars(p.est_value)}`} sub={`${p.name ? `${p.name}. ` : ""}${d.sizing === "shares" ? `${p.qty} at ${dollars(p.price)}. ` : ""}${sure(p.confidence)}.`} value={!out.includes(p.symbol)} onChange={(v) => setOut(v ? out.filter((s) => s !== p.symbol) : [...out, p.symbol])} />
              <Txt size="sm" color="soft">{plainReason(p.rationale)}</Txt>
            </View>
          ))}
          {chosen.length ? <Txt>This money needs to be in your brokerage account before you buy. Headroom can’t move it for you.</Txt> : null}
          {chosen.length ? <Button label={`Save ${chosen.length === 1 ? "1 draft order" : `${chosen.length} draft orders`}`} busy={accept.isPending} onPress={() => accept.mutate({ sizing: d.sizing, orders: chosen.map((p) => ({ symbol: p.symbol, qty: p.qty, price: p.price, reason: p.rationale.slice(0, 500) })) })} /> : null}
          <Txt size="sm" color="soft">{d.disclaimer}</Txt>
        </View>
      ) : null}
    </Card>
  );
}

const DO = { EXIT: "Sell all", TRIM: "Sell some", ADD: "Buy more", NEW: "Buy new" } as const;
function Existing() {
  const router = useRouter();
  const { c } = useTheme();
  const book = useApi<Portfolio>("/v1/invest/portfolio");
  const [id, setId] = useState<string | null>(null);
  const [sizing, setSizing] = useState<Sizing>("shares");
  const [out, setOut] = useState<string[]>([]);
  const has = (book.data?.positions.length ?? 0) > 0;
  const latest = useApi<ActionRun | null>("/v1/invest/actions/runs/latest", { enabled: has && !id });
  const run = useApi<ActionRun>(`/v1/invest/actions/runs/${id}`, { enabled: id !== null, poll: (d) => (!d || d.status === "running" ? 3000 : false) });
  const now = id ? run.data : latest.data;
  const start = useSend<object, ActionRun>((v) => api("POST", "/v1/invest/actions/runs", v), { onDone: (r) => { setId(r.id); setOut([]); } });
  const accept = useSend((v: object) => api("POST", "/v1/invest/actions/accept", v), { done: "Draft orders saved. Nothing has been traded.", onDone: () => router.setParams({ tab: "orders" }) });
  const r = now?.result;
  const chosen = r?.actions.filter((a) => !out.includes(a.symbol)) ?? [];
  const working = start.isPending || now?.status === "running";
  return (
    <Card>
      <Head title="Check what you own" sub="See what to keep, trim or add to, with a reason for each." />
      <Load q={book}>{() => !has ? <><Txt color="soft">Add your holdings first, and Headroom can review them.</Txt><Button kind="soft" label="Add holdings" onPress={() => router.setParams({ tab: "overview" })} /></> : (
        <>
          <Segmented label="Size orders by" value={sizing} onChange={setSizing} options={SIZES} />
          <Button label={r ? "Check again" : "Check my holdings"} busy={working} onPress={() => start.mutate({ sizing })} />
          {working ? <Txt color="soft">Working through your holdings. You can leave this page and come back.</Txt> : null}
          {now?.status === "failed" ? <Banner tone="bad" title="The check didn’t finish">{now.error ?? "Try again in a few minutes."}</Banner> : null}
          {r && now?.status === "done" ? (
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}><Txt size="sm" color="soft">Checked {ago(now.created_at)}</Txt><Source s={r.source} note={r.ai_note} /></View>
              <Txt>{r.factors?.breaches.length ? r.factors.breaches.reduce((n, b) => n.replace(b.message, ""), r.note).trim() : r.note}</Txt>
              {r.factors?.breaches.map((b) => <Banner key={b.message} title={b.binding ? "The plan was cut back to limit risk" : "Risk to know about"}>{plainReason(b.message)}</Banner>)}
              {r.actions.map((a) => (
                <View key={a.symbol} style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 8 }}>
                  <Check label={`${DO[a.action]}: ${a.symbol}, ${dollars(a.amount)}`} sub={`${percent(a.current_weight)} of your portfolio now, ${percent(a.projected_weight)} after. ${sure(a.confidence)}.`} value={!out.includes(a.symbol)} onChange={(v) => setOut(v ? out.filter((s) => s !== a.symbol) : [...out, a.symbol])} />
                  <Txt size="sm" color="soft">{plainReason(a.reason)}</Txt>
                </View>
              ))}
              {chosen.length ? <Button label={`Save ${chosen.length === 1 ? "1 draft order" : `${chosen.length} draft orders`}`} busy={accept.isPending} onPress={() => accept.mutate({ sizing: r.sizing, orders: chosen.map((a) => ({ symbol: a.symbol, side: a.side, amount: a.amount, price: a.price, qty: a.qty, reason: a.reason.slice(0, 500) })) })} /> : null}
              {r.holds.length ? <><Txt w="bold">Keep as is</Txt>{r.holds.map((h) => <View key={h.symbol}><Txt w="semi">{h.symbol} <Txt size="sm" color="soft">{percent(h.weight, 0)}</Txt></Txt><Txt size="sm" color="soft">{plainReason(h.reason)}</Txt></View>)}</> : null}
              <Txt size="sm" color="soft">{r.disclaimer}</Txt>
            </View>
          ) : null}
        </>
      )}</Load>
    </Card>
  );
}
