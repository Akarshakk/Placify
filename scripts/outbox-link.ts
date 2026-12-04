// Local helper while email sending isn't configured: print the latest mail saved for an address and its link.
// Run: npm run outbox:link -- you@example.com
// Reads the outbox with the service role from .env.local, so it only works on a machine that has those keys.
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run outbox:link -- you@example.com");
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { data, error } = await createAdminClient()
    .from("outbox")
    .select("subject, html, provider, status, created_at")
    .eq("to_email", email)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  const mail = data?.[0];
  if (!mail) throw new Error(`No saved mail for ${email}`);
  const link = /href="([^"]+)"/.exec(mail.html ?? "")?.[1]?.replace(/&#38;/g, "&");
  console.log(`${mail.subject} (${mail.provider}, ${mail.status}, ${mail.created_at})`);
  console.log(link ? `\nOpen this link in your browser:\n${link}` : "\nThis mail has no link.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
