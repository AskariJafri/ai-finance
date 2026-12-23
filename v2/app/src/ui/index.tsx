import { X, type LucideIcon } from "lucide-react-native";
import { createContext, createElement, useContext, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type PropsWithChildren, type ReactNode } from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View,
  type TextInputProps, type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { message } from "@/lib/api";
import { useTheme, type ColorName } from "@/lib/theme";
import { Txt } from "./text";

export { Txt } from "./text";
export { useToast } from "./toast";
export const WIDE = 960;
const never = () => () => {};
/** False while prerendering and on first paint, so server and client agree. */
export function useWide(at = WIDE) {
  const { width } = useWindowDimensions();
  const ready = useSyncExternalStore(never, () => true, () => Platform.OS !== "web");
  return ready && width >= at;
}

/** Space and arrows, which browsers only give to native controls. */
type Key = { key: string; preventDefault: () => void; currentTarget: unknown };
export const onKey = (run: (key: string, e: Key) => boolean): object =>
  Platform.OS === "web" ? { onKeyDown: (e: Key) => { if (run(e.key, e)) e.preventDefault(); } } : {};
export const onSpace = (press: () => void) => onKey((k) => { if (k !== " ") return false; press(); return true; });
/** Lets a sheet know something in it changed, so a stray tap can't discard it. */
const Touch = createContext<() => void>(() => {});

type BtnProps = {
  label: string; onPress?: () => void; kind?: "primary" | "soft" | "plain" | "danger"; busy?: boolean; disabled?: boolean;
  icon?: LucideIcon; small?: boolean; full?: boolean; hint?: string;
};
export function Button({ label, onPress, kind = "primary", busy, disabled, icon: Icon, small, full, hint }: BtnProps) {
  const { c } = useTheme();
  const off = disabled || busy;
  const bg = { primary: c.primary, soft: c.tint, plain: "transparent", danger: c.bad }[kind];
  const fg: ColorName = kind === "primary" ? "onPrimary" : kind === "danger" ? "card" : "primary";
  return (
    <Pressable role="button" aria-label={hint ?? undefined} aria-busy={busy || undefined} disabled={off} aria-disabled={off || undefined} onPress={onPress}
      style={({ pressed }) => ({
        minHeight: small ? 44 : 50, paddingHorizontal: kind === "plain" ? 10 : small ? 16 : 22, borderRadius: 25, backgroundColor: bg,
        flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, alignSelf: full ? "stretch" : "flex-start",
        opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
      })}>
      {busy ? <ActivityIndicator size="small" color={c[fg]} /> : Icon ? <Icon size={18} color={c[fg]} strokeWidth={2.4} /> : null}
      <Txt color={fg} w="bold" size={small ? "sm" : "md"}>{label}</Txt>
    </Pressable>
  );
}

export function Card({ children, style, tone = "card", label }: PropsWithChildren<{ style?: ViewStyle | ViewStyle[]; tone?: ColorName; label?: string }>) {
  const { c } = useTheme();
  return (
    <View {...(label ? { role: "region" as const, "aria-label": label } : {})}
      style={[{ backgroundColor: c[tone], borderRadius: 24, padding: 20, gap: 14 }, style as ViewStyle]}>{children}</View>
  );
}
export const Head = ({ title, right, sub }: { title: string; right?: ReactNode; sub?: string }) => (
  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 30 }}>
    <View style={{ flexShrink: 1 }}>
      <Txt h={2} size="lg" w="bold">{title}</Txt>
      {sub ? <Txt size="sm" color="soft">{sub}</Txt> : null}
    </View>
    {right}
  </View>
);

