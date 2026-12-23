import { useRouter } from "expo-router";
import { FileUp } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { api, message } from "@/lib/api";
import { useApi, useSend } from "@/lib/data";
import { pickText } from "@/lib/file";
import { day, money, parseCents, plural } from "@/lib/format";
import type { Connection } from "@/lib/types";
import { Banner, Button, Card, Check, Field, Head, Lines, Page, Row, Segmented, Txt, useToast } from "@/ui";
import { useBankLink } from "@/ui/link";

type Preview = { rows: { date: string; name: string; cents: number }[]; count: number; skipped: number; columns: Record<string, string>; ambiguous_dates: boolean; first: string; last: string; out_cents: number; in_cents: number };
export default function Import() {
  const router = useRouter();
  const toast = useToast();
  const link = useBankLink();
  const conns = useApi<{ connections: Connection[]; can_link: boolean }>("/connections");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [flip, setFlip] = useState(false), [dayFirst, setDayFirst] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState("new");
  const [name, setName] = useState(""), [balance, setBalance] = useState("");
  const [type, setType] = useState<"depository" | "credit">("depository"), [currency, setCurrency] = useState<"CAD" | "USD">("CAD");
  const [bad, setBad] = useState<{ name?: string; balance?: string }>({});
  const mine = (conns.data?.connections ?? []).filter((x) => x.kind === "manual").flatMap((x) => x.accounts);
  const read = async (f: { name: string; text: string }, neg: boolean, df: boolean) => {
    setError(null);
    try { setPreview(await api<Preview>("POST", "/import/preview", { text: f.text, spending_is_negative: !neg, day_first: df })); }
    catch (e) { setPreview(null); setError(message(e)); }
  };
  const choose = async () => {
    try {
      const f = await pickText();
      if (!f) return;
      setFile(f); setFlip(false); setDayFirst(false);
      if (!name) setName(f.name.replace(/\.csv$/i, "").slice(0, 60));
      await read(f, false, false);
    } catch (e) { setError(message(e)); }
  };
  const save = useSend((v: object) => api<{ added: number; already_there: number }>("POST", "/import", v), { onDone: (r) => {
    toast.show(`${plural(r.added, "transaction")} added.${r.already_there ? ` ${r.already_there} already here.` : ""}`);
    router.replace("/today");
  } });
  const submit = () => {
    const cents = parseCents(balance);
    const b = { name: target === "new" && !name.trim() ? "Name the account." : undefined, balance: cents == null ? "Enter the balance shown by your bank today." : undefined };
    setBad(b);
    if (b.name || b.balance || !file) return;
    save.mutate({ text: file.text, spending_is_negative: !flip, day_first: dayFirst, balance_cents: cents, ...(target === "new" ? { account_name: name.trim(), account_type: type, currency } : { account_id: target }) });
  };
  return (
    <Page narrow title="Add an account">
      {conns.data?.can_link ? <Card><Head title="Connect a bank" /><Txt color="soft">You sign in on your bank’s own page. New transactions then arrive every day.</Txt><Button label="Connect a bank" busy={link.busy} onPress={link.start} /></Card> : null}
      <Card>
        <Head title="Import a CSV file" />
        <Txt color="soft">Download transactions from your bank’s website as CSV. Three months or more works best. You can import the next file later without counting anything twice.</Txt>
        <Button kind={conns.data?.can_link || file ? "soft" : "primary"} icon={FileUp} label={file ? "Choose a different file" : "Choose a file"} onPress={choose} />
        {file ? <Txt w="semi">{file.name}</Txt> : null}
        {error ? <View role="alert"><Banner tone="bad" title={error}>Check that it’s a transaction export with a date, a description and an amount.</Banner></View> : null}
      </Card>
      {preview && file ? (
        <>
          <Card>
            <Head title="Check the first few" sub={`${plural(preview.count, "transaction")} from ${day(preview.first, { year: true })} to ${day(preview.last, { year: true })}`} />
            <Txt num>{money(preview.out_cents)} out, {money(preview.in_cents)} in{preview.skipped ? `. ${plural(preview.skipped, "row")} couldn’t be read` : ""}</Txt>
            <Lines>{preview.rows.map((r, i) => <Row key={i} title={r.name} sub={day(r.date, { year: true })} value={money(-r.cents, { sign: true })} valueColor={r.cents < 0 ? "good" : "ink"} last={i === preview.rows.length - 1} />)}</Lines>
            {preview.columns.amount ? <Check label="Money in and out are swapped" sub="Turn this on if purchases show as money coming in." value={flip} onChange={(v) => { setFlip(v); void read(file, v, dayFirst); }} /> : null}
            {preview.ambiguous_dates ? <Check label="Dates start with the day" sub="Turn this on if 03/04 means 3 April." value={dayFirst} onChange={(v) => { setDayFirst(v); void read(file, flip, v); }} /> : null}
          </Card>
          <Card>
            <Head title="Which account is this?" />
            {mine.length ? <Segmented label="Account" value={target} onChange={setTarget} options={[{ value: "new", label: "New account" }, ...mine.map((a) => ({ value: a.id, label: a.name }))]} /> : null}
            {target === "new" ? <>
              <Field label="Account name" value={name} onChangeText={(v) => { setName(v); setBad({ ...bad, name: undefined }); }} error={bad.name} maxLength={80} />
              <Segmented label="Account type" value={type} onChange={setType} options={[{ value: "depository", label: "Bank account" }, { value: "credit", label: "Credit card" }]} />
              <Segmented label="Currency" value={currency} onChange={setCurrency} options={[{ value: "CAD", label: "CAD" }, { value: "USD", label: "USD" }]} />
            </> : null}
            <Field label={type === "credit" && target === "new" ? "Amount owed today" : "Balance today"} prefix="$" inputMode="decimal" value={balance} onChangeText={(v) => { setBalance(v); setBad({ ...bad, balance: undefined }); }} error={bad.balance} hint="Files don’t include a current balance, so type it from your bank." />
            <Button label={`Import ${plural(preview.count, "transaction")}`} busy={save.isPending} onPress={submit} />
          </Card>
        </>
      ) : null}
    </Page>
  );
}
