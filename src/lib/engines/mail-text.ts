// Pure mail text helpers (no env, no DB).
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Reserved/demo domains: recorded in the outbox as 'skipped', never delivered (seeded users and companies live here). */
export const undeliverable = (to: string) => /\.(demo|invalid|test|example|localhost)$|@example\.(com|org|net)$/i.test(to.trim());

/** Fill {{placeholders}} (HTML-escaped unless html=false, e.g. subjects); unknown ones become empty. */
export const fill = (tpl: string, vars: Record<string, string | number | null | undefined>, html = true) =>
  tpl.replace(/\{\{(\w+)\}\}/g, (_, k: string) => { const v = String(vars[k] ?? ""); return html ? esc(v) : v; });
