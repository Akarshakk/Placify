import { z } from "zod";
import { AppError, getCollegeContext, ok, parseBody, withHandler } from "@/lib/api";
import { auditUser } from "@/lib/audit";
import { normalizeSkill } from "@/lib/engines/taxonomy";
import { generateJSON } from "@/lib/llm";
import { getStaticData } from "@/lib/static-data";
import { createAdminClient } from "@/lib/supabase/admin";

const Body = z.object({ role: z.string(), count: z.number().int().min(1).max(10).default(5) });
const Gen = z.object({ questions: z.array(z.object({ topic: z.string(), question: z.string().min(15), idealPoints: z.array(z.string().min(3)).min(4).max(6),
  rubric: z.object({ "0": z.string(), "1": z.string(), "2": z.string(), "3": z.string() }) })).min(1).max(10) });

/** ONE Gemini call → interview questions with ideal points + rubric, stored approved=false until an officer approves (PATCH). */
export const POST = withHandler(async (req: Request) => {
  const ctx = await getCollegeContext("officer", "college_admin");
  const { role, count } = await parseBody(req, Body);
  const r = getStaticData().roles.find((x) => x.slug === role);
  if (!r) throw new AppError(400, `Unknown role "${role}"`);
  const out = await generateJSON({
    rateLimit: { bucket: "llm:interview-generate", who: ctx.userId },
    system: "You write campus-placement interview questions for Indian engineering freshers. Each question has 4-6 ideal answer points and a 0-3 rubric "
      + "(0 = wrong/irrelevant, 1 = partial, 2 = good, 3 = excellent with example and trade-offs). Questions must be answerable verbally in 2-3 minutes.",
    prompt: `Role: ${r.name} (${r.description}). Topics to cover (use these exact slugs as topic): ${r.interviewTopics.join(", ")}. Write ${count} questions.`,
    schema: Gen,
    temperature: 0.5,
  });
  const rows = out.questions.slice(0, count).map((q) => {
    const topic = r.interviewTopics.includes(q.topic) ? q.topic : normalizeSkill(q.topic) ?? r.interviewTopics[0];
    return { id: crypto.randomUUID(), topic, q };
  });
  const { error } = await ctx.db.from("questions").insert(rows.map(({ id, topic, q }) => ({ id, college_id: ctx.collegeId, type: "interview", role, topic,
    approved: false, content: { id: `gen-int-${id.slice(0, 8)}`, role, topic, question: q.question } })));
  if (error) throw new AppError(500, "Could not save questions", error.message);
  const { error: sErr } = await createAdminClient().from("question_secrets").insert(rows.map(({ id, q }) => ({ question_id: id, college_id: ctx.collegeId,
    answer: { idealPoints: q.idealPoints, rubric: q.rubric } })));
  if (sErr) throw new AppError(500, "Could not save answer keys", sErr.message);
  await auditUser(ctx, "interview_questions_generated", "questions", null, { role, count: rows.length });
  return ok(rows.map(({ id, topic, q }) => ({ id, role, topic, question: q.question, idealPoints: q.idealPoints, rubric: q.rubric, approved: false })), 201);
});
