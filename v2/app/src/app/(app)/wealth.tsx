import { useLocalSearchParams, useRouter } from "expo-router";
import { useApi } from "@/lib/data";
import type { Me } from "@/lib/types";
import { Banner, Button, Page, Segmented } from "@/ui";
import { Analysis } from "@/wealth/analysis";
import { Invest } from "@/wealth/invest";
import { Orders } from "@/wealth/orders";
import { Overview } from "@/wealth/overview";
import { Practice } from "@/wealth/practice";

const TABS = ["overview", "invest", "orders", "analysis", "practice"] as const;
type Tab = (typeof TABS)[number];
export default function Wealth() {
  const router = useRouter();
  const p = useLocalSearchParams<{ tab?: string; amount?: string }>();
  const tab: Tab = TABS.find((t) => t === p.tab) ?? "overview";
  const me = useApi<Me>("/me");
  return (
    <Page title="Wealth">
      <Segmented<Tab> label="Section" value={tab} onChange={(t) => router.setParams({ tab: t })} options={[
        { value: "overview", label: "Overview" }, { value: "invest", label: "Invest" }, { value: "orders", label: "Orders" }, { value: "analysis", label: "Analysis" }, { value: "practice", label: "Practice" }]} />
      {me.data && !me.data.v1_connected ? <Banner title="Sign in again to see your investments" action={<Button small label="Open Settings" onPress={() => router.push("/settings")} />}>Your link to AI Finance has expired. Sign out and back in to renew it.</Banner> : null}
      {tab === "overview" ? <Overview /> : tab === "invest" ? <Invest amount={p.amount} /> : tab === "orders" ? <Orders /> : tab === "analysis" ? <Analysis /> : <Practice />}
    </Page>
  );
}
