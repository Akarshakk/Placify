"use client";
// Unstyled on purpose: a manual test harness for Phase 4, not product UI.
import { createBrowserClient } from "@supabase/ssr";
import { useEffect, useMemo, useState } from "react";

type Props = { supabaseUrl: string; anonKey: string; appUrl: string };

export default function DevClient({ supabaseUrl, anonKey, appUrl }: Props) {
  const supabase = useMemo(() => createBrowserClient(supabaseUrl, anonKey), [supabaseUrl, anonKey]);
  const [email, setEmail] = useState("rahul@sie.demo");
  const [password, setPassword] = useState("");
  const [me, setMe] = useState("(not loaded)");
  const [path, setPath] = useState("/api/students/me/privacy");
  const [out, setOut] = useState("");
  const [status, setStatus] = useState("");

  const show = async (res: Response) => JSON.stringify({ status: res.status, body: await res.json().catch(() => null) }, null, 2);
  const loadMe = async () => setMe(await show(await fetch("/api/me")));

  useEffect(() => {
    // Surface ?error= from /auth/callback, then load /api/me.
    const err = new URLSearchParams(window.location.search).get("error");
    fetch("/api/me").then(show).then((m) => {
      setMe(m);
      if (err) setStatus(`callback error: ${err}`);
    });
  }, []);

  const run = async (label: string, fn: () => Promise<{ error: { message: string } | null }>) => {
    const { error } = await fn();
    setStatus(error ? `${label} failed: ${error.message}` : `${label} ok`);
    await loadMe();
  };
  const link = (provider: "github" | "linkedin_oidc", scopes: string) =>
    run(`link ${provider}`, async () => {
      // read:user only for GitHub (no repo scope): public repos are read server-side with GITHUB_TOKEN.
      const { error } = await supabase.auth.linkIdentity({ provider, options: { redirectTo: `${appUrl}/auth/callback?next=/dev`, scopes } });
      return { error };
    });

  return (
    <main style={{ fontFamily: "monospace", padding: 16, maxWidth: 900 }}>
      <h1>Quasar dev harness</h1>
      <p>{status}</p>

      <form onSubmit={(e) => { e.preventDefault(); run("login", () => supabase.auth.signInWithPassword({ email, password })); }}>
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email" />{" "}
        <input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="DEMO_PASSWORD" type="password" />{" "}
        <button type="submit">Log in</button>{" "}
        <button type="button" onClick={() => run("logout", () => supabase.auth.signOut())}>Log out</button>
      </form>

      <p>
        <button onClick={() => link("github", "read:user")}>Link GitHub</button>{" "}
        <button onClick={() => link("linkedin_oidc", "openid profile email")}>Link LinkedIn</button>{" "}
        <button onClick={async () => { setOut(await show(await fetch("/api/students/me/identities/sync", { method: "POST" }))); await loadMe(); }}>
          Sync identities
        </button>
      </p>

      <h2>GET /api/me</h2>
      <pre>{me}</pre>

      <h2>Call any GET API</h2>
      <form onSubmit={async (e) => { e.preventDefault(); setOut(await show(await fetch(path))); }}>
        <input value={path} onChange={(e) => setPath(e.target.value)} style={{ width: 420 }} /> <button type="submit">GET</button>
      </form>
      <pre>{out}</pre>
    </main>
  );
}
