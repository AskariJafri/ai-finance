const whole = new Intl.NumberFormat("en-CA", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Integer cents to dollars. Everything is CAD, so the symbol is plain "$". */
export function money(cents: number, opts: { round?: boolean; sign?: boolean } = {}): string {
  const abs = Math.abs(cents) / 100;
  const body = "$" + (opts.round ? whole : exact).format(abs);
  if (cents < 0) return "\u2212" + body;
  return opts.sign && cents > 0 ? "+" + body : body;
}
/** V1's investing engine speaks dollars, not cents. */
export const dollars = (n: number | null | undefined, opts?: { round?: boolean; sign?: boolean }) =>
  n == null ? "Unknown" : money(Math.round(n * 100), opts);
export const percent = (n: number | null | undefined, digits = 1, sign = false) =>
  n == null ? "Unknown" : `${n < 0 ? "\u2212" : sign && n > 0 ? "+" : ""}${Math.abs(n * 100).toFixed(digits)}%`;

/** "1,234.5" to 123450. Null when it is not an amount. */
export function parseCents(text: string): number | null {
  const s = text.replace(/[$,\s]/g, "").replace("\u2212", "-");
  if (!/^-?(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}
export const toInput = (cents: number) => (cents / 100).toFixed(2).replace(/\.00$/, "");

const short = new Intl.NumberFormat("en-CA", { notation: "compact", maximumFractionDigits: 1 });
/** Axis labels: "$2.5K". */
export const axisCents = (cents: number) => `${cents < 0 ? "\u2212" : ""}$${short.format(Math.abs(cents) / 100)}`;
export const axisDollars = (n: number) => axisCents(n * 100);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Dates are calendar days. Parsing them as UTC keeps every time zone on the same day. */
const utc = (iso: string) => new Date(iso.slice(0, 10) + "T00:00:00Z");
export function day(iso: string, opts: { weekday?: boolean; year?: boolean } = {}): string {
  const d = utc(iso);
  if (Number.isNaN(d.getTime())) return "";
  const base = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return (opts.weekday ? `${DAYS[d.getUTCDay()]}, ` : "") + base + (opts.year ? `, ${d.getUTCFullYear()}` : "");
}
export const month = (iso: string) => `${MONTHS[utc(iso).getUTCMonth()]} ${utc(iso).getUTCFullYear()}`;
export const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(utc(s).getTime()) && utc(s).toISOString().startsWith(s);
export function daysBetween(a: string, b: string) {
  return Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);
}
export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return "never";
  const min = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.floor(min / 60)} h ago`;
  const d = Math.floor(min / 1440);
  return d === 1 ? "yesterday" : `${d} days ago`;
}
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
/** V1's engine explains itself in trading shorthand. Say it in plain words. */
export function plainReason(text: string): string {
  const m = /^Rules-based read \((.*)\); AI offline\.?$/s.exec(text.trim());
  if (!m) return text.replace(/\b1 share\(s\)/g, "1 share").replace("share(s)", "shares").replace(" That is the risk nobody is paid to take.", " Spreading money across more holdings lowers it.");
  const s = m[1]!;
  const said: string[] = [];
  const year = /momentum ([+-]\d+)%/.exec(s);
  if (year) said.push(Number(year[1]) >= 0 ? `up ${Number(year[1])}% over the past year` : `down ${-Number(year[1])}% over the past year`);
  if (/at 52-wk high/.test(s)) said.push("at its highest price in a year");
  const off = /(\d+)% below 52-wk high/.exec(s);
  if (off) said.push(`${off[1]}% below its highest price in a year`);
  if (!year && /uptrend|above 200-day/.test(s)) said.push("trending up");
  if (!year && /downtrend|below 200-day/.test(s)) said.push("trending down");
  if (/trailing stop hit/.test(s)) said.push("has fallen far enough from its high to suggest selling");
  if (/spiked this month/.test(s)) said.push("jumped this month, so waiting may be wiser");
  return said.length ? `Based on price only: ${said.join(", ")}.` : "Based on price only, with no strong signal either way.";
}

export const EVERY: Record<string, string> = {
  weekly: "week", biweekly: "two weeks", monthly: "month", quarterly: "three months", yearly: "year",
};
