import { z } from "zod";
import { AppError, getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { splitQuestion } from "@/lib/engines/questions";
import { AptitudeSchema, CodingSchema, InterviewSchema } from "@/lib/static-data";
import { createAdminClient } from "@/lib/supabase/admin";

const COLS = "id, college_id, type, role, topic, difficulty, approved, content, created_at, question_secrets(answer)";
const Query = z.object({ type: z.enum(["aptitude", "coding", "interview"]).optional(), role: z.string().optional(),
  approved: z.enum(["true", "false"]).optional(), generated: z.enum(["true"]).optional() });

/**
 * My college's questions with their answer keys (officer/college_admin; secrets via RLS).
 * ?generated=true lists LLM-generated global quiz questions waiting for review instead.
 */
export const GET = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const q = Query.parse(Object.fromEntries(new URL(req.url).searchParams));
  let query = ctx.db.from("questions").select(COLS).order("created_at", { ascending: false }).limit(500);
  query = q.generated ? query.is("college_id", null).eq("content->>generated", "true") : query.eq("college_id", ctx.collegeId);
  if (q.type) query = query.eq("type", q.type);
  if (q.role) query = query.eq("role", q.role);
  if (q.approved) query = query.eq("approved", q.approved === "true");
  const { data, error } = await query;
  if (error) throw new AppError(500, "Could not load questions", error.message);
  return ok(data.map(({ question_secrets: s, ...row }) => ({ ...row, answer: (s as unknown as { answer: unknown } | null)?.answer ?? null })));
});

const SCHEMA = { aptitude: AptitudeSchema, coding: CodingSchema, interview: InterviewSchema } as const;
const Body = z.object({ type: z.enum(["aptitude", "coding", "interview"]), question: z.record(z.string(), z.unknown()), approved: z.boolean().default(true) });

/** Add a college question: validated like the global bank, split into safe content + secret answer key. */
export const POST = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const body = await parseBody(req, Body);
  const full = SCHEMA[body.type].parse({ id: `col-${crypto.randomUUID().slice(0, 8)}`, ...body.question }) as Record<string, unknown> & { topic?: string; role?: string; difficulty?: number; tags?: string[] };
  const { content, secret } = splitQuestion(body.type, full);
  const { data, error } = await ctx.db.from("questions").insert({ college_id: ctx.collegeId, type: body.type, approved: body.approved, content,
    role: body.type === "interview" ? full.role : null, topic: body.type === "coding" ? full.tags?.[0] : full.topic, difficulty: full.difficulty ?? null })
    .select("id, type, role, topic, approved").single();
  if (error) throw new AppError(500, "Could not save question", error.message);
  const { error: sErr } = await createAdminClient().from("question_secrets").insert({ question_id: data.id, college_id: ctx.collegeId, answer: secret });
  if (sErr) throw new AppError(500, "Could not save answer key", sErr.message);
  await auditUser(ctx, "question_created", "questions", data.id, { type: body.type });
  return ok(data, 201);
});
