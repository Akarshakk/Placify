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
  const [evidence, setEvidence] = useState("(not loaded)");
  const [skills, setSkills] = useState("python");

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

  const call = async (method: string, url: string, body?: unknown) => {
    const init: RequestInit = { method };
    if (body instanceof FormData) init.body = body;
    else if (body !== undefined) Object.assign(init, { body: JSON.stringify(body), headers: { "content-type": "application/json" } });
    setOut(await show(await fetch(url, init)));
    setEvidence(await show(await fetch("/api/students/me/evidence")));
  };
  const claim = (type: string) => {
    const handle = window.prompt(`${type} handle`);
    if (handle) call("POST", `/api/students/me/sources/${type}/claim`, { handle });
  };
  const upload = (url: string, extra?: Record<string, string>) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.set("file", file);
    for (const [k, v] of Object.entries(extra ?? {})) form.set(k, v);
    call("POST", url, form);
    e.target.value = "";
  };

  return (
    <main style={{ fontFamily: "monospace", padding: 16, maxWidth: 900 }}>
      <h1>Placify dev harness</h1>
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

      <h2>Evidence (Phase 5)</h2>
      <p>
        <button onClick={() => call("POST", "/api/students/me/sync")}>Sync all</button>{" "}
        <button onClick={() => claim("leetcode")}>Claim LeetCode</button>{" "}
        <button onClick={() => call("POST", "/api/students/me/sources/leetcode/verify")}>Verify LeetCode</button>{" "}
        <button onClick={() => claim("codeforces")}>Claim Codeforces</button>{" "}
        <button onClick={() => call("POST", "/api/students/me/sources/codeforces/verify")}>Verify Codeforces</button>
      </p>
      <p>
        Upload resume (PDF) <input type="file" accept="application/pdf" onChange={upload("/api/students/me/import/resume")} />
        <br />
        Upload LinkedIn export (ZIP/PDF) <input type="file" accept=".zip,application/pdf" onChange={upload("/api/students/me/import/linkedin")} />
        <br />
        Upload evidence (lab/competition) — claimed skills <input value={skills} onChange={(e) => setSkills(e.target.value)} />{" "}
        <input type="file" accept=".pdf,.png,.jpg,.jpeg,.zip" onChange={upload("/api/students/me/evidence/upload", { title: "Dev upload", kind: "lab", claimed_skills: skills })} />
      </p>
      <p><button onClick={async () => setEvidence(await show(await fetch("/api/students/me/evidence")))}>Refresh my evidence</button></p>
      <h2>Drives &amp; eligibility (Phase 8–9)</h2>
      <p>
        <button onClick={() => call("GET", "/api/students/me/drives")}>My drives</button>{" "}
        <button onClick={() => {
          const decision_id = window.prompt("decision id (from My drives)");
          const reason = decision_id && window.prompt("reason (≥10 chars)");
          if (decision_id && reason) call("POST", "/api/students/me/appeals", { decision_id, reason });
        }}>Appeal a decision</button>{" "}
        <button onClick={() => { const id = window.prompt("drive id"); if (id) call("POST", `/api/students/me/drives/${id}/apply`); }}>Apply to drive</button>{" "}
        <button onClick={() => call("GET", "/api/officer/appeals?status=pending")}>Officer: pending appeals</button>
      </p>
      <h2>Mock Drive &amp; quizzes (Phase 10)</h2>
      <p>
        <button onClick={() => call("POST", "/api/students/me/mock/start", {})}>Start mock (my target role)</button>{" "}
        <button onClick={() => call("GET", "/api/students/me/mock")}>My mock history</button>{" "}
        <button onClick={() => { const id = window.prompt("attempt id"); if (id) call("POST", `/api/students/me/mock/${id}/complete`); }}>Complete mock</button>{" "}
        <button onClick={() => { const skill = window.prompt("skill slug", "docker"); if (skill) call("POST", "/api/students/me/quiz/start", { skill }); }}>Start skill quiz</button>{" "}
        <button onClick={() => call("GET", "/api/officer/mock/reports")}>Officer: mock reports</button>
      </p>
      <pre>{evidence}</pre>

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
