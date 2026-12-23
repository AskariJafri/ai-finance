import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { Platform } from "react-native";
import { api, dropSession, hasSession, onSessionEnd, saveSession, type Tokens } from "./api";

type State = "loading" | "in" | "out";
type Ctx = {
  state: State;
  enter: (kind: "sign-in" | "sign-up", email: string, password: string, name?: string) => Promise<void>;
  leave: () => Promise<void>;
  forget: () => Promise<void>;
};
const AuthContext = createContext<Ctx>({ state: "loading", enter: async () => {}, leave: async () => {}, forget: async () => {} });

function device(): string {
  if (Platform.OS !== "web") return `${Platform.OS === "android" ? "Android" : "iPhone"} app`;
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac/.test(ua) ? "Mac" : "Linux";
  return `${browser} on ${os}`;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const client = useQueryClient();
  const [state, setState] = useState<State>("loading");
  const forget = useCallback(async () => { await dropSession(); client.clear(); setState("out"); }, [client]);
  useEffect(() => {
    onSessionEnd(() => { client.clear(); setState("out"); });
    hasSession().then((yes) => setState(yes ? "in" : "out")).catch(() => setState("out"));
  }, [client]);
  const value = useMemo<Ctx>(() => ({
    state, forget,
    enter: async (kind, email, password, name) => {
      const t = await api<Tokens>("POST", `/auth/${kind}`, { email: email.trim(), password, device: device(), ...(name ? { full_name: name } : {}) });
      client.clear();
      await saveSession(t);
      setState("in");
    },
    leave: async () => { await api("POST", "/auth/sign-out").catch(() => undefined); await forget(); },
  }), [state, client, forget]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);
