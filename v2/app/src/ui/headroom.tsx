import { View } from "react-native";
import { money } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import type { Today } from "@/lib/types";
import { Txt } from "./text";

export const PART: Record<string, string> = { cash: "In your accounts", cards: "Card balances", bills: "Bills due", goals: "Set aside for goals", buffer: "Safety buffer" };
/**
 * Cash as one bar. What is spoken for fills from the left; the open space at
 * the end is the headroom, in the only strong colour.
 */
export function HeadroomBar({ parts, cents }: { parts: Today["headroom"]["parts"]; cents: number }) {
  const { c } = useTheme();
  const taken = parts.filter((p) => p.key !== "cash" && p.cents < 0);
  const total = Math.max(1, taken.reduce((s, p) => s - p.cents, 0) + Math.max(0, cents));
  return (
    <View aria-hidden style={{ flexDirection: "row", height: 28, gap: 2, borderRadius: 14, overflow: "hidden" }}>
      {taken.map((p, i) => <View key={p.key} style={{ flex: -p.cents / total, minWidth: 3, backgroundColor: c.mute, opacity: 1 - i * 0.18 }} />)}
      {cents > 0 ? <View style={{ flex: cents / total, minWidth: 6, backgroundColor: c.good }} /> : null}
    </View>
  );
}
export function HeadroomParts({ parts, cents }: { parts: Today["headroom"]["parts"]; cents: number }) {
  const { c } = useTheme();
  return (
    <View>
      {parts.filter((p) => p.key === "cash" || p.cents !== 0).map((p) => (
        <View key={p.key} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 5 }}>
          <Txt color="soft">{PART[p.key] ?? p.key}</Txt><Txt w="semi" num>{money(p.cents)}</Txt>
        </View>
      ))}
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingTop: 9, marginTop: 5, borderTopWidth: 1, borderColor: c.line }}>
        <Txt w="bold">{cents < 0 ? "Short by" : "Headroom"}</Txt><Txt w="heavy" num color={cents < 0 ? "bad" : "good"}>{money(Math.abs(cents))}</Txt>
      </View>
    </View>
  );
}