export function Page({ title, sub, right, children, narrow }: PropsWithChildren<{ title: string; sub?: string; right?: ReactNode; narrow?: boolean }>) {
  const inset = useSafeAreaInsets();
  const wide = useWide();
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: wide ? 32 : 16, paddingTop: (wide ? 32 : 16) + inset.top, paddingBottom: 48, alignItems: "center" }}>
      <View role="main" style={{ width: "100%", maxWidth: narrow ? 720 : 1120, gap: 18 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <View style={{ flexShrink: 1 }}>
            <Txt h={1} size={wide ? "xxl" : "xl"} w="heavy">{title}</Txt>
            {sub ? <Txt color="soft">{sub}</Txt> : null}
          </View>
          {right}
        </View>
        {children}
      </View>
    </ScrollView>
  );
}
/** Two columns on desktop, one on a phone. */
export function Columns({ left, right, ratio = [3, 2] }: { left: ReactNode; right: ReactNode; ratio?: [number, number] }) {
  const wide = useWide();
  return (
    <View style={{ flexDirection: wide ? "row" : "column", gap: 18, alignItems: wide ? "flex-start" : "stretch" }}>
      <View style={wide ? { flex: ratio[0], gap: 18, minWidth: 0 } : { gap: 18 }}>{left}</View>
      <View style={wide ? { flex: ratio[1], gap: 18, minWidth: 0 } : { gap: 18 }}>{right}</View>
    </View>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  const { c } = useTheme();
  const touch = useContext(Touch);
  const pick = (v: T) => { touch(); onChange(v); };
  const move = (i: number) => onKey((k, e) => {
    if (k === " ") { pick(options[i]!.value); return true; }
    const step = k === "ArrowRight" || k === "ArrowDown" ? 1 : k === "ArrowLeft" || k === "ArrowUp" ? -1 : 0;
    if (!step) return false;
    const n = (i + step + options.length) % options.length;
    pick(options[n]!.value);
    ((e.currentTarget as HTMLElement).parentElement?.children[n] as HTMLElement | undefined)?.focus();
    return true;
  });
  // Wraps rather than scrolls: an option off the edge is an option nobody finds.
  return (
    <View role="radiogroup" aria-label={label} style={{ flexDirection: "row", flexWrap: "wrap", alignSelf: "flex-start", maxWidth: "100%", backgroundColor: c.sunk, borderRadius: 26, padding: 4, gap: 2 }}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} role="radio" aria-checked={on} tabIndex={Platform.OS !== "web" ? undefined : on ? 0 : -1} onPress={() => pick(o.value)} {...move(i)}
            style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: "center", backgroundColor: on ? c.card : "transparent" }}>
            <Txt size="sm" w={on ? "bold" : "semi"} color={on ? "ink" : "soft"}>{o.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}
export function Check({ label, sub, value, onChange }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  const { c } = useTheme();
  const touch = useContext(Touch);
  const flip = () => { touch(); onChange(!value); };
  return (
    <Pressable role="switch" aria-checked={value} aria-label={label} onPress={flip} {...onSpace(flip)} style={{ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 48 }}>
      <View style={{ flex: 1 }}>
        <Txt w="semi">{label}</Txt>
        {sub ? <Txt size="sm" color="soft">{sub}</Txt> : null}
      </View>
      <View style={{ width: 50, height: 30, borderRadius: 15, padding: 3, borderWidth: 1, borderColor: value ? c.primary : c.field, backgroundColor: value ? c.primary : c.sunk, alignItems: value ? "flex-end" : "flex-start" }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: value ? c.onPrimary : c.soft }} />
      </View>
    </Pressable>
  );
}

