"use client";

import { useEffect, type ReactNode } from "react";
import { SWRConfig, useSWRConfig } from "swr";
import { bindMutate, persistentCache } from "@/lib/api";

function BindMutate() {
  const { mutate } = useSWRConfig();
  useEffect(() => bindMutate(mutate), [mutate]);
  return null;
}

/** Keeps fetched data on the device so screens show the last copy instantly on open. */
export function DataProvider({ children }: { children: ReactNode }) {
  return (
    <SWRConfig value={{ provider: persistentCache }}>
      <BindMutate />
      {children}
    </SWRConfig>
  );
}
