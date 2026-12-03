import { AppError, type AuthContext } from "@/lib/api";
import { getStaticData } from "@/lib/static-data";

/** ?role= (a roles.json slug), else the student's target_role, else 'sde'. 400 on an unknown slug. */
export async function resolveRole(req: Request, ctx: AuthContext): Promise<string> {
  const q = new URL(req.url).searchParams.get("role");
  const roles = new Set(getStaticData().roles.map((r) => r.slug));
  if (q) {
    if (!roles.has(q)) throw new AppError(400, `Unknown role ${q}; one of ${[...roles].join(", ")}`);
    return q;
  }
  const { data } = await ctx.db.from("students").select("target_role").eq("id", ctx.userId).maybeSingle();
  const target = data?.target_role as string | null | undefined;
  return target && roles.has(target) ? target : "sde";
}
