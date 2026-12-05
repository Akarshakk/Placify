// Demo prep: list accounts in the demo that the seed did not create (e.g. UI test sign-ups). Lists only, by default.
//   npm run demo:prep                                   → list
//   npm run demo:prep -- --delete a@x.y --delete b@x.y  → dry run: what would be deleted
//   npm run demo:prep -- --delete a@x.y --confirm       → delete exactly those (audited)
// Seeded accounts (same id + email as the deterministic seed), Rahul and the test student are never deleted.
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

const PROTECTED = new Set(["rahul@sie.demo", "apitest@sie.demo"]);

async function main() {
  const args = process.argv.slice(2);
  const toDelete = args.flatMap((a, i) => (a === "--delete" && args[i + 1] ? [args[i + 1].toLowerCase()] : []));
  const confirm = args.includes("--confirm");
  if (args.some((a, i) => a.startsWith("--") && !["--delete", "--confirm"].includes(a) && args[i - 1] !== "--delete")) throw new Error("usage: demo:prep [--delete <email>]... [--confirm]");

  const { env } = await import("@/lib/env");
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { audit } = await import("@/lib/audit");
  const seed = await import("./seed");
  const db = createAdminClient();

  const { data: skills, error: sErr } = await db.from("skills").select("id, slug");
  if (sErr) throw new Error(sErr.message);
  seed.generate(new Map(skills.map((k) => [k.slug as string, k.id as string])),
    { hero: { github: env.HERO_GITHUB_USERNAME, leetcode: env.HERO_LEETCODE_USERNAME, codeforces: env.HERO_CODEFORCES_HANDLE } });
  const seeded = new Map((seed.T.profiles ?? []).map((p) => [p.id as string, String(p.email ?? "").toLowerCase()]));
  const demoColleges = new Map((seed.T.colleges ?? []).map((c) => [c.id as string, c.code as string]));

  const users: { id: string; email: string; created_at: string; last_sign_in_at?: string | null }[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    users.push(...data.users.map((u) => ({ id: u.id, email: (u.email ?? "").toLowerCase(), created_at: u.created_at, last_sign_in_at: u.last_sign_in_at })));
    if (data.users.length < 1000) break;
  }
  const { data: profiles } = await db.from("profiles").select("id, role, college_id");
  const prof = new Map((profiles ?? []).map((p) => [p.id as string, p]));
  const isSeeded = (u: { id: string; email: string }) => seeded.get(u.id) === u.email;

  const extra = users.filter((u) => !isSeeded(u)).map((u) => {
    const p = prof.get(u.id);
    return { ...u, role: (p?.role as string) ?? "(no profile)", college: p?.college_id ? demoColleges.get(p.college_id as string) ?? "other" : "-" };
  }).filter((u) => u.college !== "other"); // only the demo colleges (and orphans without a college)
  const tests = extra.filter((u) => u.email.startsWith("qtest."));
  const others = extra.filter((u) => !u.email.startsWith("qtest."));

  console.log(`Seeded accounts: ${seeded.size}. Accounts not created by the seed (demo colleges or no college): ${others.length}.`);
  if (others.length) {
    console.log("\nEMAIL | ROLE | COLLEGE | CREATED | LAST SIGN-IN");
    for (const u of others) console.log(`${u.email} | ${u.role} | ${u.college} | ${u.created_at.slice(0, 10)} | ${u.last_sign_in_at?.slice(0, 10) ?? "never"}`);
  }
  if (tests.length) console.log(`\n${tests.length} qtest.* test account(s) from a test run: npm run test:cleanup removes them (not listed for --delete).`);
  if (!toDelete.length) {
    if (others.length) console.log("\nNothing deleted. To remove some: npm run demo:prep -- --delete <email> [--delete <email>…] --confirm");
    return;
  }

  console.log("");
  for (const email of toDelete) {
    const u = others.find((x) => x.email === email);
    if (PROTECTED.has(email) || users.some((x) => x.email === email && isSeeded(x))) { console.log(`REFUSED ${email}: seeded demo account, never deleted`); continue; }
    if (!u) { console.log(`SKIPPED ${email}: not in the list above`); continue; }
    if (!confirm) { console.log(`WOULD DELETE ${email} (${u.role}, ${u.college}); add --confirm to do it`); continue; }
    const collegeId = (prof.get(u.id)?.college_id as string | null) ?? null;
    // Audit first (no email in the payload): the chain records that an operator removed a non-seeded account.
    await audit({ collegeId, actorId: null, actorType: "system", action: "demo_prep_user_deleted", entity: "profiles", entityId: u.id,
      payload: { role: u.role, college: u.college, created_at: u.created_at, reason: "not created by the seed (demo:prep)" } });
    const { error } = await db.auth.admin.deleteUser(u.id); // cascades to profiles → students and their rows
    console.log(error ? `FAILED ${email}: ${error.message}` : `DELETED ${email}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
