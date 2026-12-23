import { Trash2 } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { useApi, useSend } from "@/lib/data";
import { dollars, percent } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import type { Paper, Watch } from "@/lib/types";
import { Button, Card, Columns, Field, Head, IconButton, Lines, Load, Row, Tag, Txt } from "@/ui";
import { signed } from "./overview";

export function Practice() { return <Columns left={<Account />} right={<Watching />} />; }
function Account() {
  const q = useApi<Paper>("/v1/invest/paper/portfolio");
  const [symbol, setSymbol] = useState(""), [qty, setQty] = useState("");
  const n = Number(qty);
  const trade = useSend((side: "buy" | "sell") => api("POST", `/v1/invest/paper/${side}`, { symbol: symbol.trim().toUpperCase(), qty: n }), { done: "Practice trade recorded.", onDone: () => setQty("") });
  const ready = symbol.trim() !== "" && n > 0;
  return (
    <Card>
      <Head title="Practice account" right={<Tag label="Pretend money" tone="primary" />} />
      <Load q={q} rows={5}>{(d) => (
        <>
          <View><Txt size="xl" w="heavy" num>{dollars(d.account.equity)}</Txt><Txt color="soft" num>{dollars(d.account.cash)} cash, {dollars(d.account.invested)} invested, {dollars(d.account.unrealized_pl, { sign: true })} gain or loss</Txt></View>
          <Lines>{d.positions.map((p) => <Row key={p.symbol} title={p.symbol} sub={`${p.qty} bought at ${dollars(p.avg_price)}`} value={dollars(p.market_value)} valueSub={dollars(p.unrealized_pl, { sign: true })} />)}</Lines>
          <Field label="Symbol" autoCapitalize="characters" value={symbol} onChangeText={setSymbol} maxLength={16} />
          <Field label="Shares" inputMode="decimal" value={qty} onChangeText={setQty} error={qty !== "" && !(n > 0) ? "Enter a number like 5." : null} />
          <View style={{ flexDirection: "row", gap: 10 }}><Button label="Practice buy" disabled={!ready} busy={trade.isPending} onPress={() => trade.mutate("buy")} /><Button kind="soft" label="Practice sell" disabled={!ready || trade.isPending} onPress={() => trade.mutate("sell")} /></View>
          <Txt size="sm" color="soft">{d.disclaimer}</Txt>
        </>
      )}</Load>
    </Card>
  );
}
function Watching() {
  const { c } = useTheme();
  const q = useApi<Watch[]>("/v1/invest/watchlist");
  const [symbol, setSymbol] = useState("");
  const add = useSend(() => api("POST", "/v1/invest/watchlist", { symbol: symbol.trim().toUpperCase() }), { onDone: () => setSymbol("") });
  const remove = useSend((w: Watch) => api("DELETE", `/v1/invest/watchlist/${w.id}`), { done: "Removed from your watchlist." });
  return (
    <Card>
      <Head title="Watchlist" />
      <Field label="Symbol to watch" autoCapitalize="characters" value={symbol} onChangeText={setSymbol} maxLength={16} />
      <Button small label="Add to watchlist" disabled={!symbol.trim()} busy={add.isPending} onPress={() => add.mutate()} />
      <Load q={q}>{(all) => all.length === 0 ? <Txt color="soft">Nothing on your watchlist.</Txt> : <>{all.map((w) => (
        <View key={w.id} style={{ flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderColor: c.line }}>
          <View style={{ flex: 1 }}><Row last title={w.symbol} sub={w.name ?? undefined} value={w.price == null ? "No price" : `${w.price.toFixed(2)} ${w.currency}`} valueSub={w.change_pct == null ? undefined : percent(w.change_pct, 2, true)} valueColor={w.change_pct == null ? "ink" : signed(w.change_pct)} /></View>
          <IconButton icon={Trash2} label={`Stop watching ${w.symbol}`} onPress={() => remove.mutate(w)} />
        </View>
      ))}</>}</Load>
    </Card>
  );
}
