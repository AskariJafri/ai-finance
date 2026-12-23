import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Platform, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError, message } from "@/lib/api";
import { useApi, useSend } from "@/lib/data";
import { ago, dollars, money, plainReason } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import type { Broker, Order, Room } from "@/lib/types";
import { Banner, Button, Card, Columns, Empty, Field, Head, Load, Row, Sheet, Tag, Txt, useToast } from "@/ui";

const STATUS: Record<string, [string, "soft" | "good" | "warn" | "bad" | "primary"]> = {
  proposed: ["Draft", "primary"], approved: ["Approved", "warn"], expired: ["Expired", "soft"], submitted: ["Sent to broker", "warn"], filled: ["Done", "good"], rejected: ["Declined", "soft"], failed: ["Failed", "bad"],
};
const isDraft = (o: Order) => o.status === "proposed";
const what = (o: Order) => `${o.side === "buy" ? "Buy" : "Sell"} ${o.qty != null ? `${o.qty} ${o.symbol}` : `${dollars(o.notional)} of ${o.symbol}`}`;

export function Orders() {
  const { c } = useTheme();
  const q = useApi<Order[]>("/v1/invest/orders/proposed");
  const brokers = useApi<Broker[]>("/v1/brokerage/connections");
  const [approve, setApprove] = useState<Order | null>(null);
  const [done, setDone] = useState<Order | null>(null);
  const decline = useSend((o: Order) => api("POST", `/v1/invest/orders/proposed/${o.id}/reject`), { done: "Draft declined." });
  const check = useSend((o: Order) => api("POST", `/v1/brokerage/orders/${o.id}/refresh`), { done: "Order checked." });
  const canTrade = (brokers.data ?? []).some((b) => b.trading_enabled);
  return (
    <>
    <Columns
      left={<Card>
        <Head title="Your orders" />
        <Load q={q} rows={5}>{(all) => all.length === 0 ? <Empty title="No orders yet" text="Drafts you save from Invest or Analysis wait here for your decision." /> : [...all].sort((a, b) => Number(isDraft(b)) - Number(isDraft(a)) || b.created_at.localeCompare(a.created_at)).map((o) => {
          const [label, tone] = STATUS[o.status] ?? [o.status, "soft" as const];
          return (
            <View key={o.id} style={{ gap: 6, borderTopWidth: 1, borderColor: c.line, paddingVertical: 12 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}><Txt w="bold" num>{what(o)}</Txt><Tag label={label} tone={tone} /></View>
              <Txt size="sm" color="soft" num>About {dollars(o.est_value)} CAD, {ago(o.created_at)}</Txt>
              {o.reason ? <Txt size="sm">{plainReason(o.reason)}</Txt> : null}
              {o.status_detail ? <Txt size="sm" color={o.status === "failed" ? "bad" : "soft"}>{o.status_detail}</Txt> : null}
              {isDraft(o) ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {canTrade && o.qty != null ? <Button small label="Review and approve" hint={`Review and approve: ${what(o)}`} onPress={() => setApprove(o)} /> : null}
                  <Button small kind="soft" label="I placed this myself" hint={`I placed this myself: ${what(o)}`} onPress={() => setDone(o)} />
                  <Button small kind="plain" label="Decline" hint={`Decline: ${what(o)}`} disabled={decline.isPending} onPress={() => decline.mutate(o)} />
                </View>
              ) : o.status === "submitted" ? <Button small kind="soft" label="Check status" busy={check.isPending} onPress={() => check.mutate(o)} /> : null}
            </View>
          );
        })}</Load>
      </Card>}
      right={<BrokerCard q={brokers} />}
    />
    {approve ? <ApproveSheet o={approve} broker={(brokers.data ?? []).find((b) => b.trading_enabled && b.status === "active")} onClose={() => setApprove(null)} /> : null}
    {done ? <PlacedSheet o={done} onClose={() => setDone(null)} /> : null}
    </>
  );
}
function BrokerCard({ q }: { q: ReturnType<typeof useApi<Broker[]>> }) {
  const [opened, setOpened] = useState(false);
  const link = useSend<void, { portal_url: string }>(() => api("POST", "/v1/brokerage/link", { redirect_uri: Platform.OS === "web" ? `${window.location.origin}/wealth?tab=orders` : Linking.createURL("wealth") }), {
    onDone: async (r) => { setOpened(true); if (Platform.OS === "web") window.open(r.portal_url, "_blank", "noopener,noreferrer"); else await WebBrowser.openBrowserAsync(r.portal_url); },
  });
  const finish = useSend<void, Broker[]>(() => api("POST", "/v1/brokerage/link/complete"), { done: "Brokerage accounts updated." });
  const sync = useSend(() => api("POST", "/v1/brokerage/sync"), { done: "Holdings updated from your broker." });
  return (
    <Card>
      <Head title="Brokerage" />
      <Load q={q}>{(all) => (
        <>
          {all.length === 0 ? <Txt color="soft">Connect a brokerage through SnapTrade to bring in your holdings. Without one, place trades yourself and mark them done here.</Txt> : all.map((b) => (
            <View key={b.id} style={{ gap: 4 }}>
              <Row last title={b.institution_name ?? b.account_name ?? "Brokerage"} sub={[b.account_name, b.number_masked].filter(Boolean).join(", ")} value={dollars(b.total_value)} />
              <Tag label={b.trading_enabled ? "Can place approved orders" : "View only"} tone={b.trading_enabled ? "primary" : "soft"} />
              <Txt size="sm" color="soft">Updated {ago(b.last_synced_at)}</Txt>
            </View>
          ))}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {all.length ? <Button small label="Update holdings" busy={sync.isPending} onPress={() => sync.mutate()} /> : null}
            <Button small kind={all.length ? "soft" : "primary"} label={all.length ? "Connect another" : "Connect a brokerage"} busy={link.isPending} onPress={() => link.mutate()} />
            {opened ? <Button small kind="soft" label="I’ve finished connecting" busy={finish.isPending} onPress={() => finish.mutate()} /> : null}
          </View>
          <Txt size="sm" color="soft">Matching holdings are updated from your broker, here and in AI Finance. Others you typed in stay until you remove them in Overview, so check for doubles.</Txt>
        </>
      )}</Load>
    </Card>
  );
}
function ApproveSheet({ o, broker, onClose }: { o: Order; broker?: Broker; onClose: () => void }) {
  const toast = useToast();
  const client = useQueryClient();
  const room = useApi<Room[]>("/room");
  const [problem, setProblem] = useState<{ text: string; unsure: boolean } | null>(null);
  const send = useSend<boolean, Order>((checked) => api("POST", `/orders/${o.id}/approve`, { confirm: true, checked_broker: checked }), {
    quiet: true,
    onDone: (r) => {
      // The request can succeed while the broker says no.
      if (r.status === "failed" || r.status === "rejected") return setProblem({ text: r.status_detail ?? "Your broker didn’t accept this order.", unsure: false });
      toast.show(r.status === "filled" ? "Order filled." : "Order sent to your broker.");
      onClose();
    },
    onError: (e) => { setProblem({ text: message(e), unsure: e instanceof ApiError && e.code === "order_unknown" }); void client.invalidateQueries(); },
  });
  const buying = o.side === "buy";
  const plan = (["TFSA", "RRSP", "FHSA"] as const).find((p) => broker?.account_name?.toUpperCase().includes(p));
  const left = room.data?.find((x) => x.plan === plan)?.left_cents;
  const short = buying && broker ? o.est_value - broker.cash : 0;
  return (
    <Sheet open onClose={onClose} title={`${what(o)}?`} footer={problem && !problem.unsure ? <Button label="Close" onPress={onClose} /> : <><Button kind={buying ? "primary" : "danger"} label={problem ? "I checked, it isn’t there. Send it" : what(o)} busy={send.isPending} onPress={() => send.mutate(Boolean(problem))} /><Button kind="plain" label="Go back" onPress={onClose} /></>}>
      {problem ? <View role="alert"><Banner tone={problem.unsure ? "warn" : "bad"} title={problem.unsure ? "Check your broker first" : "This order wasn’t placed"}>{problem.text}</Banner></View> : null}
      <View><Txt size="xl" w="heavy" num>About {dollars(o.est_value)} CAD</Txt>{broker ? <Txt color="soft" num>In {[broker.institution_name, broker.account_name, broker.number_masked].filter(Boolean).join(" ")}, which has {dollars(broker.cash)} {broker.currency} in cash</Txt> : null}</View>
      {short > 0 ? <Banner title={`About ${dollars(short, { round: true })} short`}>Move money into this account first, or your broker may turn the order down.</Banner> : null}
      {buying && left != null && left <= 0 ? <Banner tone="bad" title={`Your ${plan} looks full`}>{left < 0 ? `By your own figures it’s ${money(-left)} over the limit. The CRA charges a penalty on money above it. Buying with cash already inside the account doesn’t use more room, but adding new money does.` : "By your own figures there’s no contribution room left. Buying with cash already inside is fine, but adding new money would go over the limit."}</Banner> : null}
      {!problem ? <Banner title="This places a real order">It goes to your broker as soon as you press the button and may not be reversible. The final price can differ from this estimate.</Banner> : null}
      {o.reason ? <Txt>{plainReason(o.reason)}</Txt> : null}
    </Sheet>
  );
}
function PlacedSheet({ o, onClose }: { o: Order; onClose: () => void }) {
  const [price, setPrice] = useState("");
  const n = Number(price.replace(/[$,]/g, ""));
  const bad = price !== "" && !(n > 0);
  const send = useSend(() => api("POST", `/v1/invest/orders/proposed/${o.id}/executed`, { fill_price: price ? n : null }), { done: "Holdings updated.", onDone: onClose });
  return (
    <Sheet open onClose={onClose} title={what(o)} footer={<Button label="Update my holdings" disabled={bad} busy={send.isPending} onPress={() => send.mutate()} />}>
      <Txt>This updates your holdings only. It doesn’t place an order.</Txt>
      <Field label="Price per share (optional)" prefix="$" inputMode="decimal" value={price} onChangeText={setPrice} hint="Leave empty to use the estimate." error={bad ? "Enter a price like 32.15." : null} />
    </Sheet>
  );
}
