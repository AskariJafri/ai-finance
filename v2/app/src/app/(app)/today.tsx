import { RefreshCw, Settings } from "lucide-react-native";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { useApi, useSend } from "@/lib/data";
import { useEdit } from "@/lib/edits";
import { axisCents, day, money, plural } from "@/lib/format";
import type { MonthRow, Today } from "@/lib/types";
import { Banner, Button, Card, Columns, Empty, Head, IconButton, Lines, Load, Page, Row, Segmented, Txt, useToast, useWide } from "@/ui";
import { Bars, LineChart } from "@/ui/charts";
import { useReconnect } from "@/ui/link";
import { HeadroomBar, HeadroomParts } from "@/ui/headroom";

type SyncResult = { ok: boolean; results: { name: string; ok: boolean; error?: string }[] };
export function useSync() {
  const toast = useToast();
  return useSend<void, SyncResult>(() => api("POST", "/sync"), { onDone: (r) => {
    const failed = r.results.filter((x) => !x.ok);
    if (failed.length) toast.show(`${failed.map((f) => f.name).join(", ")}: ${failed[0]?.error ?? "could not update"}`, { bad: true });
    else toast.show(r.results.length ? "Everything is up to date." : "No connected bank to update. Import a new file instead.");
  } });
}

export default function TodayScreen() {
  const router = useRouter();
  const wide = useWide();
  const q = useApi<Today>("/today");
  const sync = useSync();
  return (
    <Page title="Today" sub={q.data ? day(q.data.date, { weekday: true }) : " "} right={
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Button small kind="soft" icon={RefreshCw} label={sync.isPending ? "Updating" : "Update"} busy={sync.isPending} onPress={() => sync.mutate()} />
        {wide ? null : <IconButton icon={Settings} label="Settings" onPress={() => router.push("/settings")} />}
      </View>}>
      <Load q={q} rows={8}>{(d) => (
        <Columns
          left={<><Hero d={d} />{d.forecast.length > 0 && d.has_accounts ? <Forecast d={d} /> : null}</>}
          right={<>
            {d.review_count > 0 ? (
              <Card tone="tint">
                <Txt size="lg" w="bold">{plural(d.review_count, "thing")} to review</Txt>
                <Txt>Clearing these keeps your figures right.</Txt>
                <Button small label="Open review" onPress={() => router.push("/review")} />
              </Card>
            ) : null}
            {d.safe_to_invest_cents > 0 ? (
              <Card>
                <Head title="Spare cash" />
                <Txt><Txt w="bold" num>{money(d.safe_to_invest_cents, { round: true })}</Txt> of your safe-to-spend amount looks unneeded for the next two months.</Txt>
                <Txt size="sm" color="soft" num>It’s part of that figure, not extra. Investing it all would leave {money(Math.max(0, d.headroom.cents - d.safe_to_invest_cents), { round: true })} to spend{d.headroom.until_is_payday ? " before payday" : ""}.</Txt>
                <Button small kind="soft" label="See investing options" onPress={() => router.push({ pathname: "/wealth", params: { tab: "invest", amount: String(Math.floor(d.safe_to_invest_cents / 100)) } })} />
              </Card>
            ) : null}
            {d.has_accounts ? <Bills d={d} /> : null}
            {d.has_accounts ? <Month d={d} /> : null}
          </>}
        />
      )}</Load>
    </Page>
  );
}

