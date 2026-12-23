import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { useApi, useSend } from "@/lib/data";
import { axisDollars, day, dollars, isDay, percent, plural, plainReason } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import type { Backtest, Committee, Metrics, Portfolio, Projection, Risk, Scenario, SeriesPoint } from "@/lib/types";
import { Banner, Button, Card, Field, Head, Load, Segmented, Tag, Txt } from "@/ui";
import { LineChart } from "@/ui/charts";
import { signed } from "./overview";

type Tool = "risk" | "future" | "stress" | "history" | "mix" | "opinion";
export function Analysis() {
  const router = useRouter();
  const [tool, setTool] = useState<Tool>("risk");
  const book = useApi<Portfolio>("/v1/invest/portfolio");
  const need = tool === "risk" || tool === "future" || tool === "stress" || tool === "mix";
  return (
    <>
      <Segmented label="Tool" value={tool} onChange={setTool} options={[{ value: "risk", label: "Risk" }, { value: "future", label: "Projection" }, { value: "stress", label: "Stress test" }, { value: "history", label: "Backtest" }, { value: "mix", label: "Rebalance" }, { value: "opinion", label: "Look up" }]} />
      <Load q={book}>{(b) => need && b.positions.length === 0
        ? <Card><Txt>This works on your own holdings. Add them first.</Txt><Button label="Add holdings" onPress={() => router.setParams({ tab: "overview" })} /></Card>
        : tool === "risk" ? <RiskCard /> : tool === "future" ? <Future /> : tool === "stress" ? <Stress /> : tool === "history" ? <History symbols={b.positions.map((p) => p.symbol)} /> : tool === "mix" ? <Mix book={b} /> : <Opinion />}</Load>
    </>
  );
}
const Stat = ({ name, value, text }: { name: string; value: string; text: string }) => (
  <View style={{ flexGrow: 1, flexBasis: 220, maxWidth: 360, gap: 2 }}><Txt w="bold">{name}</Txt><Txt size="xl" w="heavy" num>{value}</Txt><Txt size="sm" color="soft">{text}</Txt></View>
);
function RiskCard() {
  const { c } = useTheme();
  const q = useApi<Risk>("/v1/invest/risk");
  return (
    <Card><Head title="How bumpy is your portfolio?" />
      <Load q={q} rows={6}>{(d) => (
        <>
          {d.reason ? <Banner title="Some figures aren’t available">{d.reason}</Banner> : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}>
            <Stat name="Typical yearly swing" value={percent(d.portfolio.ann_vol)} text="How far returns usually move above or below average in a year (volatility)." />
            <Stat name="Bad day" value={dollars(d.portfolio.var_95_amount_cad, { round: true })} text="On about 1 day in 20, the loss has been at least this much (95% value at risk)." />
            <Stat name="Worst fall" value={percent(d.portfolio.max_drawdown)} text="The biggest drop from a high point in the period measured (max drawdown)." />
            <Stat name="Moves with the market" value={d.portfolio.beta == null ? "Unknown" : `${d.portfolio.beta.toFixed(2)}×`} text="Above 1 means it swings more than the market (beta)." />
            <Stat name="Return for the risk" value={d.portfolio.sharpe == null ? "Unknown" : d.portfolio.sharpe.toFixed(2)} text="Higher is better. Above 1 is generally seen as good (Sharpe ratio)." />
            {d.concentration ? <Stat name="Spread" value={`${d.concentration.effective_n.toFixed(1)} holdings`} text={`Your mix is as spread out as this many equal holdings.${d.concentration.top_symbol ? ` Largest: ${d.concentration.top_symbol}, ${percent(d.concentration.top_weight, 0)}.` : ""}`} /> : null}
          </View>
          {d.per_position.map((p) => <View key={p.symbol} style={{ borderTopWidth: 1, borderColor: c.line, paddingVertical: 8, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 12 }}><Txt w="bold">{p.symbol}</Txt><Txt size="sm" color="soft" num>{percent(p.weight, 0)} of portfolio, {percent(p.ann_vol, 0)} yearly swing, worst fall {percent(p.max_drawdown, 0)}</Txt></View>)}
          <Txt size="sm" color="soft">Based on {plural(d.data_quality.days_used, "trading day")}. {d.disclaimer}</Txt>
        </>
      )}</Load>
    </Card>
  );
}
function Future() {
  const [years, setYears] = useState<"1" | "5" | "10">("5");
  const [monthly, setMonthly] = useState("");
  const run = useSend<object, Projection>((v) => api("POST", "/v1/invest/projection", v));
  const d = run.data;
  const add = Number(monthly || 0);
  const end = (k: keyof Projection["bands"]) => d!.bands[k][d!.bands[k].length - 1] ?? 0;
  return (
    <Card><Head title="Where could it go?" sub="Runs thousands of possible futures from past returns. It isn’t a prediction." />
      <Segmented label="Years" value={years} onChange={setYears} options={[{ value: "1", label: "1 year" }, { value: "5", label: "5 years" }, { value: "10", label: "10 years" }]} />
      <Field label="Add each month (optional)" prefix="$" inputMode="decimal" value={monthly} onChangeText={setMonthly} error={Number.isNaN(add) || add < 0 ? "Enter an amount like 200." : null} />
      <Button label="Run projection" busy={run.isPending} disabled={Number.isNaN(add) || add < 0} onPress={() => run.mutate({ horizon_years: Number(years), method: "bootstrap", monthly_contribution: add })} />
      {d ? (
        <>
          <Txt>In the middle case you’d have <Txt w="bold" num>{dollars(end("p50"), { round: true })}</Txt>. In 9 out of 10 runs, between {dollars(end("p5"), { round: true })} and {dollars(end("p95"), { round: true })}. {d.prob_loss < 0.01 ? "Fewer than 1 in 100 runs" : percent(d.prob_loss, 0) + " of runs"} ended with a loss.</Txt>
          <Banner tone={d.assumptions.mu_ann > 0.1 || d.assumptions.window_days < 1250 ? "warn" : "primary"} title={`Assumes growth of about ${percent(d.assumptions.mu_ann, 0)} a year`}>{`That comes from ${(d.assumptions.window_days / 252).toFixed(1)} years of prices for what you hold now.${d.assumptions.mu_ann > 0.1 ? " It’s well above what markets have returned over the long run, so treat these figures as optimistic." : d.assumptions.window_days < 1250 ? " That’s a short record, and a bad stretch may be missing from it." : ""}`}</Banner>
          <LineChart axis={axisDollars} label="Projected portfolio value" dashed names={["Middle case"]} band="9 in 10 runs" format={(v) => dollars(v, { round: true })} formatX={(m) => (Number(m) === 0 ? "Now" : `Month ${m}`)} data={d.months.map((m, i) => ({ x: String(m), y: d.bands.p50[i] ?? 0, low: d.bands.p5[i], high: d.bands.p95[i] }))} />
          <Txt size="sm" color="soft">{d.framing} {d.disclaimer}</Txt>
        </>
      ) : null}
    </Card>
  );
}
function Stress() {
  const { c } = useTheme();
  const q = useApi<Scenario[]>("/v1/invest/scenarios");
  return (
    <Card><Head title="What if it happened again?" sub="Your holdings today, put through past market falls." />
      <Load q={q} rows={6}>{(all) => <>{all.map((s) => (
        <View key={s.key} style={{ borderTopWidth: 1, borderColor: c.line, paddingVertical: 10, gap: 4 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 12 }}><Txt w="bold">{s.name}</Txt><Txt w="bold" num color={signed(s.portfolio_impact.amount)}>{dollars(s.portfolio_impact.amount, { round: true, sign: true })} ({percent(s.portfolio_impact.pct, 0, true)})</Txt></View>
          <Txt size="sm" color="soft">{s.description} {s.index_recovery.note}</Txt>
        </View>
      ))}<Txt size="sm" color="soft">{all[0]?.disclaimer}</Txt></>}</Load>
    </Card>
  );
}
function merge(a: SeriesPoint[], b: SeriesPoint[]) {
  const other = new Map(b.map((p) => [p.date, p.value]));
  const step = Math.max(1, Math.floor(a.length / 240));
  return a.filter((p, i) => (i % step === 0 || i === a.length - 1) && other.has(p.date)).map((p) => ({ x: p.date, y: p.value, y2: other.get(p.date)! }));
}
const STRATEGY = [{ value: "buy_hold" as const, label: "Buy and keep" }, { value: "dca" as const, label: "Monthly buys" }, { value: "fixed_mix" as const, label: "Keep a mix" }, { value: "sma_crossover" as const, label: "Follow the trend" }];
function History({ symbols }: { symbols: string[] }) {
  const [strategy, setStrategy] = useState<(typeof STRATEGY)[number]["value"]>("buy_hold");
  const [list, setList] = useState(symbols.slice(0, 5).join(", ") || "XEQT.TO");
  const [start, setStart] = useState(`${new Date().getFullYear() - 3}-01-02`);
  const [error, setError] = useState<string | null>(null);
  const run = useSend<object, Backtest>((v) => api("POST", "/v1/invest/backtest", v));
  const d = run.data;
  const row = (name: string, m: Metrics) => <Txt num><Txt w="bold">{name}</Txt>: {percent(m.cagr, 1, true)} a year, worst fall {percent(m.max_drawdown, 0)}, {plural(m.trades, "trade")}</Txt>;
  return (
    <Card><Head title="How would it have done?" sub="Past results don’t tell you what happens next." />
      <Segmented label="Strategy" value={strategy} onChange={setStrategy} options={STRATEGY} />
      <Field label="Symbols" autoCapitalize="characters" value={list} onChangeText={(v) => { setList(v); setError(null); }} hint="Separate with commas, up to 10." error={error} />
      <Field label="From" date value={start} onChangeText={setStart} />
      <Button label="Run backtest" busy={run.isPending} onPress={() => {
        const s = list.toUpperCase().split(/[\s,]+/).filter(Boolean);
        if (!s.length || s.length > 10 || !isDay(start)) { setError(isDay(start) ? "Enter 1 to 10 symbols." : "Choose a start date."); return; }
        run.mutate({ strategy, symbols: s, start, ...(strategy === "fixed_mix" ? { weights: s.map(() => 1 / s.length) } : {}) });
      }} />
      {d ? <>
        {d.equity_curve.length > 1 ? <LineChart axis={axisDollars} label="Value over time" names={["This strategy", "Market"]} format={(v) => dollars(v, { round: true })} formatX={(x) => day(x, { year: true })} data={merge(d.equity_curve, d.benchmark_curve)} /> : <Txt>There isn’t enough price history for that.</Txt>}
        {row("This strategy", d.metrics)}{row("Market", d.benchmark_metrics)}
        <Txt size="sm" color="soft">{d.disclaimer}</Txt>
      </> : null}
    </Card>
  );
}
function Mix({ book }: { book: Portfolio }) {
  const router = useRouter();
  const q = useApi<{ targets: { symbol: string; weight: number }[] }>("/v1/invest/targets");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const save = useSend((v: object) => api("PUT", "/v1/invest/targets", v), { done: "Targets saved." });
  const propose = useSend<void, { orders: unknown[]; note: string }>(() => api("POST", "/v1/invest/rebalance/propose", { sizing: "shares" }), { onDone: (r) => { if (r.orders.length) router.setParams({ tab: "orders" }); } });
  return (
    <Card><Head title="Get back to your mix" sub="Choose the share each holding should have. Headroom drafts the trades to get there." />
      <Load q={q}>{(d) => {
        const names = [...new Set([...book.positions.map((p) => p.symbol), ...d.targets.map((t) => t.symbol)])];
        const val = (s: string) => edits[s] ?? String(Math.round((d.targets.find((t) => t.symbol === s)?.weight ?? 0) * 1000) / 10);
        const total = names.reduce((n, s) => n + (Number(val(s)) || 0), 0);
        const ok = Math.abs(total - 100) < 0.05 && names.every((s) => Number(val(s)) >= 0);
        return (
          <>
            {names.map((s) => <Field key={s} label={`${s} target, %`} inputMode="decimal" value={val(s)} onChangeText={(v) => setEdits({ ...edits, [s]: v })} hint={`Now ${percent(book.positions.find((p) => p.symbol === s)?.weight ?? 0)}`} />)}
            <Txt w="semi" color={ok ? "good" : "warn"} num aria-live="polite">{ok ? "Adds up to 100%." : `Adds up to ${total.toFixed(1)}%. It needs to be 100%.`}</Txt>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Button label="Save targets" disabled={!ok} busy={save.isPending} onPress={() => save.mutate({ targets: names.map((s) => ({ symbol: s, weight: Number(val(s)) / 100 })) })} />
              <Button kind="soft" label="Draft the trades" disabled={!d.targets.length || Object.keys(edits).some((k) => edits[k] !== String(Math.round((d.targets.find((t) => t.symbol === k)?.weight ?? 0) * 1000) / 10))} busy={propose.isPending} onPress={() => propose.mutate()} />
            </View>
            {propose.data && propose.data.orders.length === 0 ? <Txt>{propose.data.note}</Txt> : null}
          </>
        );
      }}</Load>
    </Card>
  );
}
const CALL: Record<string, [string, "good" | "warn" | "soft"]> = { BUY: ["Looks favourable", "good"], HOLD: ["No clear signal", "soft"], SKIP: ["Looks unfavourable", "warn"] };
function Opinion() {
  const { c } = useTheme();
  const [symbol, setSymbol] = useState("");
  const run = useSend<string, Committee>((s) => api("POST", "/v1/invest/committee/analyze", { symbol: s }));
  const d = run.data;
  const call = d ? CALL[d.action] ?? [d.action, "soft" as const] : null;
  return (
    <Card><Head title="Look up an investment" sub="Several analyst viewpoints on one symbol, including the case against it." />
      <Field label="Symbol" autoCapitalize="characters" value={symbol} onChangeText={setSymbol} maxLength={16} hint="Add .TO for shares listed in Toronto." />
      <Button label="Look it up" disabled={!symbol.trim()} busy={run.isPending} onPress={() => run.mutate(symbol.trim().toUpperCase())} />
      {d && call ? (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}><Txt size="lg" w="heavy">{d.symbol}</Txt>{d.price != null ? <Txt num>{d.price.toFixed(2)} {d.currency}</Txt> : null}<Tag label={call[0]} tone={call[1]} />{d.source !== "ai" ? <Tag label="Price rules only" tone="warn" /> : null}</View>
          <Txt>{plainReason(d.summary)}</Txt>
          {d.source !== "ai" ? <Txt color="soft">Analyst viewpoints need the AI assistant, which isn’t available right now. This is based on price history only.</Txt> : d.agents.map((a) => <View key={a.agent} style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 8 }}><Txt w="bold">{a.name} <Txt size="sm" color="soft">{a.stance}</Txt></Txt><Txt size="sm">{a.thesis}</Txt></View>)}
          <Txt size="sm" color="soft">{d.disclaimer}</Txt>
        </>
      ) : null}
    </Card>
  );
}