type FieldProps = Omit<TextInputProps, "style"> & { label: string; hint?: string; error?: string | null; date?: boolean; prefix?: string };
export function Field({ label, hint, error, date, prefix, onChangeText, ...rest }: FieldProps) {
  const { c } = useTheme();
  const touch = useContext(Touch);
  const typed = (v: string) => { touch(); onChangeText?.(v); };
  const id = useId();
  const [focus, setFocus] = useState(false);
  const common = { flex: 1, minWidth: 0, minHeight: rest.multiline ? 110 : 48, fontSize: 16, fontFamily: "Nunito_600SemiBold", color: c.ink, paddingVertical: 10 } as const;
  return (
    <View style={{ gap: 6 }}>
      <Txt size="sm" w="bold" nativeID={id + "l"}>{label}</Txt>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.card, borderWidth: focus ? 2 : 1, margin: focus ? -1 : 0, borderColor: error ? c.bad : focus ? c.primary : c.field }}>
        {prefix ? <Txt color="soft" w="semi">{prefix}</Txt> : null}
        {date && Platform.OS === "web"
          ? createElement("input", {
              type: "date", value: rest.value ?? "", "aria-label": label, "aria-describedby": id + "h", "aria-invalid": Boolean(error) || undefined, onFocus: () => setFocus(true), onBlur: () => setFocus(false),
              onChange: (e: { target: { value: string } }) => typed(e.target.value),
              style: { ...common, paddingTop: 0, paddingBottom: 0, border: 0, outline: "none", background: "transparent" },
            })
          : <TextInput {...rest} onChangeText={typed} {...(date ? { placeholder: "YYYY-MM-DD", inputMode: "numeric" as const } : {})} aria-label={label} aria-describedby={id + "h"} aria-invalid={Boolean(error) || undefined}
              placeholderTextColor={c.soft} onFocus={(e) => { setFocus(true); rest.onFocus?.(e); }} onBlur={(e) => { setFocus(false); rest.onBlur?.(e); }}
              style={[common, rest.multiline && { textAlignVertical: "top" }, Platform.OS === "web" && ({ outlineStyle: "none" } as object)]} />}
      </View>
      <View nativeID={id + "h"}>{error ? <Txt size="sm" color="bad" w="semi" role="alert">{error}</Txt> : hint ? <Txt size="sm" color="soft">{hint}</Txt> : null}</View>
    </View>
  );
}

/** The last control used outside any sheet, for focus to come back to. */
let opener: HTMLElement | null = null;
if (Platform.OS === "web" && typeof document !== "undefined") {
  document.addEventListener("focusin", (e) => {
    const el = e.target as HTMLElement;
    if (el !== document.body && !el.closest("[role=dialog]")) opener = el;
  });
}
function returnFocus() {
  if (document.querySelector("[role=dialog]") || (document.activeElement && document.activeElement !== document.body)) return;
  const heading = document.querySelector<HTMLElement>("h1");
  if (opener?.isConnected) opener.focus();
  else if (heading) { heading.tabIndex = -1; heading.style.outline = "none"; heading.focus(); }
}

export function Sheet({ open, onClose, title, children, footer }: PropsWithChildren<{ open: boolean; onClose: () => void; title: string; footer?: ReactNode }>) {
  const { c } = useTheme();
  const inset = useSafeAreaInsets();
  const wide = useWide(720);
  const changed = useRef(false);
  const touch = useMemo(() => () => { changed.current = true; }, []);
  useEffect(() => {
    if (!open) return;
    changed.current = false;
    return () => { if (Platform.OS === "web") setTimeout(returnFocus, 80); };
  }, [open]);
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} aria-label={title}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: wide ? "center" : "flex-end", alignItems: "center", backgroundColor: c.scrim }}>
        <Pressable aria-hidden tabIndex={-1} onPress={() => { if (!changed.current) onClose(); }} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
        <View style={{ width: "100%", maxWidth: 560, maxHeight: "90%", backgroundColor: c.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderBottomLeftRadius: wide ? 28 : 0, borderBottomRightRadius: wide ? 28 : 0, paddingBottom: wide ? 0 : inset.bottom }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 22, paddingRight: 10, paddingTop: 12, gap: 8 }}>
            <Txt h={2} size="lg" w="heavy" style={{ flexShrink: 1 }}>{title}</Txt>
            <IconButton icon={X} label="Close" onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ padding: 22, paddingTop: 10, gap: 16 }}><Touch.Provider value={touch}>{children}</Touch.Provider></ScrollView>
          {footer ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, padding: 16, paddingHorizontal: 22, borderTopWidth: 1, borderColor: c.line }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function IconButton({ icon: Icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable role="button" aria-label={label} onPress={onPress} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
      <Icon size={20} color={c.soft} strokeWidth={2.4} />
    </Pressable>
  );
}

