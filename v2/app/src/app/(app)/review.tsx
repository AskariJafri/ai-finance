import { useRouter } from "expo-router";
import { Check, Sparkles } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { api, message } from "@/lib/api";
import { useApi, useSend } from "@/lib/data";
import { useEdit } from "@/lib/edits";
import { ago, day, EVERY, money, plural } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import type { Category, Item } from "@/lib/types";
import { Button, Card, Empty, Head, Load, Page, Txt, useToast, onSpace } from "@/ui";
import { canReconnect, fixFor } from "@/ui/health";
import { useReconnect } from "@/ui/link";
import { CategorySheet, useCategories } from "@/ui/picker";
import { useSync } from "./today";

const ORDER: Item["kind"][] = ["connection", "low_balance", "duplicate", "price_change", "new_bill", "uncategorized"];
const TITLES: Record<Item["kind"], [string, string]> = {
  connection: ["Connections", "These accounts aren’t updating, so your figures may be behind."],
  low_balance: ["Cash forecast", ""],
  duplicate: ["Possible double charges", "The same amount at the same place, within a day."],
  price_change: ["Price changes", "The latest charge is different from the usual one."],
  new_bill: ["New repeating bills", "Confirm the ones that are right. They’re already counted in your headroom."],
  uncategorized: ["Choose a category", "Your choice also applies to this merchant from now on."],
};

export default function Review() {
  const q = useApi<Item[]>("/review");
  return (
    <Page narrow title="Review" sub={q.data?.length ? `${plural(q.data.length, "item")} waiting` : undefined}>
      <Load q={q} rows={6}>{(items) => items.length === 0
        ? <Card><Empty title="Nothing to review" text="New merchants, price changes, possible double charges and connection problems show up here." /></Card>
        : ORDER.map((k) => { const rows = items.filter((i) => i.kind === k); return rows.length ? <Group key={k} kind={k} rows={rows} /> : null; })}</Load>
    </Page>
  );
}

function useDismiss() {
  const toast = useToast();
  const restore = useSend((keys: string[]) => api("POST", "/review/restore", { keys }));
  return useSend((v: { keys: string[]; said: string }) => api("POST", "/review/dismiss", { keys: v.keys }), {
    onDone: (_, v) => toast.show(v.said, { undo: () => restore.mutate(v.keys) }),
  });
}
function Group({ kind, rows }: { kind: Item["kind"]; rows: Item[] }) {
  const [title, sub] = TITLES[kind];
  if (kind === "uncategorized") return <Uncategorized rows={rows} />;
  return <Card><Head title={title} sub={sub} />{rows.map((r) => <Entry key={r.key} item={r} />)}</Card>;
}
function Entry({ item }: { item: Item }) {
  const router = useRouter();
  const { c } = useTheme();
  const dismiss = useDismiss();
  const sync = useSync();
  const link = useReconnect();
  const edit = useEdit();
  const toast = useToast();
  const undoBill = useSend((key: string) => api("POST", "/bills/decide", { key, status: "detected" }));
  const decide = useSend((status: "confirmed" | "dismissed") => api("POST", "/bills/decide", { key: item.series_key, status }), {
    onDone: (_, s) => toast.show(s === "confirmed" ? `${item.title} confirmed.` : `${item.title} is no longer counted as a bill.`, { undo: () => undoBill.mutate(item.series_key!) }),
  });
  const every = EVERY[item.every ?? ""] ?? item.every;
  const cents = item.cents ?? 0;
  let text = "", actions = null;
  if (item.kind === "connection") {
    const h = item.health ?? "error";
    text = `${fixFor(h, item.origin)} Last updated ${ago(item.updated_at ?? null)}.`;
    const id = item.connection_id;
    actions = <>{id && canReconnect(h) ? <Button small label="Sign in again" busy={link.busy} onPress={() => link.start(id)} /> : null}<Button small kind={canReconnect(h) ? "soft" : "primary"} label="Update now" busy={sync.isPending} onPress={() => sync.mutate()} /><Button small kind="soft" label="Manage" onPress={() => router.push("/settings")} /></>;
  } else if (item.kind === "low_balance") {
    text = `Your forecast falls to ${money(cents)} on ${day(item.date!)}. Delaying a purchase or moving money before then would help.`;
    actions = <Button small label="See the forecast" onPress={() => router.push("/today")} />;
  } else if (item.kind === "duplicate") {
    text = `Two charges of ${money(cents)}, the latest on ${day(item.date!)}. If one is a mistake, contact the merchant or your bank.`;
    actions = <Button small label="Count it once" busy={edit.isPending} onPress={() => edit.mutate({ ids: item.txn_ids!.slice(1), edit: { excluded: true }, said: "The second charge is no longer counted." })} />;
  } else if (item.kind === "price_change") {
    text = `Now ${money(cents)} every ${every}. It was ${money(item.previous_cents ?? 0)}.`;
  } else {
    text = `${money(cents)} every ${every}. Next expected ${day(item.date!)}.`;
    actions = <><Button small label="It’s a bill" busy={decide.isPending} onPress={() => decide.mutate("confirmed")} /><Button small kind="soft" label="Not a bill" disabled={decide.isPending} onPress={() => decide.mutate("dismissed")} /></>;
  }
  const said: Partial<Record<Item["kind"], string>> = { duplicate: "Both charges are fine", price_change: "Got it" };
  return (
    <View style={{ gap: 8, paddingVertical: 12, borderTopWidth: 1, borderColor: c.line }}>
      <Txt w="bold">{item.title}</Txt>
      <Txt color="soft">{text}</Txt>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {actions}
        {item.kind === "new_bill" ? null : <Button small kind={actions ? "plain" : "soft"} label={said[item.kind] ?? "Hide"} onPress={() => dismiss.mutate({ keys: [item.key], said: "Removed from review." })} />}
      </View>
    </View>
  );
}

