"use client";

import useSWR, { mutate as globalMutate, type SWRConfiguration } from "swr";
import { AUTH_DISABLED, firebaseAuth } from "./firebase";

const BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function authHeader(): Promise<Record<string, string>> {
  if (AUTH_DISABLED) return {};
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
export function refreshAll(...prefixes: string[]) {
  return globalMutate((key) => typeof key === "string" && prefixes.some((p) => key.startsWith(p)));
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
