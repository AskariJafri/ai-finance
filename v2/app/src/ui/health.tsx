import type { Connection, Health } from "@/lib/types";
import { Tag } from "./index";
export const HEALTH: Record<Health, { label: string; tone: "good" | "warn" | "bad"; fix: string }> = {
  ok: { label: "Up to date", tone: "good", fix: "" },
  stale: { label: "Out of date", tone: "warn", fix: "This account hasn’t updated for more than three days. Update it now." },
  needs_login: { label: "Sign in again", tone: "bad", fix: "The bank wants you to sign in again before it shares new transactions." },
  error: { label: "Not updating", tone: "bad", fix: "The last update failed. Try again, or import a file from your bank for now." },
};
// V1 can only link a bank from scratch, and that deletes what it had.
const V1_FIX = "The bank refused the last update, most likely because it wants you to sign in again. Don’t link it again in AI Finance yet: that deletes this bank’s transactions there and may bring back only recent ones.";
export const fixFor = (health: Health, origin?: Connection["origin"]) => origin === "v1" && (health === "error" || health === "needs_login") ? V1_FIX : HEALTH[health].fix;
export const HealthTag = ({ health }: { health: Health }) => <Tag label={HEALTH[health].label} tone={HEALTH[health].tone} />;
