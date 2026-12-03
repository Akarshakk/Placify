// In-app notifications. Email delivery arrives in Phase 16 by registering a hook in `notifyHooks`.
import { createAdminClient } from "@/lib/supabase/admin";

export type Notice = { title: string; body?: string; link?: string };
export type NotificationRow = { id: string; college_id: string; user_id: string; title: string; body: string | null; link: string | null };

/** Called after rows are inserted (e.g. Phase 16 pushes an email sender here). Hook errors are logged, never thrown. */
export const notifyHooks: ((rows: NotificationRow[]) => Promise<void>)[] = [];

/** Notify users; each row takes the user's college. Users without a college (recruiter, univ_admin) are skipped. */
export async function notify(userIds: string[], notice: Notice): Promise<NotificationRow[]> {
  if (userIds.length === 0) return [];
  const db = createAdminClient();
  const { data: profiles, error } = await db.from("profiles").select("id, college_id").in("id", userIds);
  if (error) throw new Error(`notify: ${error.message}`);
  const rows = (profiles ?? [])
    .filter((p) => p.college_id)
    .map((p) => ({ college_id: p.college_id, user_id: p.id, title: notice.title, body: notice.body ?? null, link: notice.link ?? null }));
  if (rows.length < userIds.length) console.warn(`[notify] skipped ${userIds.length - rows.length} user(s) without a college`);
  if (!rows.length) return [];
  const { data, error: insErr } = await db.from("notifications").insert(rows).select("id, college_id, user_id, title, body, link");
  if (insErr) throw new Error(`notify: ${insErr.message}`);
  for (const hook of notifyHooks) await hook(data as NotificationRow[]).catch((e) => console.error("[notify] hook failed", e));
  return data as NotificationRow[];
}

/** Officers + college admins of a college (the people who decide approvals). */
export async function collegeOfficerIds(collegeId: string): Promise<string[]> {
  const { data, error } = await createAdminClient()
    .from("profiles").select("id").eq("college_id", collegeId).in("role", ["officer", "college_admin"]);
  if (error) throw new Error(`collegeOfficerIds: ${error.message}`);
  return (data ?? []).map((p) => p.id as string);
}
