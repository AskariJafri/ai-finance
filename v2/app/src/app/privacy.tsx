import { View } from "react-native";
import { Txt } from "@/ui";
import { Meta, Site } from "@/ui/site";

const PARTS = [
  ["What is stored", "Account names, balances, transactions, and the budgets, goals, notes and rules you create. Bank connection keys, including your own Plaid keys, are encrypted. Headroom never receives your bank password: you type it on the bank’s or Plaid’s own page."],
  ["Your existing account", "If you already use AI Finance, Headroom reads that account’s transactions. Changes you make to them here, such as a new category, are kept separately and don’t alter the original app."],
  ["What the assistant sees", "When you ask a question, the question and a short list of calculated figures, including some bill names, go to an outside AI provider. When you ask for category suggestions, merchant names go too. Your name, email and account numbers aren’t included. If you don’t use those features, nothing is sent."],
  ["Investing", "Brokerage connections go through SnapTrade. Each order needs your approval, and every approval is logged."],
  ["Leaving", "In Settings you can export what you’ve created, end other sessions, and delete everything Headroom holds. Deleting here doesn’t delete your AI Finance account."],
] as const;
export default function Privacy() {
  return (
    <Site>
      <Meta path="/privacy" title="Your data: Headroom" description="What Headroom stores, what the assistant can see, and how to export or delete it." />
      <View style={{ paddingVertical: 36, gap: 28, maxWidth: 680 }}>
        <Txt h={1} size="xxl" w="heavy">Your data</Txt>
        {PARTS.map(([t, d]) => <View key={t} style={{ gap: 6 }}><Txt h={2} size="lg" w="bold">{t}</Txt><Txt>{d}</Txt></View>)}
      </View>
    </Site>
  );
}
