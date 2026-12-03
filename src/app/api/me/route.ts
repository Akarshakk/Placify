import { getAuthContext, ok, withHandler } from "@/lib/api";

const count = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>) => {
  const { count, error } = await q;
  if (error) throw new Error(error.message);
  return count ?? 0;
};

/** The signed-in user: profile, role, college, own student row + sources (students), and quick counts. */
export const GET = withHandler(async () => {
  const ctx = await getAuthContext();
  const { db, userId } = ctx;
  const isStudent = ctx.role === "student";

  const [college, university, student, sources, unread, skills, applications] = await Promise.all([
    ctx.collegeId ? db.from("colleges").select("id, name, code, tier").eq("id", ctx.collegeId).maybeSingle().then((r) => r.data) : null,
    ctx.universityId ? db.from("universities").select("id, name").eq("id", ctx.universityId).maybeSingle().then((r) => r.data) : null,
    isStudent ? db.from("students").select("*, is_minor").eq("id", userId).maybeSingle().then((r) => r.data) : null,
    isStudent
      ? db.from("sources").select("id, type, handle, consent_on, owner_verified, last_synced, consent_granted_at, revoked_at").eq("student_id", userId)
          .then((r) => r.data ?? [])
      : [],
    count(db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("read", false)),
    isStudent ? db.from("student_skills").select("state").eq("student_id", userId).then((r) => r.data ?? []) : [],
    isStudent ? count(db.from("applications").select("id", { count: "exact", head: true }).eq("student_id", userId)) : null,
  ]);

  const skillCounts = isStudent
    ? { claimed: 0, verified: 0, expired: 0, ...Object.fromEntries(
        ["claimed", "verified", "expired"].map((s) => [s, skills.filter((k: { state: string }) => k.state === s).length])) }
    : undefined;

  return ok({
    profile: ctx.profile,
    role: ctx.role,
    college,
    university,
    ...(isStudent ? { student, sources } : {}),
    counts: { unreadNotifications: unread, ...(isStudent ? { skills: skillCounts, applications } : {}) },
  });
});
