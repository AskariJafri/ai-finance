import { describe, expect, it } from "vitest";
import { ago, axisCents, day, daysBetween, dollars, isDay, money, parseCents, percent, plural, toInput, plainReason } from "../format";

describe("money", () => {
  it("formats cents with a real minus sign", () => {
    expect(money(123456)).toBe("$1,234.56");
    expect(money(-5)).toBe("\u2212$0.05");
    expect(money(250, { sign: true })).toBe("+$2.50");
    expect(money(0, { sign: true })).toBe("$0.00");
    expect(money(199, { round: true })).toBe("$2");
    expect(axisCents(-250000)).toBe("\u2212$2.5K");
  });
  it("says unknown instead of showing zero", () => { expect(dollars(null)).toBe("Unknown"); expect(percent(undefined)).toBe("Unknown"); });
  it("reads what people type and rejects what is not an amount", () => {
    expect(parseCents("$1,234.5")).toBe(123450);
    expect(parseCents(".5")).toBe(50);
    expect(parseCents("0.29")).toBe(29);
    expect(parseCents("1.005")).toBeNull();
    for (const bad of ["", "abc", "1.2.3", "-", "1e5"]) expect(parseCents(bad)).toBeNull();
    expect(parseCents(toInput(1999))).toBe(1999);
  });
});
describe("dates", () => {
  it("never shifts a day by time zone", () => { expect(day("2026-03-01", { weekday: true, year: true })).toBe("Sun, Mar 1, 2026"); expect(daysBetween("2026-02-27", "2026-03-01")).toBe(2); });
  it("rejects dates that do not exist", () => { expect(isDay("2026-02-30")).toBe(false); expect(isDay("2028-02-29")).toBe(true); expect(isDay("2/3/26")).toBe(false); });
  it("describes age", () => { const n = Date.parse("2026-01-10T12:00:00Z"); expect(ago("2026-01-10T11:59:40Z", n)).toBe("just now"); expect(ago("2026-01-09T11:00:00Z", n)).toBe("yesterday"); expect(ago("2026-01-01T12:00:00Z", n)).toBe("9 days ago"); expect(ago(null)).toBe("never"); });
});
it("counts", () => { expect(plural(1, "bill")).toBe("1 bill"); expect(plural(0, "bill")).toBe("0 bills"); });

describe("plainReason", () => {
  it("says engine shorthand in plain words", () => {
    expect(plainReason("Rules-based read (trend score +0.79, 12-1m momentum +40%, above 200-day avg, at 52-wk high, vol 18%); AI offline.")).toBe("Based on price only: up 40% over the past year, at its highest price in a year.");
    expect(plainReason("Rules-based read (trend score -0.41, 12-1m momentum -12%, below 200-day avg, 31% below 52-wk high, vol 40%, trailing stop hit (>25% off high)); AI offline.")).toContain("down 12% over the past year, 31% below");
    expect(plainReason("Rules-based read (mixed signals); AI offline.")).toContain("no strong signal");
  });
  it("leaves ordinary sentences alone", () => {
    expect(plainReason("Steady earnings and low debt.")).toBe("Steady earnings and low debt.");
  });
});
