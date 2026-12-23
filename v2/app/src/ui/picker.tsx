import { Check as Tick } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useApi } from "@/lib/data";
import { useTheme } from "@/lib/theme";
import type { Category } from "@/lib/types";
import { Field, Load, Sheet, Txt } from "./index";

export const useCategories = () => useApi<Category[]>("/categories");
export function CategorySheet({ open, onClose, onPick, value, title = "Choose a category", only }: { open: boolean; onClose: () => void; onPick: (c: Category) => void; value?: string | null; title?: string; only?: Category["group"] }) {
  const { c } = useTheme();
  const q = useCategories();
  const [find, setFind] = useState("");
  const groups = useMemo(() => {
    const f = find.trim().toLowerCase();
    const all = (q.data ?? []).filter((x) => x.slug !== "uncategorized" && (!only || x.group === only) && x.name.toLowerCase().includes(f));
    return ([["expense", "Spending"], ["income", "Income"], ["transfer", "Transfers"]] as const).map(([g, name]) => ({ name, items: all.filter((x) => x.group === g) })).filter((g) => g.items.length);
  }, [q.data, find, only]);
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <Field label="Find" value={find} onChangeText={setFind} />
      <Load q={q}>{() => groups.length === 0 ? <Txt color="soft">No category matches “{find}”. You can add one in Settings.</Txt> : groups.map((g) => (
        <View key={g.name} style={{ gap: 8 }}>
          <Txt size="sm" w="bold" color="soft">{g.name}</Txt>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {g.items.map((x) => (
              <Pressable key={x.id} role="button" aria-pressed={x.id === value} onPress={() => { onPick(x); setFind(""); }} style={({ pressed }) => ({ flexDirection: "row", gap: 6, alignItems: "center", minHeight: 44, paddingHorizontal: 15, borderRadius: 22, borderWidth: 1, borderColor: x.id === value ? c.primary : c.line, backgroundColor: x.id === value ? c.tint : c.card, opacity: pressed ? 0.7 : 1 })}>
                {x.id === value ? <Tick size={16} color={c.primary} /> : null}<Txt size="sm" w="semi">{x.name}</Txt>
              </Pressable>
            ))}
          </View>
        </View>
      ))}</Load>
    </Sheet>
  );
}
