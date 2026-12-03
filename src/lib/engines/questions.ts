// Question bank access with answer keys kept apart.
// questions.content = student-safe fields; question_secrets.answer = answers / hidden tests / rubrics.
// Field lists must match supabase/migrations/0005_question_secrets.sql.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

export type QuestionType = "aptitude" | "coding" | "interview";

const PUBLIC_FIELDS: Record<QuestionType, readonly string[]> = {
  aptitude: ["id", "topic", "subtopic", "difficulty", "question", "options"],
  coding: ["id", "title", "statement", "inputFormat", "outputFormat", "constraints", "tags", "difficulty", "roles", "marks", "sampleTests"],
  interview: ["id", "role", "topic", "question"],
};
const SECRET_FIELDS: Record<QuestionType, readonly string[]> = {
  aptitude: ["answerIndex", "explanation"],
  coding: ["hiddenTests", "referenceSolution"],
  interview: ["idealPoints", "rubric"],
};

const pick = (obj: Record<string, unknown>, keys: readonly string[]) =>
  Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));

/** Split a full bank question into its student-safe content and its secret answer key. */
export function splitQuestion(type: QuestionType, full: Record<string, unknown>) {
  return { content: pick(full, PUBLIC_FIELDS[type]), secret: pick(full, SECRET_FIELDS[type]) };
}

export type StudentQuestion = {
  id: string;
  type: QuestionType;
  role: string | null;
  topic: string | null;
  difficulty: number | null;
  content: Record<string, unknown>;
};

/** Questions as a student may see them. Pass the RLS-bound client (createUserClient()). */
export async function getQuestionsForStudent(db: SupabaseClient, ids: string[]): Promise<StudentQuestion[]> {
  if (ids.length === 0) return [];
  const { data, error } = await db.from("questions").select("id, type, role, topic, difficulty, content").in("id", ids);
  if (error) throw new Error(`questions: ${error.message}`);
  // content is already safe in the DB (CHECK constraint); re-pick as defence in depth.
  return (data as StudentQuestion[]).map((q) => ({ ...q, content: pick(q.content, PUBLIC_FIELDS[q.type]) }));
}

/** Answer keys for grading. SERVER-ONLY: uses the service role; never return the result to a student. */
export async function getQuestionSecrets(ids: string[]): Promise<Map<string, Record<string, unknown>>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await createAdminClient().from("question_secrets").select("question_id, answer").in("question_id", ids);
  if (error) throw new Error(`question_secrets: ${error.message}`);
  return new Map((data ?? []).map((r) => [r.question_id as string, r.answer as Record<string, unknown>]));
}
