import type { Health } from "@/lib/types";
import { Tag } from "./index";
export const HEALTH: Record<Health, { label: string; tone: "good" | "warn" | "bad"; fix: string }> = {
  ok: { label: "Up to date", tone: "good", fix: "" },
  stale: { label: "Out of date", tone: "warn", fix: "This account hasn’t updated for more than three days. Update it now." },
  needs_login: { label: "Sign in again", tone: "bad", fix: "The bank wants you to sign in again before it shares new transactions." },
  error: { label: "Not updating", tone: "bad", fix: "The last update failed. Try again, or import a file from your bank for now." },
};
export const HealthTag = ({ health }: { health: Health }) => <Tag label={HEALTH[health].label} tone={HEALTH[health].tone} />;
