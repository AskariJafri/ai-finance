import { Redirect, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { useApi, useSend } from "@/lib/data";
import { isDay, parseCents, plural, toInput } from "@/lib/format";
import type { Connection, Me } from "@/lib/types";
import { Button, Card, Field, Head, Load, Page, Segmented, Txt } from "@/ui";

export default function Welcome() {
  const me = useApi<Me>("/me");
  return <Load q={me}>{(m) => (m.onboarded ? <Redirect href="/today" /> : <Form me={m} />)}</Load>;
}
function Form({ me }: { me: Me }) {
  const router = useRouter();
  const client = useQueryClient();
  const conns = useApi<{ connections: Connection[] }>("/connections");
  const [buffer, setBuffer] = useState(toInput(me.buffer_cents));
  const [pay, setPay] = useState(me.next_payday ?? "");
  const [every, setEvery] = useState<"auto" | "7" | "14" | "15" | "30">("auto");
  const [bad, setBad] = useState<{ buffer?: string; pay?: string }>({});
  const has = (conns.data?.connections.length ?? 0) > 0;
  const save = useSend((v: object) => api<Partial<Me>>("PATCH", "/me", v), { onDone: (r) => {
    // The shell reads this to decide whether to send people back here.
    client.setQueryData<Me>(["/me"], (old) => (old ? { ...old, ...r } : old));
    router.replace(has ? "/today" : "/import");
  } });
  const submit = () => {
    const cents = parseCents(buffer);
    const b = { buffer: cents == null || cents < 0 ? "Enter an amount like 200." : undefined, pay: every !== "auto" && !isDay(pay) ? "Enter your next payday." : undefined };
    setBad(b);
    if (!b.buffer && !b.pay) save.mutate({ buffer_cents: cents, onboarded: true, ...(every === "auto" ? {} : { next_payday: pay, pay_every_days: Number(every) }) });
  };
  return (
    <Page narrow title={me.full_name ? `Welcome, ${me.full_name.split(" ")[0]}` : "Welcome"} sub="Two questions set up your safe-to-spend figure. You can change both later.">
      {has ? <Card tone="tint"><Txt w="bold">Your AI Finance accounts are here</Txt><Txt>{plural(conns.data!.connections.length, "bank connection")} found. There’s nothing to connect again.</Txt></Card> : null}
      <Card><Head title="How much do you always want left?" /><Field label="Safety buffer" prefix="$" inputMode="decimal" value={buffer} onChangeText={(v) => { setBuffer(v); setBad({}); }} error={bad.buffer} hint="Headroom never counts this as money to spend." /></Card>
      <Card>
        <Head title="When are you paid?" />
        <Segmented label="Pay schedule" value={every} onChange={setEvery} options={[{ value: "auto", label: "Work it out" }, { value: "7", label: "Weekly" }, { value: "14", label: "Every two weeks" }, { value: "15", label: "Twice a month" }, { value: "30", label: "Monthly" }]} />
        {every === "auto" ? <Txt color="soft">Headroom looks for regular pay in your transactions.</Txt> : <View><Field label="Next payday" date value={pay} onChangeText={(v) => { setPay(v); setBad({}); }} hint={every === "15" ? "Pick the next one. Headroom assumes the 1st and 15th, or the 15th and month-end." : undefined} error={bad.pay} /></View>}
      </Card>
      <Button label={has ? "See my headroom" : "Next: add an account"} busy={save.isPending} onPress={submit} />
    </Page>
  );
}
