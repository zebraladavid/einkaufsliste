"use client";
import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase-browser";

/** Zeigt das Login, solange niemand angemeldet ist. */
export function AuthGate({ children }: { children: (session: Session) => React.ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) {
    return <div className="flex min-h-dvh items-center justify-center text-slate-400">Lade…</div>;
  }
  if (!session) return <Login />;
  return <>{children(session)}</>;
}

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase().auth.signInWithPassword({ email, password });
    if (error) {
      const reason =
        error.code === "invalid_credentials" ? "E-Mail oder Passwort falsch."
        : error.code === "email_not_confirmed" ? "E-Mail noch nicht bestätigt (in Supabase „Auto Confirm“ setzen)."
        : error.message;
      setError(`Anmeldung fehlgeschlagen: ${reason}`);
    }
    setBusy(false);
  }

  const input =
    "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 dark:border-slate-700 dark:bg-slate-900";

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-600 text-3xl">🛒</div>
          <h1 className="text-2xl font-bold">Einkaufsliste</h1>
          <p className="text-sm text-slate-500">Mit eurem gemeinsamen Account anmelden</p>
        </div>
        <input className={input} type="email" autoComplete="email" placeholder="E-Mail"
          value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input className={input} type="password" autoComplete="current-password" placeholder="Passwort"
          value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button disabled={busy}
          className="w-full rounded-xl bg-brand-600 py-3 text-base font-semibold text-white active:bg-brand-700 disabled:opacity-60">
          {busy ? "Anmelden…" : "Anmelden"}
        </button>
      </form>
    </main>
  );
}
