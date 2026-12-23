import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Platform } from "react-native";
import { api, message } from "@/lib/api";
import { useToast } from "./toast";

/** Open the bank's own page. What happened there is always checked with the server. */
export function useBankLink() {
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      const web = Platform.OS === "web";
      const redirect = web ? `${window.location.origin}/connect` : Linking.createURL("connect");
      const r = await api<{ attempt_id: string; url: string }>("POST", "/connections/link", { redirect, mobile: !web });
      if (web) {
        try { sessionStorage.setItem("headroom.link", r.attempt_id); } catch { /* checked again on return */ }
        window.location.assign(r.url);
        return;
      }
      await WebBrowser.openAuthSessionAsync(r.url, redirect);
      router.push({ pathname: "/connect", params: { attempt: r.attempt_id } });
    } catch (e) { toast.show(message(e), { bad: true }); }
    setBusy(false);
  };
  return { start, busy };
}

/** Sign in to a bank that stopped sharing. Its history stays, unlike linking again. */
export function useReconnect() {
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const start = async (id: string) => {
    setBusy(true);
    try {
      const web = Platform.OS === "web";
      const redirect = web ? `${window.location.origin}/connect?again=1` : Linking.createURL("connect", { queryParams: { again: "1" } });
      const { url } = await api<{ url: string }>("POST", `/connections/${id}/reconnect`, { redirect, mobile: !web });
      if (web) { window.location.assign(url); return; }
      await WebBrowser.openAuthSessionAsync(url, redirect);
      router.push({ pathname: "/connect", params: { again: "1" } });
    } catch (e) { toast.show(message(e), { bad: true }); }
    setBusy(false);
  };
  return { start, busy };
}
