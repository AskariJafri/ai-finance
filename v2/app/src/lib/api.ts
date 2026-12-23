import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "http://127.0.0.1:8020").replace(/\/$/, "");
const KEY = "headroom.session";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public fields: string[] = []) {
    super(message);
  }
}
const store = Platform.OS === "web"
  ? {
      get: async () => { try { return localStorage.getItem(KEY); } catch { return null; } },
      set: async (v: string) => { try { localStorage.setItem(KEY, v); } catch { /* private window */ } },
      clear: async () => { try { localStorage.removeItem(KEY); } catch { /* private window */ } },
    }
  : {
      get: () => SecureStore.getItemAsync(KEY),
      set: (v: string) => SecureStore.setItemAsync(KEY, v),
      clear: () => SecureStore.deleteItemAsync(KEY),
    };

let access: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onEnd: () => void = () => {};
export const onSessionEnd = (fn: () => void) => { onEnd = fn; };

export type Tokens = { access_token: string; refresh_token: string };
export async function saveSession(t: Tokens) { access = t.access_token; await store.set(t.refresh_token); }
export async function dropSession() { access = null; await store.clear(); }
export const hasSession = async () => Boolean(await store.get());

async function send(method: string, path: string, body: unknown, token: string | null) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetch(`${API_URL}/api${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "offline", "Can't reach the server. Check your connection and try again.");
  }
}

async function fail(r: Response): Promise<never> {
  const d = (await r.json().catch(() => null)) as { code?: string; message?: string; fields?: string[] } | null;
  throw new ApiError(r.status, d?.code ?? "error", d?.message ?? "Something went wrong. Try again.", d?.fields ?? []);
}

const oneTab = <T,>(run: () => Promise<T>): Promise<T> =>
  Platform.OS === "web" && typeof navigator !== "undefined" && navigator.locks ? (navigator.locks.request(KEY, run) as Promise<T>) : run();
/** One refresh at a time. False only when the server says the session is over. */
function refresh(): Promise<boolean> {
  refreshing ??= oneTab(async () => {
    // Read inside the lock: another tab may just have replaced it.
    const token = await store.get();
    if (!token) return false;
    const r = await send("POST", "/auth/refresh", { refresh_token: token }, null);
    if (r.ok) { await saveSession((await r.json()) as Tokens); return true; }
    if (r.status === 401) return false;
    return fail(r);
  }).finally(() => { refreshing = null; });
  return refreshing;
}

async function call(method: string, path: string, body?: unknown): Promise<Response> {
  const open = path.startsWith("/auth/sign-") && path !== "/auth/sign-out";
  if (!open && !access && !(await refresh())) { await dropSession(); onEnd(); throw new ApiError(401, "signed_out", "Sign in to continue."); }
  let r = await send(method, path, body, open ? null : access);
  if (r.status === 401 && !open) {
    const d = (await r.clone().json().catch(() => null)) as { code?: string } | null;
    if (d?.code === "bad_credentials") return fail(r);
    if (await refresh()) r = await send(method, path, body, access);
    else { await dropSession(); onEnd(); throw new ApiError(401, "signed_out", "Your session has ended. Sign in again."); }
  }
  return r.ok ? r : fail(r);
}
export async function api<T = unknown>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  const r = await call(method, path, body);
  return (r.status === 204 ? undefined : await r.json()) as T;
}
export const apiText = async (path: string) => (await call("GET", path)).text();
export const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");
