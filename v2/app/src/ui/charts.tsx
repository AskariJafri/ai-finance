import { useMemo, useState } from "react";
import { Pressable, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";
import { useTheme } from "@/lib/theme";
import { Txt } from "./text";

export type Datum = { x: string; y: number; low?: number; high?: number; y2?: number };
type Props = {
  data: Datum[]; format: (n: number) => string; axis: (n: number) => string; formatX: (x: string) => string; label: string;
  names: [string] | [string, string]; dashed?: boolean; band?: string; height?: number; marks?: { x: string; label: string }[]; zero?: boolean;
};
const GUTTER = 56;
function ticks(min: number, max: number): number[] {
  const raw = (max - min || 1) / 3;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.999; v += step) out.push(v);
  return out;
}

/** One line chart for the whole app: range band, second series, scrubbing, and a table. */
export function LineChart({ data, format, axis, formatX, label, names, dashed, band, height = 220, marks = [], zero }: Props) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const g = useMemo(() => {
    const ys = data.flatMap((d) => [d.y, d.low ?? d.y, d.high ?? d.y, d.y2 ?? d.y]);
    if (zero) ys.push(0);
    const t = ticks(Math.min(...ys), Math.max(...ys));
    const lo = t[0] ?? 0, hi = t[t.length - 1] ?? 1;
    const X = (i: number) => (data.length > 1 ? (i / (data.length - 1)) * (w - GUTTER - 6) + GUTTER : w / 2);
    const Y = (v: number) => height - 8 - ((v - lo) / (hi - lo || 1)) * (height - 26);
    const line = (get: (d: Datum) => number) => data.map((d, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(get(d)).toFixed(1)}`).join("");
    const area = line((d) => d.high ?? d.y) + data.map((_, k) => { const i = data.length - 1 - k; const d = data[i]!; return `L${X(i).toFixed(1)},${Y(d.low ?? d.y).toFixed(1)}`; }).join("") + "Z";
    return { t, X, Y, main: line((d) => d.y), second: line((d) => d.y2 ?? d.y), area };
  }, [data, w, height, zero]);
  if (data.length === 0) return null;
  const move = (e: GestureResponderEvent | { nativeEvent: { offsetX?: number; locationX?: number } }) => {
    const n = e.nativeEvent as { offsetX?: number; locationX?: number };
    const x = n.offsetX ?? n.locationX ?? 0;
    setAt(Math.max(0, Math.min(data.length - 1, Math.round(((x - GUTTER) / Math.max(1, w - GUTTER - 6)) * (data.length - 1)))));
  };
  const step = (d: number) => setAt((v) => Math.max(0, Math.min(data.length - 1, (v ?? data.length - 1) + d)));
  const p = data[at ?? -1];
  const first = data[0]!, last = data[data.length - 1]!;
  const two = names.length === 2;
  const every = Math.max(1, Math.ceil(data.length / 14));
  return (
    <View style={{ gap: 8 }}>
      <View aria-live="polite" style={{ minHeight: 24, flexDirection: "row", flexWrap: "wrap", columnGap: 16 }}>
        {p ? (
          <Txt size="sm" w="semi" num>
            {formatX(p.x)}: {two ? `${names[0]} ` : ""}{format(p.y)}{two && p.y2 != null ? `, ${names[1]} ${format(p.y2)}` : ""}{band && p.low != null && p.high != null ? ` (${format(p.low)} to ${format(p.high)})` : ""}
          </Txt>
        ) : (
          <>
            <Key color={c.chart} dashed={dashed} text={names[0]} />
            {names[1] ? <Key color={c.chart2} text={names[1]} /> : null}
            {band ? <Key color={c.chart} box text={band} /> : null}
          </>
        )}
      </View>
      <View role="img" aria-label={`${label}. Starts at ${format(first.y)} on ${formatX(first.x)} and ends at ${format(last.y)} on ${formatX(last.x)}. Use the arrow keys to read values.`}
        onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
        {...({ tabIndex: 0, onKeyDown: (e: { key?: string; nativeEvent?: { key: string }; preventDefault: () => void }) => {
          const k = e.key ?? e.nativeEvent?.key;
          if (k === "ArrowLeft" || k === "ArrowRight") { e.preventDefault(); step(k === "ArrowLeft" ? -1 : 1); }
          if (k === "Escape") setAt(null);
        }, onPointerMove: move, onPointerLeave: () => setAt(null) } as object)}
        onStartShouldSetResponder={() => true} onResponderGrant={move} onResponderMove={move}
        style={{ height, justifyContent: "flex-end" }}>
        {w > 0 && (
          <View style={{ pointerEvents: "none" }}>
            <Svg width={w} height={height}>
              {g.t.map((v) => <Line key={v} x1={GUTTER} x2={w} y1={g.Y(v)} y2={g.Y(v)} stroke={v === 0 ? c.mute : c.line} strokeWidth={1} />)}
              {band ? <Path d={g.area} fill={c.chart} opacity={0.16} /> : null}
              {two ? <Path d={g.second} stroke={c.chart2} strokeWidth={2} fill="none" /> : null}
              <Path d={g.main} stroke={c.chart} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeDasharray={dashed ? "6 5" : undefined} />
              {marks.map((m) => { const i = data.findIndex((d) => d.x === m.x); return i < 0 ? null : <Circle key={m.x + m.label} cx={g.X(i)} cy={g.Y(data[i]!.y)} r={4.5} fill={c.good} stroke={c.card} strokeWidth={2} />; })}
              {data.length === 1 ? <Circle cx={g.X(0)} cy={g.Y(first.y)} r={5} fill={c.chart} /> : null}
              {p && at != null ? <><Line x1={g.X(at)} x2={g.X(at)} y1={0} y2={height} stroke={c.soft} strokeWidth={1} /><Circle cx={g.X(at)} cy={g.Y(p.y)} r={5} fill={c.chart} stroke={c.card} strokeWidth={2} /></> : null}
            </Svg>
            {g.t.map((v) => <Txt key={v} size="xs" color="soft" num style={{ position: "absolute", left: 0, width: GUTTER - 8, textAlign: "right", top: g.Y(v) - 9 }}>{axis(v)}</Txt>)}
          </View>
        )}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingLeft: GUTTER }}>
        <Txt size="xs" color="soft">{formatX(first.x)}</Txt>
        {data.length > 1 ? <Txt size="xs" color="soft">{formatX(last.x)}</Txt> : null}
      </View>
      <Pressable role="button" aria-expanded={table} onPress={() => setTable(!table)} style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}>
        <Txt size="sm" w="bold" color="primary">{table ? "Hide the numbers" : "Show the numbers"}</Txt>
      </Pressable>
      {table ? (
        <View role="table" aria-label={label}>
          {data.filter((_, i) => i % every === 0 || i === data.length - 1).map((d) => (
            <View role="row" key={d.x} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 5, borderTopWidth: 1, borderColor: c.line }}>
              <Txt role="cell" size="sm">{formatX(d.x)}</Txt>
              <Txt role="cell" size="sm" num style={{ textAlign: "right", flexShrink: 1 }}>{format(d.y)}{two && d.y2 != null ? ` / ${format(d.y2)}` : ""}{band && d.low != null && d.high != null ? ` (${format(d.low)} to ${format(d.high)})` : ""}</Txt>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
const Key = ({ color, text, dashed, box }: { color: string; text: string; dashed?: boolean; box?: boolean }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
    <Svg width={18} height={12}>{box ? <Rect width={18} height={12} rx={3} fill={color} opacity={0.22} /> : <Line x1={0} x2={18} y1={6} y2={6} stroke={color} strokeWidth={2.5} strokeDasharray={dashed ? "5 4" : undefined} />}</Svg>
    <Txt size="sm" color="soft">{text}</Txt>
  </View>
);

/** Ranked amounts. One measure, so one colour. */
export function Bars({ rows, format }: { rows: { key: string; name: string; value: number }[]; format: (n: number) => string }) {
  const { c } = useTheme();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <View role="list" style={{ gap: 12 }}>
      {rows.map((r) => (
        <View role="listitem" key={r.key} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
            <Txt size="sm" w="semi" style={{ flexShrink: 1 }}>{r.name}</Txt><Txt size="sm" w="bold" num>{format(r.value)}</Txt>
          </View>
          <View style={{ height: 8, borderRadius: 4, width: `${Math.max(1, (Math.max(0, r.value) / max) * 100)}%`, backgroundColor: c.chart }} />
        </View>
      ))}
    </View>
  );
}
