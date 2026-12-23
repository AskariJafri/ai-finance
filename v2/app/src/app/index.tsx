import { Redirect } from "expo-router";
import { Platform, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { HeadroomBar, HeadroomParts } from "@/ui/headroom";
import { Card, Txt } from "@/ui";
import { LinkButton, Meta, Site } from "@/ui/site";

const EXAMPLE = { cents: 84000, parts: [
  { key: "cash" as const, cents: 312000 }, { key: "cards" as const, cents: -41000 }, { key: "bills" as const, cents: -152000 },
  { key: "goals" as const, cents: -15000 }, { key: "buffer" as const, cents: -20000 },
] };
const POINTS = [
  ["See the next 90 days", "Headroom finds your paydays and repeating bills, then draws your balance forward as a range. You can see a tight week while there’s still time to move something."],
  ["Know when a figure is old", "Every balance shows when it was last updated. If a bank connection breaks, you’re told, and the spending figure is held back until the data is good again."],
  ["Clear everything in one list", "New merchants, price increases, possible double charges and broken connections wait in one review list. Fix many at once, and undo any of it."],
  ["Put the extra to work", "When cash stays spare across the whole forecast, Headroom shows how much you could invest and drafts a plan. No order is placed until you approve it."],
  ["Ask, and see the working", "Ask what you spent or whether you can afford something. Answers use only your calculated figures, and each one lists the figures behind it."],
  ["Bring any account", "If your bank can’t connect, import its CSV file. Importing the same month twice won’t count anything twice."],
] as const;

export default function Landing() {
  const { state } = useAuth();
  if (state === "in") return <Redirect href="/today" />;
  if (Platform.OS !== "web" && state === "out") return <Redirect href="/sign-in" />;
  return (
    <Site>
      <Meta path="/" title="Headroom: know what you can safely spend" description="Headroom shows Canadians how much they can spend before the next payday, after bills, card balances, goals and a safety buffer." />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 40, alignItems: "center", paddingVertical: 40 }}>
        <View style={{ flexGrow: 1, flexBasis: 320, gap: 20 }}>
          <Txt h={1} size="hero" w="heavy">Know what you can safely spend</Txt>
          <Txt size="lg" color="soft" style={{ maxWidth: 520 }}>Your bank shows a balance. Headroom shows what’s left of it before payday, once bills, card balances and savings are covered. Made for Canadian accounts.</Txt>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            <LinkButton href="/sign-up" label="Create an account" /><LinkButton soft href="/sign-in" label="Sign in" />
          </View>
        </View>
        <View style={{ flexGrow: 1, flexBasis: 320, maxWidth: 520 }}>
          <Card label="Example">
            <Txt size="sm" w="bold" color="soft">Example, not real data</Txt>
            <View><Txt size="hero" w="heavy" num>$840.00</Txt><Txt color="soft">safe to spend until payday on Friday</Txt></View>
            <HeadroomBar {...EXAMPLE} /><HeadroomParts {...EXAMPLE} />
          </Card>
        </View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 40, rowGap: 32, paddingTop: 32 }}>
        {POINTS.map(([t, d]) => (
          <View key={t} style={{ flexGrow: 1, flexBasis: 300, maxWidth: 520, gap: 6 }}><Txt h={2} size="lg" w="bold">{t}</Txt><Txt color="soft">{d}</Txt></View>
        ))}
      </View>
    </Site>
  );
}
