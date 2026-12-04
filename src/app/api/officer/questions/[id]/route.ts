import { z } from "zod";
import { AppError, getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { splitQuestion, type QuestionType } from "@/lib/engines/questions";
import { createAdminClient } from "@/lib/supabase/admin";

const Body = z.object({ approved: z.boolean().optional(), question: z.record(z.string(), z.unknown()).optional() })
  .refine((b) => b.approved !== undefined || b.question, { message: "nothing to update" });

/** Approve/unapprove or edit one of MY college's questions (the global bank is read-only). */
export const PATCH = withHandler(async (req: Request, { params }: RouteContext<"/api/officer/questions/[id]">) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const body = await parseBody(req, Body);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) throw new AppError(404, "Question not found");
  const { data: q } = await ctx.db.from("questions").select("id, type, content").eq("id", id).eq("college_id", ctx.collegeId).maybeSingle();
  if (!q) throw new AppError(404, "Question not found");
  const patch: Record<string, unknown> = {};
  if (body.approved !== undefined) patch.approved = body.approved;
  if (body.question) {
    const db = createAdminClient();
    const { data: old } = await db.from("question_secrets").select("answer").eq("question_id", id).maybeSingle();
    const { content, secret } = splitQuestion(q.type as QuestionType, { ...(q.content as object), ...(old?.answer as object), ...body.question });
    patch.content = content;
    const { error } = await db.from("question_secrets").upsert({ question_id: id, college_id: ctx.collegeId, answer: secret });
    if (error) throw new AppError(500, "Could not save answer key", error.message);
  }
  const { data, error } = await ctx.db.from("questions").update(patch).eq("id", id).select("id, type, role, topic, approved, content").single();
  if (error) throw new AppError(500, "Could not update question", error.message);
  await auditUser(ctx, "question_updated", "questions", id, { fields: Object.keys(body) });
  return ok(data);
});
