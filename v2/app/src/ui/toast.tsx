import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/lib/theme";
import { Txt } from "./text";

type Opts = { bad?: boolean; undo?: () => void };
type Toast = Opts & { id: number; text: string };
const ToastContext = createContext<{ show: (text: string, opts?: Opts) => void }>({ show: () => {} });
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: PropsWithChildren) {
  const { c } = useTheme();
  const inset = useSafeAreaInsets();
  const [t, set] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((text: string, opts: Opts = {}) => {
    clearTimeout(timer.current);
    set({ id: Date.now(), text, ...opts });
    timer.current = setTimeout(() => set(null), opts.undo || opts.bad ? 9000 : 4000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const value = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <View aria-live="polite" role="status" pointerEvents="box-none"
        style={{ position: "absolute", left: 16, right: 16, bottom: inset.bottom + 84, alignItems: "center", zIndex: 50 }}>
        {t && (
          <View key={t.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, maxWidth: 520, paddingLeft: 18, paddingRight: 8, minHeight: 52, borderRadius: 16,
            backgroundColor: t.bad ? c.badTint : c.ink, borderWidth: t.bad ? 1 : 0, borderColor: c.bad }}>
            <Txt color={t.bad ? "bad" : "bg"} w="semi" style={{ flexShrink: 1, paddingVertical: 12 }}>{t.text}</Txt>
            {t.undo && (
              <Pressable role="button" onPress={() => { t.undo?.(); set(null); }} style={{ minHeight: 44, minWidth: 64, justifyContent: "center", alignItems: "center" }}>
                <Txt color="bg" w="bold" style={{ textDecorationLine: "underline" }}>Undo</Txt>
              </Pressable>
            )}
            <Pressable role="button" aria-label="Dismiss message" onPress={() => set(null)} style={{ minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center" }}>
              <Txt color={t.bad ? "bad" : "bg"} w="bold">✕</Txt>
            </Pressable>
          </View>
        )}
      </View>
    </ToastContext.Provider>
  );
}
