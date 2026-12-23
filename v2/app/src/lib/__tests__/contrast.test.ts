import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
// Read from source: importing the theme would pull in React Native.
const src = readFileSync("src/lib/theme.tsx", "utf8");
const palette = (start: string) => Object.fromEntries([...src.slice(src.indexOf(start), src.indexOf("};", src.indexOf(start))).matchAll(/(\w+): "(#[0-9A-F]{6})"/gi)].map((m) => [m[1], m[2]])) as Record<string, string>;
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); };
it.each([["light", "const light"], ["dark", "const dark"]])("%s text and controls meet WCAG AA", (_, start) => {
  const c = palette(start);
  const text = [["ink", "bg"], ["ink", "card"], ["ink", "sunk"], ["ink", "tint"], ["ink", "warnTint"], ["ink", "badTint"], ["soft", "bg"], ["soft", "card"], ["soft", "sunk"], ["primary", "card"], ["primary", "bg"], ["primary", "tint"], ["onPrimary", "primary"], ["good", "card"], ["good", "goodTint"], ["bad", "card"], ["bad", "badTint"], ["warn", "card"], ["warn", "warnTint"], ["card", "bad"], ["bg", "ink"]] as const;
  for (const [f, b] of text) expect(ratio(c[f]!, c[b]!), `${f} on ${b}`).toBeGreaterThanOrEqual(4.5);
  for (const [f, b] of [["field", "card"], ["chart", "card"], ["chart2", "card"], ["good", "card"]] as const) expect(ratio(c[f]!, c[b]!), `${f} on ${b}`).toBeGreaterThanOrEqual(3);
});
