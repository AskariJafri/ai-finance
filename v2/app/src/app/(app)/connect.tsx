import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { api, message } from "@/lib/api";
import { Button, Card, Empty, Page, Skeleton, Txt } from "@/ui";

export default function Connect() {
  const router = useRouter();
  const client = useQueryClient();
  const p = useLocalSearchParams<{ attempt?: string; again?: string }>();
  const [state, set] = useState<{ kind: "checking" | "done" | "waiting" | "error"; text?: string }>({ kind: "checking" });
  const again = p.again === "1";
  const check = useCallback(async () => {
    if (again) {
      try {
        const r = await api<{ ok: boolean; results: { name: string; ok: boolean; error?: string }[] }>("POST", "/sync");
        const bad = r.results.find((x) => !x.ok);
        await client.invalidateQueries();
        set(bad ? { kind: "waiting", text: `${bad.name}: ${bad.error ?? "it could not update."}` } : { kind: "done" });
      } catch (e) { set({ kind: "error", text: message(e) }); }
      return;
    }
    let id = p.attempt;
    if (!id) try { id = sessionStorage.getItem("headroom.link") ?? undefined; } catch { /* no storage */ }
    if (!id) return set({ kind: "error", text: "This page opens after you connect a bank. Start from Settings." });
    try {
      const r = await api<{ status: string }>("POST", `/connections/link/${id}`);
      if (r.status === "done") { await client.invalidateQueries(); set({ kind: "done" }); } else set({ kind: "waiting" });
    } catch (e) { set({ kind: "error", text: message(e) }); }
  }, [p.attempt, again, client]);
  useEffect(() => { const t = setTimeout(check, 0); return () => clearTimeout(t); }, [check]);
  const retry = () => { set({ kind: "checking" }); void check(); };
  return (
    <Page narrow title={again ? "Sign in to your bank again" : "Connect a bank"}><Card>
      {state.kind === "checking" ? <><Txt>Checking with your bank and loading transactions. This can take a minute.</Txt><Skeleton /></>
        : state.kind === "done" ? <Empty title="Your bank is connected" text="Older transactions can keep arriving for a few minutes." action={<Button label="Go to Today" onPress={() => router.replace("/today")} />} />
        : state.kind === "waiting" ? <Empty title="Not connected yet" text={state.text ?? "The bank’s page closed before it finished. If you did finish, check again in a moment."} action={<Button label="Check again" onPress={retry} />} />
        : <Empty title="That didn’t work" text={state.text ?? ""} action={<Button label="Go to Settings" onPress={() => router.replace("/settings")} />} />}
    </Card></Page>
  );
}
