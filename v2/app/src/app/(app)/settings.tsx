import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api, message } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi, useSend } from "@/lib/data";
import { saveFile } from "@/lib/file";
import { ago, isDay, parseCents, toInput } from "@/lib/format";
import { useTheme, type Mode } from "@/lib/theme";
import type { Connection, Me } from "@/lib/types";
import { Banner, Button, Card, Check, Columns, Field, Head, Lines, Load, Page, Row, Segmented, Sheet, Txt, useToast } from "@/ui";
import { canReconnect, fixFor, HealthTag } from "@/ui/health";
import { useBankLink, useReconnect } from "@/ui/link";
import { useSync } from "./today";

export default function Settings() {
  const { leave } = useAuth();
  const me = useApi<Me>("/me");
  return (
    <Page title="Settings" sub={me.data?.email} right={<Button small kind="soft" label="Sign out" onPress={leave} />}>
      <Columns ratio={[1, 1]}
        left={<><Load q={me}>{(m) => <Money key={`${m.buffer_cents}${m.next_payday}${m.pay_every_days}`} me={m} />}</Load><Connections /><Rules /></>}
        right={<><Look /><Sessions /><Load q={me}>{(m) => <PlanCard me={m} />}</Load><Data /></>} />
    </Page>
  );
}
type Every = "auto" | "7" | "14" | "15" | "30";
function Money({ me }: { me: Me }) {
  const [buffer, setBuffer] = useState(toInput(me.buffer_cents));
  const [every, setEvery] = useState<Every>((me.next_payday && ["7", "14", "15", "30"].includes(String(me.pay_every_days)) ? String(me.pay_every_days) : "auto") as Every);
  const [pay, setPay] = useState(me.next_payday ?? "");
  const [bad, setBad] = useState<{ buffer?: string; pay?: string }>({});
  const save = useSend((v: object) => api("PATCH", "/me", v), { done: "Saved." });
  return (
    <Card>
      <Head title="Your headroom" />
      <Field label="Safety buffer" prefix="$" inputMode="decimal" value={buffer} onChangeText={(v) => { setBuffer(v); setBad({}); }} error={bad.buffer} hint="Never counted as money to spend." />
      <View style={{ gap: 6 }}><Txt size="sm" w="bold">Payday</Txt><Segmented label="Pay schedule" value={every} onChange={setEvery} options={[{ value: "auto", label: "Work it out" }, { value: "7", label: "Weekly" }, { value: "14", label: "Every two weeks" }, { value: "15", label: "Twice a month" }, { value: "30", label: "Monthly" }]} /></View>
      {every !== "auto" ? <Field label="Next payday" date value={pay} onChangeText={(v) => { setPay(v); setBad({}); }} hint={every === "15" ? "Pick the next one. Headroom assumes the 1st and 15th, or the 15th and month-end." : undefined} error={bad.pay} /> : null}
      <Button small label="Save" busy={save.isPending} onPress={() => {
        const cents = parseCents(buffer);
        const b = { buffer: cents == null || cents < 0 ? "Enter an amount like 200." : undefined, pay: every !== "auto" && !isDay(pay) ? "Enter your next payday." : undefined };
        setBad(b);
        if (!b.buffer && !b.pay) save.mutate({ buffer_cents: cents, next_payday: every === "auto" ? null : pay, pay_every_days: every === "auto" ? null : Number(every) });
      }} />
      <Check label="Take off card balances" sub="Counts what you owe on credit cards as already spent." value={me.count_card_debt} onChange={(v) => save.mutate({ count_card_debt: v })} />
    </Card>
  );
}
function Connections() {
  const router = useRouter();
  const link = useBankLink();
  const again = useReconnect();
  const sync = useSync();
  const q = useApi<{ connections: Connection[]; can_link: boolean }>("/connections");
  const [gone, setGone] = useState<Connection | null>(null);
  const remove = useSend((c: Connection) => api("DELETE", `/connections/${c.id}`), { done: "Account removed.", onDone: () => setGone(null) });
  return (
    <Card>
      <Head title="Accounts" />
      <Load q={q}>{(d) => (
        <>
          {d.connections.length === 0 ? <Txt color="soft">No accounts yet.</Txt> : d.connections.map((c) => (
            <View key={c.id} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}><Txt w="bold">{c.name}</Txt><HealthTag health={c.health} /></View>
              <Txt size="sm" color="soft">{c.accounts.map((a) => a.name).join(", ")}. {c.kind === "manual" ? "Imported" : "Updated"} {ago(c.updated_at)}.</Txt>
              {c.health !== "ok" ? <Txt size="sm">{fixFor(c.health, c.origin)}</Txt> : null}
              {canReconnect(c.health, c.kind) ? <View style={{ flexDirection: "row", paddingVertical: 6 }}><Button small label={`Sign in to ${c.name} again`} busy={again.busy} onPress={() => again.start(c.id)} /></View> : null}
              {c.origin === "v2" ? <Button small kind="plain" label="Remove" hint={`Remove ${c.name}`} onPress={() => setGone(c)} /> : <Txt size="sm" color="soft">Managed in AI Finance.</Txt>}
            </View>
          ))}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {d.connections.length ? <Button small label="Update all" busy={sync.isPending} onPress={() => sync.mutate()} /> : null}
            {d.can_link ? <Button small kind="soft" label="Connect a bank" busy={link.busy} onPress={link.start} /> : null}
            <Button small kind="soft" label="Import a CSV file" onPress={() => router.push("/import")} />
          </View>
        </>
      )}</Load>
      {gone ? <Sheet open onClose={() => setGone(null)} title={`Remove ${gone.name}?`} footer={<><Button kind="danger" label={`Remove ${gone.name}`} busy={remove.isPending} onPress={() => remove.mutate(gone)} /><Button kind="plain" label="Keep it" onPress={() => setGone(null)} /></>}><Txt>This deletes its accounts and transactions from Headroom{gone.kind === "plaid" ? " and ends access to the bank" : ""}. You can’t undo it, but you can add the account again.</Txt></Sheet> : null}
    </Card>
  );
}
function Rules() {
  const q = useApi<{ id: string; pattern: string; category: string | null }[]>("/rules");
  const [add, setAdd] = useState(false);
  const [name, setName] = useState("");
  const [group, setGroup] = useState<"expense" | "income" | "transfer">("expense");
  const [bucket, setBucket] = useState<"needs" | "wants">("wants");
  const remove = useSend((id: string) => api("DELETE", `/rules/${id}`), { done: "Rule removed." });
  const save = useSend(() => api("POST", "/categories", { name: name.trim(), group, bucket: group === "expense" ? bucket : null }), { done: "Category added.", onDone: () => { setAdd(false); setName(""); } });
  return (
    <Card>
      <Head title="Categories and rules" right={<Button small kind="soft" label="New category" onPress={() => setAdd(true)} />} />
      <Load q={q}>{(r) => r.length === 0 ? <Txt color="soft">When you choose “Always use” for a merchant, the rule shows here.</Txt> : <Lines>{r.map((x) => <Row key={x.id} title={x.pattern} sub={x.category ?? "Category removed"} value="Remove" valueColor="primary" onPress={() => remove.mutate(x.id)} label={`Remove the rule for ${x.pattern}`} />)}</Lines>}</Load>
      <Sheet open={add} onClose={() => setAdd(false)} title="New category" footer={<Button label="Add category" disabled={!name.trim()} busy={save.isPending} onPress={() => save.mutate()} />}>
        <Field label="Name" value={name} onChangeText={setName} maxLength={60} />
        <Segmented label="Kind" value={group} onChange={setGroup} options={[{ value: "expense", label: "Spending" }, { value: "income", label: "Income" }, { value: "transfer", label: "Transfer" }]} />
        {group === "expense" ? <Segmented label="Need or want" value={bucket} onChange={setBucket} options={[{ value: "needs", label: "Need" }, { value: "wants", label: "Want" }]} /> : null}
      </Sheet>
    </Card>
  );
}
function Look() {
  const { mode, setMode } = useTheme();
  return <Card><Head title="Appearance" /><Segmented<Mode> label="Theme" value={mode} onChange={setMode} options={[{ value: "system", label: "Match device" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} /></Card>;
}
function Sessions() {
  const q = useApi<{ id: string; device: string | null; last_used: string; current: boolean }[]>("/sessions");
  const end = useSend((id: string) => api("DELETE", `/sessions/${id}`), { done: "Signed out there." });
  const others = useSend(() => api("POST", "/sessions/end-others"), { done: "Signed out everywhere else." });
  return (
    <Card><Head title="Where you’re signed in" />
      <Load q={q}>{(all) => <>
        <Lines>{all.map((s) => <Row key={s.id} title={s.device || "Unknown device"} sub={s.current ? "This device" : `Last used ${ago(s.last_used)}`} value={s.current ? undefined : "Sign out"} valueColor="primary" onPress={s.current ? undefined : () => end.mutate(s.id)} label={`Sign out ${s.device || "unknown device"}`} />)}</Lines>
        {all.length > 1 ? <Button small kind="soft" label="Sign out everywhere else" busy={others.isPending} onPress={() => others.mutate()} /> : null}
      </>}</Load>
    </Card>
  );
}
const PlanCard = ({ me }: { me: Me }) => <Card><Head title={me.plan.name === "full" ? "Full plan" : "Free plan"} /><Txt color="soft">{me.plan.name === "full" ? "Every account has the full plan while Headroom isn’t on sale. " : ""}Up to {me.plan.bank_links} bank connections, {me.plan.budgets} budgets, {me.plan.goals} goals, a {me.plan.forecast_days}-day forecast and {me.plan.asks_per_day} questions a day.</Txt></Card>;
function Data() {
  const toast = useToast();
  const { forget } = useAuth();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => { try { await saveFile("headroom-data.json", "application/json", JSON.stringify(await api("GET", "/export"), null, 2)); } catch (e) { toast.show(message(e), { bad: true }); } };
  const erase = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api<{ bank_access_not_revoked: string[] }>("POST", "/erase", { password });
      await forget();
      toast.show(r.bank_access_not_revoked.length ? `Deleted. Also end access for ${r.bank_access_not_revoked.join(", ")} at my.plaid.com.` : "Your Headroom data is deleted.");
    } catch (e) { setError(message(e)); setBusy(false); }
  };
  return (
    <Card><Head title="Your data" />
      <Txt color="soft">Export budgets, goals, rules and edits here. Export transactions from Activity.</Txt>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}><Button small kind="soft" label="Export my data" onPress={save} /><Button small kind="plain" label="Delete my Headroom data" onPress={() => setOpen(true)} /></View>
      <Sheet open={open} onClose={() => setOpen(false)} title="Delete your Headroom data?" footer={<><Button kind="danger" label="Delete my data" disabled={!password} busy={busy} onPress={erase} /><Button kind="plain" label="Keep it" onPress={() => setOpen(false)} /></>}>
        <Txt>This permanently deletes your budgets, goals, edits, rules, imported accounts and banks connected in Headroom. Your AI Finance account, its banks and holdings stay as they are.</Txt>
        {error ? <View role="alert"><Banner tone="bad" title={error} /></View> : null}
        <Field label="Your password" secureTextEntry autoComplete="current-password" value={password} onChangeText={setPassword} />
      </Sheet>
    </Card>
  );
}
