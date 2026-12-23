import { Link, type Href } from "expo-router";
import Head from "expo-router/head";
import type { PropsWithChildren } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/lib/theme";
import { Txt } from "./text";

export const SITE = (process.env.EXPO_PUBLIC_SITE_URL ?? "http://localhost:8081").replace(/\/$/, "");
export function Meta({ title, description, path, index = true }: { title: string; description: string; path: string; index?: boolean }) {
  return (
    <Head>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={SITE + path} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:type" content="website" />
      <meta property="og:url" content={SITE + path} />
      <meta property="og:locale" content="en_CA" />
      {index ? null : <meta name="robots" content="noindex" />}
    </Head>
  );
}
/** A link that looks like a button, so it still opens in a new tab. */
export function LinkButton({ href, label, soft }: { href: Href; label: string; soft?: boolean }) {
  const { c } = useTheme();
  return (
    <Link href={href} style={{ backgroundColor: soft ? c.tint : c.primary, color: soft ? c.primary : c.onPrimary, fontFamily: "Nunito_700Bold", fontSize: 17, lineHeight: 24, paddingVertical: 14, paddingHorizontal: 26, borderRadius: 28, overflow: "hidden", textAlign: "center" }}>{label}</Link>
  );
}
const NavLink = ({ href, label }: { href: Href; label: string }) => {
  const { c } = useTheme();
  return <Link href={href} style={{ color: c.ink, fontFamily: "Nunito_700Bold", fontSize: 16, lineHeight: 24, paddingVertical: 10, paddingHorizontal: 10 }}>{label}</Link>;
};
export function Site({ children }: PropsWithChildren) {
  const { c } = useTheme();
  const inset = useSafeAreaInsets();
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ alignItems: "center", paddingTop: inset.top }}>
      <View style={{ width: "100%", maxWidth: 1120, paddingHorizontal: 20 }}>
        <View role="banner" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", paddingVertical: 14 }}>
          <Link href="/" style={{ color: c.primary, fontFamily: "Nunito_800ExtraBold", fontSize: 24, lineHeight: 44 }}>Headroom</Link>
          <View role="navigation" aria-label="Main" style={{ flexDirection: "row", marginRight: -10 }}>
            <NavLink href="/pricing" label="Pricing" /><NavLink href="/sign-in" label="Sign in" />
          </View>
        </View>
        <View role="main">{children}</View>
        <View role="contentinfo" style={{ borderTopWidth: 1, borderColor: c.line, marginTop: 64, paddingVertical: 24, gap: 8 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginLeft: -10 }}><NavLink href="/pricing" label="Pricing" /><NavLink href="/privacy" label="Your data" /></View>
          <Txt size="sm" color="soft">Headroom gives general information worked out from your own records. It isn’t financial advice. Investments can lose value.</Txt>
        </View>
      </View>
    </ScrollView>
  );
}