type RowProps = { title: string; sub?: string; value?: string; valueSub?: string; valueColor?: ColorName; onPress?: () => void; left?: ReactNode; last?: boolean; label?: string };
export function Row({ title, sub, value, valueSub, valueColor = "ink", onPress, left, last, label }: RowProps) {
  const { c } = useTheme();
  const body = (
    <>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt w="semi" numberOfLines={2}>{title}</Txt>
        {sub ? <Txt size="sm" color="soft">{sub}</Txt> : null}
      </View>
      {value ? (
        <View style={{ alignItems: "flex-end" }}>
          <Txt w="bold" num color={valueColor}>{value}</Txt>
          {valueSub ? <Txt size="sm" color="soft" num>{valueSub}</Txt> : null}
        </View>
      ) : null}
    </>
  );
  const style = { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8, borderBottomWidth: last ? 0 : 1, borderColor: c.line } as const;
  return onPress
    ? <Pressable role="button" aria-label={label} onPress={onPress} style={({ pressed }) => [style, pressed && { opacity: 0.6 }]}>{body}</Pressable>
    : <View style={style}>{body}</View>;
}

export function Progress({ value, tone = "chart", label, mark }: { value: number; tone?: ColorName; label: string; mark?: number }) {
  const { c } = useTheme();
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} style={{ height: 10, borderRadius: 5, backgroundColor: c.sunk }}>
      <View style={{ height: 10, borderRadius: 5, width: `${pct}%`, backgroundColor: c[tone] }} />
      {mark != null && mark < 1 ? <View style={{ position: "absolute", left: `${mark * 100}%`, top: -3, width: 2, height: 16, backgroundColor: c.ink }} /> : null}
    </View>
  );
}
export function Tag({ label, tone = "soft" }: { label: string; tone?: "soft" | "good" | "warn" | "bad" | "primary" }) {
  const { c } = useTheme();
  const bg = { soft: c.sunk, good: c.goodTint, warn: c.warnTint, bad: c.badTint, primary: c.tint }[tone];
  return <View style={{ backgroundColor: bg, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 2, alignSelf: "flex-start" }}><Txt size="xs" w="bold" color={tone}>{label}</Txt></View>;
}
export function Banner({ tone = "warn", title, children, action }: PropsWithChildren<{ tone?: "warn" | "bad" | "primary"; title: string; action?: ReactNode }>) {
  const { c } = useTheme();
  return (
    <View style={{ backgroundColor: { warn: c.warnTint, bad: c.badTint, primary: c.tint }[tone], borderRadius: 20, padding: 18, gap: 8 }}>
      <Txt w="bold" color={tone}>{title}</Txt>
      {typeof children === "string" ? <Txt>{children}</Txt> : children}
      {action}
    </View>
  );
}
export const Empty = ({ title, text, action }: { title: string; text: string; action?: ReactNode }) => (
  <View style={{ alignItems: "flex-start", gap: 8, paddingVertical: 8 }}>
    <Txt size="lg" w="bold">{title}</Txt>
    <Txt color="soft" style={{ maxWidth: 520 }}>{text}</Txt>
    {action ? <View style={{ marginTop: 8 }}>{action}</View> : null}
  </View>
);
export function Skeleton({ rows = 3 }: { rows?: number }) {
  const { c } = useTheme();
  return (
    <View aria-label="Loading" role="status" style={{ gap: 12 }}>
      {Array.from({ length: rows }, (_, i) => <View key={i} style={{ height: 20, borderRadius: 10, width: `${95 - ((i * 23) % 45)}%`, backgroundColor: c.sunk }} />)}
    </View>
  );
}
/** Loading, failed and ready, handled the same way everywhere. */
export function Load<T>({ q, children, rows }: { q: { data: T | undefined; error: Error | null; refetch: () => unknown; isFetching: boolean }; children: (d: T) => ReactNode; rows?: number }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) {
    return (
      <View role="alert" style={{ gap: 12 }}>
        <Txt w="semi">{message(q.error)}</Txt>
        <Button small kind="soft" label="Try again" busy={q.isFetching} onPress={() => q.refetch()} />
      </View>
    );
  }
  return <Skeleton rows={rows} />;
}
export const Lines = ({ children }: PropsWithChildren) => <View>{children}</View>;