function Uncategorized({ rows }: { rows: Item[] }) {
  const { c } = useTheme();
  const toast = useToast();
  const cats = useCategories();
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<Item[] | null>(null);
  const [ideas, setIdeas] = useState<Record<string, string>>({});
  const edit = useEdit(() => setPicked([]));
  const suggest = useSend<void, { suggestions: Record<string, string>; available: boolean }>(() => api("POST", "/review/suggest"), {
    quiet: true, onDone: (r) => { setIdeas(r.suggestions); if (!Object.keys(r.suggestions).length) toast.show("No suggestions right now. You can still choose categories yourself."); },
  });
  const name = (id?: string) => cats.data?.find((x) => x.id === id)?.name;
  const apply = (items: Item[], cat: { id: string; name: string }) => {
    setOpen(null);
    edit.mutate({ ids: items.flatMap((i) => i.txn_ids ?? []), edit: { category_id: cat.id }, remember: true, said: `${items.length === 1 ? items[0]!.title : plural(items.length, "merchant")} set to ${cat.name}.` });
  };
  const idea = (r: Item) => (r.merchant ? ideas[r.merchant] : undefined);
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  const chosen = rows.filter((r) => picked.includes(r.key));
  return (
    <Card>
      <Head title={TITLES.uncategorized[0]} sub={TITLES.uncategorized[1]} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button small kind="soft" icon={Sparkles} label="Suggest categories" busy={suggest.isPending} onPress={() => suggest.mutate(undefined, { onError: (e) => toast.show(message(e), { bad: true }) })} />
        {rows.length > 1 ? <Button small kind="plain" label={picked.length === rows.length ? "Select none" : "Select all"} onPress={() => setPicked(picked.length === rows.length ? [] : rows.map((r) => r.key))} /> : null}
        {chosen.length ? <Button small label={`Choose for ${chosen.length}`} busy={edit.isPending} onPress={() => setOpen(chosen)} /> : null}
      </View>
      {rows.map((r) => {
        const on = picked.includes(r.key);
        const id = idea(r);
        return (
          <View key={r.key} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: 1, borderColor: c.line }}>
            <Pressable role="checkbox" aria-checked={on} aria-label={`Select ${r.title}`} onPress={() => toggle(r.key)} {...onSpace(() => toggle(r.key))} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -10 }}>
              <View style={{ width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: on ? c.primary : c.field, backgroundColor: on ? c.primary : "transparent", alignItems: "center", justifyContent: "center" }}>{on ? <Check size={16} color={c.onPrimary} strokeWidth={3} /> : null}</View>
            </Pressable>
            <View style={{ flexGrow: 1, flexBasis: 150 }}>
              <Txt w="semi">{r.title}</Txt>
              <Txt size="sm" color="soft" num>{plural(r.count ?? 1, "transaction")}, {money(Math.abs(r.cents ?? 0))} {(r.cents ?? 0) < 0 ? "in" : "out"}</Txt>
            </View>
            {id && name(id) ? <Button small label={name(id)!} hint={`Set ${r.title} to ${name(id)}`} onPress={() => apply([r], { id, name: name(id)! })} /> : null}
            <Button small kind="soft" label={id ? "Other" : "Choose"} hint={`Choose a category for ${r.title}`} onPress={() => setOpen([r])} />
          </View>
        );
      })}
      <CategorySheet open={open !== null} onClose={() => setOpen(null)} title={open?.length === 1 ? open[0]!.title : `Category for ${plural(open?.length ?? 0, "merchant")}`} onPick={(x: Category) => open && apply(open, x)} />
    </Card>
  );
}
