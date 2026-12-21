import { TextStyle } from "react-native";

import { Change } from "../ui/Money";

/**
 * One gain/loss figure. Kept as a name for existing call sites; the drawing
 * lives in `Change`, which pairs colour with a sign and an arrow.
 * `pct` is a fraction (0.0124 -> "+1.24%").
 */
export function PnlText({
  amount,
  pct,
  currency = "CAD",
  placeholder = "—",
  style,
}: {
  amount: number | null | undefined;
  pct?: number | null;
  currency?: string;
  /** Shown when the figure is unknown — a new position has no yesterday. */
  placeholder?: string;
  style?: TextStyle;
}) {
  return <Change amount={amount} pct={pct} currency={currency} placeholder={placeholder} style={style} />;
}
