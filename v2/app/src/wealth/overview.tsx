import { useRouter } from "expo-router";
import { Pencil, Plus } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { useApi, useSend } from "@/lib/data";
import { axisCents, ago, day, dollars, isDay, money, parseCents, percent, toInput } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import type { Connection, Holding, NetWorth, Portfolio, Room } from "@/lib/types";
import { Banner, Button, Card, Columns, Empty, Field, Head, IconButton, Lines, Load, Row, Sheet, Tag, Txt, useToast } from "@/ui";
import { LineChart } from "@/ui/charts";
import { HealthTag } from "@/ui/health";

export function Overview() {
  return <Columns left={<><Worth /><Holdings /></>} right={<><Accounts /><RoomCard /></>} />;
}
function Worth() {
  const q = useApi<NetWorth>("/net-worth");
  return (
    <Card>
      <Head title="Net worth" />
      <Load q={q} rows={6}>{(d) => (
        <>
          <Txt size="xxl" w="heavy" num>{money(d.net_cents)}</Txt>
          <Txt color="soft" num>{money(d.cash_cents)} cash, {d.invested_cents == null ? "investments unavailable" : `${money(d.invested_cents)} invested`}, {money(d.debt_cents)} owed</Txt>
          {!d.complete ? <Banner title="Investments are missing from this total">The investing service didn’t answer, so this shows cash and debts only.</Banner> : null}
          {d.unconverted.length ? <Banner title={`${d.unconverted.join(", ")} left out`}>There’s no recent exchange rate for these accounts.</Banner> : null}
          {d.history.length > 1
            ? <LineChart axis={axisCents} label="Net worth" names={["Net worth"]} format={(v) => money(v, { round: true })} formatX={(x) => day(x)} data={d.history.map((h) => ({ x: h.date, y: h.cents }))} />
            : <Txt color="soft">A point is saved each day, starting today. Your chart appears tomorrow.</Txt>}
        </>
      )}</Load>
    </Card>
  );
}
export const signed = (n: number | null) => (n == null ? "ink" : n < 0 ? "bad" : n > 0 ? "good" : "ink");
function Holdings() {
  const { c } = useTheme();
  const q = useApi<Portfolio>("/v1/invest/portfolio");
  const list = useApi<Holding[]>("/v1/invest/holdings");
  const [edit, setEdit] = useState<Holding | "new" | "cash" | null>(null);
  const refresh = useSend(() => api("POST", "/v1/invest/sync"), { done: "Prices updated." });
  const manual = (list.data ?? []).filter((h) => !h.is_synced);
  return (
    <Card>
      <Head title="Holdings" right={<Button small kind="soft" icon={Plus} label="Add" hint="Add a holding" onPress={() => setEdit("new")} />} />
      <Load q={q} rows={5}>{(d) => !d.account || d.positions.length === 0 ? (
        <Empty title="No holdings yet" text="Add what you own, or connect a brokerage under Orders to keep it up to date." action={<Button label="Add a holding" onPress={() => setEdit("new")} />} />
      ) : (
        <>
          <View>
            <Txt size="xl" w="heavy" num>{dollars(d.account.equity)}</Txt>
            <Txt color={signed(d.account.unrealized_pl)} w="semi" num>{dollars(d.account.unrealized_pl, { sign: true })} ({percent(d.account.unrealized_pl_pct, 1, true)}) since you bought</Txt>
            {d.account.day_pl != null ? <Txt size="sm" color="soft" num>{dollars(d.account.day_pl, { sign: true })} on the last trading day</Txt> : null}
          </View>
          {d.positions.map((p) => {
            const own = manual.find((h) => h.symbol === p.symbol);
            return (
              <View key={p.symbol} style={{ flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderColor: c.line, paddingVertical: 8 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt w="bold">{p.symbol} <Txt size="sm" color="soft">{percent(p.weight, 0)}</Txt></Txt>
                  <Txt size="sm" color="soft" num numberOfLines={2}>{p.name ? `${p.name}, ` : ""}{p.qty} at {p.price.toFixed(2)} {p.currency}</Txt>
                </View>
                <View style={{ alignItems: "flex-end" }}><Txt w="bold" num>{dollars(p.market_value)}</Txt><Txt size="sm" color={signed(p.unrealized_pl)} num>{dollars(p.unrealized_pl, { sign: true })}</Txt></View>
                {own ? <IconButton icon={Pencil} label={`Edit ${p.symbol}`} onPress={() => setEdit(own)} /> : null}
              </View>
            );
          })}
          <Row title="Cash to invest" value={dollars(d.account.cash)} onPress={() => setEdit("cash")} label="Edit cash to invest" last />
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            <Button small kind="soft" label="Update prices" busy={refresh.isPending} onPress={() => refresh.mutate()} />
            <Txt size="sm" color="soft">{d.prices_as_of ? `Prices from ${day(d.prices_as_of)}` : "No prices yet"}{d.stale_symbols.length ? `. No recent price for ${d.stale_symbols.join(", ")}` : ""}</Txt>
          </View>
          <Txt size="sm" color="soft">These are the same holdings as in AI Finance. Changing them here changes them there.</Txt>
        </>
      )}</Load>
      {edit === "cash" ? <CashSheet now={q.data?.account?.cash ?? 0} onClose={() => setEdit(null)} /> : edit ? <HoldingSheet h={edit === "new" ? null : edit} onClose={() => setEdit(null)} /> : null}
    </Card>
  );
}
function HoldingSheet({ h, onClose }: { h: Holding | null; onClose: () => void }) {
  const toast = useToast();
  const [f, set] = useState({ symbol: h?.symbol ?? "", qty: h ? String(h.qty) : "", cost: h ? String(h.avg_cost) : "" });
  const [bad, setBad] = useState<Partial<typeof f>>({});
  const save = useSend((v: object) => api("PUT", "/v1/invest/holdings", v), { done: "Holding saved.", onDone: onClose });
  const back = useSend(() => api("PUT", "/v1/invest/holdings", { symbol: h!.symbol, qty: h!.qty, avg_cost: h!.avg_cost }));
  const remove = useSend(() => api("DELETE", `/v1/invest/holdings/${h!.id}`), { onDone: () => { onClose(); toast.show(`${h!.symbol} removed.`, { undo: () => back.mutate() }); } });
  const input = (k: keyof typeof f) => ({ value: f[k], onChangeText: (v: string) => { set({ ...f, [k]: v }); setBad({ ...bad, [k]: undefined }); }, error: bad[k] });
  const submit = () => {
    const qty = Number(f.qty), cost = Number(f.cost.replace(/[$,]/g, ""));
    const b = { symbol: f.symbol.trim() ? undefined : "Enter a symbol like XEQT.TO.", qty: qty > 0 ? undefined : "Enter how many you own.", cost: f.cost !== "" && cost >= 0 ? undefined : "Enter what you paid per share." };
    setBad(b);
    if (!Object.values(b).some(Boolean)) save.mutate({ symbol: f.symbol.trim().toUpperCase(), qty, avg_cost: cost });
  };
  return (
    <Sheet open onClose={onClose} title={h ? h.symbol : "Add a holding"} footer={<><Button label="Save" busy={save.isPending} onPress={submit} />{h ? <Button kind="plain" label="Remove holding" busy={remove.isPending} onPress={() => remove.mutate()} /> : null}</>}>
      {h ? null : <Field label="Symbol" autoCapitalize="characters" {...input("symbol")} hint="Add .TO for shares listed in Toronto." maxLength={16} />}
      <Field label="Shares" inputMode="decimal" {...input("qty")} />
      <Field label="Average price paid" prefix="$" inputMode="decimal" {...input("cost")} hint="Per share, in the currency it trades in." />
    </Sheet>
  );
}
function CashSheet({ now, onClose }: { now: number; onClose: () => void }) {
  const [v, set] = useState(String(now));
  const cents = parseCents(v);
  const save = useSend(() => api("PUT", "/v1/invest/cash", { cash: cents! / 100 }), { done: "Cash saved.", onDone: onClose });
  return <Sheet open onClose={onClose} title="Cash to invest" footer={<Button label="Save" disabled={cents == null || cents < 0} busy={save.isPending} onPress={() => save.mutate()} />}><Field label="Cash in your investment account" prefix="$" inputMode="decimal" value={v} onChangeText={set} /></Sheet>;
}
function Accounts() {
  const router = useRouter();
  const q = useApi<{ connections: Connection[] }>("/connections");
  return (
    <Card>
      <Head title="Accounts" right={<Button small kind="soft" icon={Plus} label="Add" hint="Add an account" onPress={() => router.push("/import")} />} />
      <Load q={q}>{(d) => d.connections.length === 0 ? <Txt color="soft">No accounts yet.</Txt> : d.connections.map((x) => (
        <View key={x.id} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}><Txt w="bold">{x.name}</Txt><HealthTag health={x.health} /></View>
          <Txt size="sm" color="soft">{x.kind === "manual" ? "Imported" : "Updated"} {ago(x.updated_at)}</Txt>
          <Lines>{x.accounts.map((a, i) => <Row key={a.id} last={i === x.accounts.length - 1} title={a.name} sub={a.type === "credit" || a.type === "loan" ? "Owed" : a.mask ? `Ends in ${a.mask}` : undefined} value={`${money(a.native_cents)}${a.currency === "CAD" ? "" : ` ${a.currency}`}`} />)}</Lines>
        </View>
      ))}</Load>
    </Card>
  );
}
const PLANS = { TFSA: "Tax-Free Savings Account", RRSP: "Registered Retirement Savings Plan", FHSA: "First Home Savings Account" } as const;
function RoomCard() {
  const q = useApi<Room[]>("/room");
  const [edit, setEdit] = useState<keyof typeof PLANS | null>(null);
  return (
    <Card>
      <Head title="Contribution room" sub="Enter your room from CRA My Account. Headroom doesn’t estimate it." />
      <Load q={q}>{(rooms) => <Lines>{(Object.keys(PLANS) as (keyof typeof PLANS)[]).map((p, i) => {
        const r = rooms.find((x) => x.plan === p);
        return (
          <View key={p}>
            <Row last={i === 2 && !r} title={p} sub={r ? `As of ${day(r.as_of, { year: true })}` : PLANS[p]} value={r ? (r.left_cents < 0 ? `${money(-r.left_cents)} over` : `${money(r.left_cents)} left`) : "Add"} valueColor={r ? (r.left_cents < 0 ? "bad" : "ink") : "primary"} onPress={() => setEdit(p)} label={`${p} room. ${r ? "Edit" : "Add"}`} />
            {r?.left_cents != null && r.left_cents < 0 ? <Tag tone="bad" label="Over your room. CRA may charge a penalty" /> : r?.outdated ? <Tag tone="warn" label="Room changes each January. Check it with CRA" /> : null}
          </View>
        );
      })}</Lines>}</Load>
      {edit ? <RoomSheet plan={edit} r={q.data?.find((x) => x.plan === edit)} onClose={() => setEdit(null)} /> : null}
    </Card>
  );
}
function RoomSheet({ plan, r, onClose }: { plan: keyof typeof PLANS; r?: Room; onClose: () => void }) {
  const [f, set] = useState({ room: r ? toInput(r.room_cents) : "", as_of: r?.as_of ?? "", put: r ? toInput(r.contributed_cents) : "" });
  const [bad, setBad] = useState<Partial<typeof f>>({});
  const save = useSend((v: object) => api("PUT", `/room/${plan}`, v), { done: `${plan} room saved.`, onDone: onClose });
  const remove = useSend(() => api("DELETE", `/room/${plan}`), { done: `${plan} room removed.`, onDone: onClose });
  const input = (k: keyof typeof f) => ({ value: f[k], onChangeText: (v: string) => { set({ ...f, [k]: v }); setBad({ ...bad, [k]: undefined }); }, error: bad[k] });
  return (
    <Sheet open onClose={onClose} title={`${plan} room`} footer={<><Button label="Save" busy={save.isPending} onPress={() => {
      const room = parseCents(f.room), put = parseCents(f.put || "0");
      const b = { room: room != null && room >= 0 ? undefined : "Enter the amount from CRA.", as_of: isDay(f.as_of) ? undefined : "Enter the date CRA shows.", put: put != null && put >= 0 ? undefined : "Enter an amount like 500." };
      setBad(b);
      if (!Object.values(b).some(Boolean)) save.mutate({ room_cents: room, as_of: f.as_of, contributed_cents: put });
    }} />{r ? <Button kind="plain" label="Remove" busy={remove.isPending} onPress={() => remove.mutate()} /> : null}</>}>
      <Field label="Room shown by CRA" prefix="$" inputMode="decimal" {...input("room")} />
      <Field label="As of" date {...input("as_of")} />
      <Field label="Put in since then" prefix="$" inputMode="decimal" {...input("put")} hint="Across every bank and broker." />
    </Sheet>
  );
}
