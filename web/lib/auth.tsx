"use client";

import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  type User,
} from "firebase/auth";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { draftStore } from "./draft";
import { clearSavedData } from "./api";
import { AUTH_DISABLED, firebaseAuth } from "./firebase";

// Set while signed in, so the next launch can show saved screens before Firebase
// finishes restoring the session (it takes a moment on a cold start).
const SIGNED_IN = "inkwell-signed-in";
const wasSignedIn = () => typeof window !== "undefined" && localStorage.getItem(SIGNED_IN) === "1";

type AuthState = {
  user: User | { email: string } | null;
  loading: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  // Starts "loading" on the server and the first client render alike, so saved data
  // (read from this device) only appears after hydration.
  const [user, setUser] = useState<AuthState["user"]>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (AUTH_DISABLED) {
      setUser({ email: "local-dev" });
      setLoading(false);
      return;
    }
    if (wasSignedIn()) {
      setUser((u) => u ?? { email: "" });
      setLoading(false);
    }
    return onAuthStateChanged(firebaseAuth(), (u) => {
      if (u) localStorage.setItem(SIGNED_IN, "1");
      else {
        localStorage.removeItem(SIGNED_IN);
        clearSavedData();
      }
      setUser(u);
      setLoading(false);
    });
  }, []);

  const signIn = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(firebaseAuth(), provider);
    } catch (err) {
      // Installed iOS web apps block popups; fall back to a full-page redirect.
      const code = (err as { code?: string }).code;
      if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
        await signInWithRedirect(firebaseAuth(), provider);
      } else {
        throw err;
      }
    }
  };

  const signOut = async () => {
    await draftStore.clear();
    localStorage.removeItem(SIGNED_IN);
    clearSavedData();
    if (!AUTH_DISABLED) await fbSignOut(firebaseAuth());
  };

  return <AuthContext.Provider value={{ user, loading, signIn, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/** Renders children only when signed in; otherwise sends the visitor to /login. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user && pathname !== "/login") router.replace("/login");
  }, [loading, user, pathname, router]);

  if (loading || !user) {
    return <div className="min-h-[60vh]" aria-busy />;
  }
  return <>{children}</>;
}
