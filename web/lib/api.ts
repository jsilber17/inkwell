"use client";

import { onAuthStateChanged } from "firebase/auth";
import useSWR, { mutate as defaultMutate, type Cache, type ScopedMutator, type SWRConfiguration } from "swr";
import { AUTH_DISABLED, firebaseAuth } from "./firebase";

const BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// Firebase restores the signed-in user from storage shortly after load; screens render
// from the saved copy meanwhile, and requests wait here until the user is known.
let authReady: Promise<void> | null = null;
function waitForAuth() {
  authReady ??= new Promise((resolve) => {
    const stop = onAuthStateChanged(firebaseAuth(), () => {
      stop();
      resolve();
    });
  });
  return authReady;
}

async function authHeader(): Promise<Record<string, string>> {
  if (AUTH_DISABLED) return {};
  await waitForAuth();
  const user = firebaseAuth().currentUser;
  if (!user) throw new ApiError(401, "Not signed in");
  return { Authorization: `Bearer ${await user.getIdToken()}` };
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(await authHeader()),
      ...init.headers,
    },
  });
  if (!res.ok) {
    let detail = res.statusText || `Server error (${res.status})`;
    try {
      const body = await res.json();
      if (body.detail) detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {}
    throw new ApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

export function useApi<T>(path: string | null, config?: SWRConfiguration<T>) {
  return useSWR<T>(path, (p: string) => api<T>(p), { keepPreviousData: true, ...config });
}

/** Revalidate every cached GET that starts with one of the prefixes. */
// The app's data lives in the saved cache (see DataProvider), so refreshes go through
// that cache's mutate once it registers; before then, SWR's default.
let boundMutate: ScopedMutator = defaultMutate;
export function bindMutate(m: ScopedMutator) {
  boundMutate = m;
}

export function refreshAll(...prefixes: string[]) {
  return boundMutate((key) => typeof key === "string" && prefixes.some((p) => key.startsWith(p)));
}

/** Download a file from an authenticated endpoint (e.g. the export zip). */
export async function downloadFile(path: string, fallbackName: string) {
  const res = await fetch(`${BASE}${path}`, { headers: await authHeader() });
  if (!res.ok) throw new ApiError(res.status, res.statusText);
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const post = <T,>(path: string, body?: unknown, init: RequestInit = {}) =>
  api<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body), ...init });
export const patch = <T,>(path: string, body: unknown, init: RequestInit = {}) =>
  api<T>(path, { method: "PATCH", body: JSON.stringify(body), ...init });
export const del = <T,>(path: string) => api<T>(path, { method: "DELETE" });

// ---------- saved copy of the last data shown ----------
// Every screen renders from the last data it showed (kept on this device) and then
// refreshes, so opening the app shows content at once instead of a loading state.

const CACHE_KEY = "inkwell-cache-v1";
const CACHE_MAX_ENTRIES = 60;

export function persistentCache(): Cache {
  const map = new Map<string, unknown>();
  if (typeof window === "undefined") return map as Cache;
  try {
    for (const [k, v] of JSON.parse(localStorage.getItem(CACHE_KEY) || "[]") as [string, unknown][]) map.set(k, v);
  } catch {}
  let timer: ReturnType<typeof setTimeout> | null = null;
  const save = () => {
    timer = null;
    try {
      // Only finished GET results (SWR's "$" keys are internal bookkeeping).
      const entries = [...map.entries()]
        .filter(([k, v]) => k.startsWith("/api/") && (v as { data?: unknown })?.data !== undefined)
        .map(([k, v]) => [k, { data: (v as { data: unknown }).data }])
        .slice(-CACHE_MAX_ENTRIES);
      localStorage.setItem(CACHE_KEY, JSON.stringify(entries));
    } catch {}
  };
  const schedule = () => {
    if (!timer) timer = setTimeout(save, 300);
  };
  window.addEventListener("pagehide", save);
  return {
    keys: () => map.keys(),
    get: (k: string) => map.get(k),
    set: (k: string, v: unknown) => {
      map.set(k, v);
      schedule();
    },
    delete: (k: string) => {
      map.delete(k);
      schedule();
    },
  } as Cache;
}

export function clearSavedData() {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {}
}
