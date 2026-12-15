"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";

export default function LoginPage() {
  const { user, loading, signIn } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [loading, user, router]);

  return (
    <div className="flex min-h-[80vh] flex-col items-center justify-center gap-6 text-center">
      <div>
        <h1 className="font-serif text-4xl font-semibold text-ink">Inkwell</h1>
        <p className="mt-2 text-ink2">Twenty minutes a day. One craft skill at a time.</p>
      </div>
      <button className="btn-primary px-6 py-3 text-base" onClick={() => signIn().catch((e) => setError((e as Error).message))} disabled={loading}>
        Sign in with Google
      </button>
      {error && <p className="max-w-sm text-sm text-ink2">Sign-in failed: {error}</p>}
    </div>
  );
}
