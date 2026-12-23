import { View } from "react-native";
import { Card, Tag, Txt } from "@/ui";
import { LinkButton, Meta, Site } from "@/ui/site";

const ROWS = [
  ["Bank connections", "1", "10"], ["CSV import", "Yes", "Yes"], ["Forecast", "30 days", "90 days"], ["Budgets", "5", "100"],
  ["Goals", "2", "50"], ["Questions a day", "3", "15"], ["Investing plans", "No", "Yes"], ["Export and delete your data", "Yes", "Yes"],
] as const;
function Tier({ name, text, i, note }: { name: string; text: string; i: 1 | 2; note: string }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 300, maxWidth: 540 }}>
      <Card>
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}><Txt h={2} size="xl" w="heavy">{name}</Txt><Tag label={note} tone="primary" /></View>
        <Txt color="soft">{text}</Txt>
        <View>{ROWS.map((r) => <View key={r[0]} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 7 }}><Txt>{r[0]}</Txt><Txt w="bold">{r[i]}</Txt></View>)}</View>
      </Card>
    </View>
  );
}
export default function Pricing() {
  return (
    <Site>
      <Meta path="/pricing" title="Pricing: Headroom" description="Headroom is not on sale yet. Every account currently gets the full plan at no cost. See what each plan will include." />
      <View style={{ gap: 14, paddingVertical: 36, maxWidth: 640 }}>
        <Txt h={1} size="xxl" w="heavy">Every account gets the full plan for now</Txt>
        <Txt size="lg" color="soft">Headroom isn’t on sale yet, so there’s nothing to pay and no card to enter. These are the two plans we expect to offer. Prices aren’t set.</Txt>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}>
        <Tier name="Free" i={1} note="Planned" text="The safe-to-spend figure, one bank and the essentials." />
        <Tier name="Full" i={2} note="Yours today" text="More banks, the longer forecast and investing plans." />
      </View>
      <View style={{ marginTop: 28, alignItems: "flex-start" }}><LinkButton href="/sign-up" label="Create an account" /></View>
    </Site>
  );
}