function Hero({ d }: { d: Today }) {
  const router = useRouter();
  const wide = useWide();
  const sync = useSync();
  const link = useReconnect();
  const edit = useEdit();
  const h = d.headroom;
  if (h.status === "no_accounts") {
    return <Card><Empty title="Add an account to get started" text="Connect a bank or import a CSV file. Headroom needs about six weeks of transactions to find your paydays and bills." action={<Button label="Add an account" onPress={() => router.push("/import")} />} /></Card>;
  }
  if (h.status === "stale") {
    return (
      <Card>
        <Head title={d.refused_bank ? `${d.refused_bank} isn’t updating` : "Your figures are out of date"} />
        {d.refused_bank ? <Txt>The bank refused the last update, most likely because it wants you to sign in again. Your history stays.</Txt> : null}
        <Txt>The last update was {plural(d.data_age_days ?? 0, "day")} ago. A safe-to-spend amount would be a guess, so it’s hidden until your accounts update.</Txt>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>{d.refused_bank ? <Button label={`Sign in to ${d.refused_bank} again`} busy={link.busy} onPress={() => d.refused_bank_id && link.start(d.refused_bank_id)} /> : null}<Button kind={d.refused_bank ? "soft" : "primary"} label={d.refused_bank ? "Try again" : "Update now"} busy={sync.isPending} onPress={() => sync.mutate()} /><Button kind="soft" label="Import a file" onPress={() => router.push("/import")} /></View>
      </Card>
    );
  }
  const pay = d.likely_pay;
  const until = h.until_is_payday && h.until <= d.date ? "until today’s pay arrives" : h.until_is_payday ? `until payday on ${day(h.until, { weekday: true })}` : `until ${day(h.until, { weekday: true })}`;
  return (
    <Card label="Headroom" style={{ padding: wide ? 28 : 20 }}>
      <View>
        <Txt w="bold" color="soft">{h.cents < 0 ? "You may be short" : "Safe to spend"}</Txt>
        <Txt size={wide ? "hero" : "xxl"} w="heavy" num color={h.cents < 0 ? "bad" : "ink"} style={wide ? undefined : { fontSize: 46, lineHeight: 54 }}>{money(Math.abs(h.cents))}</Txt>
        <Txt color="soft">{h.cents < 0 ? `${until}, once bills and your buffer are covered` : h.days > 1 ? `${until}. That’s about ${money(h.per_day_cents, { round: true })} a day.` : `${until}.`}</Txt>
      </View>
      <HeadroomBar parts={h.parts} cents={h.cents} />
      <HeadroomParts parts={h.parts} cents={h.cents} />
      {h.status === "short_history" ? <Banner title={`Based on ${plural(d.history_days, "day")} of history`}>Some bills may not have shown up yet. Add any you know about in Plan.</Banner> : null}
      {pay ? (
        <Banner tone="primary" title={`Is ${pay.name} your pay?`} action={<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button small label="Yes, it’s my pay" busy={edit.isPending} onPress={() => edit.mutate({ ids: [pay.id], edit: { category_id: pay.category_id }, remember: true, said: `${pay.name} is now counted as pay.` })} />
          <Button small kind="plain" label="No, set my payday" onPress={() => router.push("/settings")} />
        </View>}>{`About ${money(pay.cents, { round: true })} arrives regularly. Without a payday, this figure covers the next 30 days instead.`}</Banner>
      ) : !h.until_is_payday ? <Banner tone="primary" title="No regular payday found" action={<Button small kind="plain" label="Set my payday" onPress={() => router.push("/settings")} />}>This figure covers the next 30 days instead.</Banner> : null}
      {d.unconverted.length ? <Banner title={`${d.unconverted.join(", ")} left out`}>There’s no recent exchange rate for these accounts, so they aren’t in this total.</Banner> : null}
    </Card>
  );
}

function Forecast({ d }: { d: Today }) {
  const [days, setDays] = useState<"30" | "60" | "90">("30");
  const max = d.forecast.length - 1;
  const n = Math.min(Number(days), max);
  const shown = d.forecast.slice(0, n + 1);
  const low = shown.reduce((a, b) => (b.mid < a.mid ? b : a));
  const pay = d.events.filter((e) => e.kind === "pay" && e.date <= (shown[shown.length - 1]?.date ?? "")).map((e) => ({ x: e.date, label: e.label }));
  return (
    <Card>
      <Head title="Cash ahead" />
      <Txt color="soft">Lowest point: <Txt w="bold" num color={low.mid < 0 ? "bad" : "ink"}>{money(low.mid, { round: true })}</Txt> on {day(low.date)}. Assumes about {money(d.everyday_cents, { round: true })} a day of everyday spending.</Txt>
      {max > 30 ? <Segmented label="Forecast length" value={days} onChange={setDays} options={[{ value: "30", label: "30 days" }, { value: "60", label: "60 days" }, { value: "90", label: "90 days" }]} /> : null}
      <LineChart axis={axisCents} label="Forecast cash balance" dashed zero band="Likely range" names={["Expected balance"]} marks={pay} format={(v) => money(v, { round: true })} formatX={(x) => day(x)} data={shown.map((p) => ({ x: p.date, y: p.mid, low: p.low, high: p.high }))} />
      {pay.length ? <Txt size="sm" color="soft">Green dots are expected paydays.</Txt> : null}
    </Card>
  );
}
function Bills({ d }: { d: Today }) {
  const router = useRouter();
  return (
    <Card>
      <Head title="Next two weeks" right={<Button small kind="plain" label="All bills" onPress={() => router.push({ pathname: "/plan", params: { tab: "bills" } })} />} />
      {d.next_bills.length ? <Lines>{d.next_bills.map((b, i) => <Row key={b.date + b.label} title={b.label} sub={day(b.date, { weekday: true })} value={money(b.cents)} last={i === d.next_bills.length - 1} />)}</Lines> : <Txt color="soft">No bills expected.</Txt>}
    </Card>
  );
}
function Month({ d }: { d: Today }) {
  const q = useApi<MonthRow[]>("/months?count=1");
  const diff = d.month.spend_cents - d.month.last_month_same_point_cents;
  return (
    <Card>
      <Head title="This month" />
      <View>
        <Txt size="xl" w="heavy" num>{money(d.month.spend_cents)}</Txt>
        <Txt color="soft">spent. {d.month.last_month_same_point_cents > 0 ? `${money(Math.abs(diff), { round: true })} ${diff > 0 ? "more" : "less"} than by this day last month.` : ""}</Txt>
      </View>
      <Load q={q}>{(m) => <Bars format={(v) => money(v, { round: true })} rows={(m[0]?.categories ?? []).filter((x) => x.cents > 0).slice(0, 5).map((x) => ({ key: x.name, name: x.name, value: x.cents }))} />}</Load>
    </Card>
  );
}
