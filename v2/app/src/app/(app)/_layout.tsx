import { Activity, CalendarRange, House, Inbox, Landmark, MessageCircle, Settings, type LucideIcon } from "lucide-react-native";
import { Link, Redirect, Slot, usePathname, type Href } from "expo-router";
import Head from "expo-router/head";
import { useEffect } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/data";
import { plural } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import type { Me, Today } from "@/lib/types";
import { Skeleton, Txt, useWide } from "@/ui";

const NAV: { href: Href; label: string; icon: LucideIcon; phone: boolean }[] = [
  { href: "/today", label: "Today", icon: House, phone: true },
  { href: "/review", label: "Review", icon: Inbox, phone: false },
  { href: "/activity", label: "Activity", icon: Activity, phone: true },
  { href: "/plan", label: "Plan", icon: CalendarRange, phone: true },
  { href: "/wealth", label: "Wealth", icon: Landmark, phone: true },
  { href: "/ask", label: "Ask", icon: MessageCircle, phone: true },
  { href: "/settings", label: "Settings", icon: Settings, phone: false },
];

export default function Shell() {
  const { state } = useAuth();
  const { c } = useTheme();
  const wide = useWide();
  const inset = useSafeAreaInsets();
  const path = usePathname();
  const here = NAV.find((n) => path.startsWith(String(n.href)));
  const me = useApi<Me>("/me", { enabled: state === "in" });
  const today = useApi<Today>("/today", { enabled: state === "in" && wide });
  const title = `${here?.label ?? "Welcome"}: Headroom`;
  useEffect(() => { if (typeof document !== "undefined") document.title = title; }, [title]);
  if (state === "out") return <Redirect href="/sign-in" />;
  if (state === "loading") return <><Head><title>Headroom</title><meta name="robots" content="noindex" /></Head><View style={{ padding: 32, gap: 20 }}><Skeleton rows={5} /></View></>;
  if (me.data && !me.data.onboarded && path !== "/welcome" && path !== "/import" && path !== "/connect") {
    // Slot stays mounted: removing the navigator during a redirect restarts it at "/".
    return <><Slot /><Redirect href="/welcome" /></>;
  }
  const count = today.data?.review_count ?? 0;
  const item = (n: (typeof NAV)[number]) => {
    const on = path.startsWith(String(n.href));
    const badge = n.label === "Review" && count > 0;
    return (
      <Link key={n.label} href={n.href} aria-current={on ? "page" : undefined} aria-label={badge ? `Review, ${plural(count, "item")}` : undefined} asChild>
        {/* Must be pressable: Android ignores taps on a plain View. */}
        <Pressable style={wide
          ? { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingHorizontal: 14, borderRadius: 24, backgroundColor: on ? c.tint : "transparent" }
          : { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 56, gap: 2 }}>
          <n.icon size={22} color={on ? c.primary : c.soft} strokeWidth={on ? 2.6 : 2} />
          <Txt size={wide ? "md" : "xs"} w={on ? "bold" : "semi"} color={on ? "primary" : "soft"} style={wide && { flex: 1 }}>{n.label}</Txt>
          {badge ? <View style={{ backgroundColor: c.primary, borderRadius: 11, minWidth: 22, paddingHorizontal: 6 }}><Txt size="xs" w="bold" color="onPrimary" style={{ textAlign: "center", lineHeight: 22 }}>{count}</Txt></View> : null}
        </Pressable>
      </Link>
    );
  };
  const bare = path === "/welcome";
  return (
    <View style={{ flex: 1, flexDirection: wide ? "row" : "column", backgroundColor: c.bg }}>
      {wide && !bare ? (
        <View role="navigation" aria-label="Main" style={{ width: 224, padding: 16, paddingTop: 28, gap: 4, borderRightWidth: 1, borderColor: c.line }}>
          <Txt size="xl" w="heavy" color="primary" style={{ paddingHorizontal: 14, paddingBottom: 18 }}>Headroom</Txt>
          {NAV.map(item)}
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}><Slot /></View>
      {!wide && !bare ? (
        <View role="navigation" aria-label="Main" style={{ flexDirection: "row", borderTopWidth: 1, borderColor: c.line, backgroundColor: c.card, paddingBottom: inset.bottom }}>{NAV.filter((n) => n.phone).map(item)}</View>
      ) : null}
    </View>
  );
}
