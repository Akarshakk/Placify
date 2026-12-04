// Mock Drive logic: question draw, grading, marks and the report. Pure: no DB, no LLM.
import { getStaticData } from "@/lib/static-data";

export const ROUND_MINUTES = { aptitude: 30, coding: 60 } as const;
export const APTITUDE_TOPICS = ["quant", "logical", "verbal"] as const;
export const INTERVIEW_MARKS = 4; // per question; 5 questions → 20
export const CODING_MARKS = 10; // per problem; 2 problems → 20
export const WEAK_BELOW = 60;

type Rng = () => number;
const shuffle = <T>(xs: T[], rng: Rng) => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export type BankQ = { id: string; topic: string | null; difficulty: number | null };

/**
 * 10 per aptitude topic, mixed difficulty (target 3 easy / 5 medium / 2 hard, topped up from whatever is left),
 * preferring questions not in `exclude` (the student's previous attempt).
 */
export function drawAptitude(bank: BankQ[], exclude: Set<string>, rng: Rng = Math.random): string[] {
  const out: string[] = [];
  for (const topic of APTITUDE_TOPICS) {
    const pool = shuffle(bank.filter((q) => q.topic === topic), rng);
    const fresh = pool.filter((q) => !exclude.has(q.id));
    // Difficulty mix from fresh questions, then top up with any fresh one, and only then with repeats.
    const picked: BankQ[] = [];
    for (const [difficulty, n] of [[1, 3], [2, 5], [3, 2]] as const) picked.push(...fresh.filter((q) => q.difficulty === difficulty).slice(0, n));
    picked.push(...[...fresh, ...pool.filter((q) => exclude.has(q.id))].filter((q) => !picked.includes(q)).slice(0, 10 - picked.length));
    out.push(...picked.slice(0, 10).map((q) => q.id));
  }
  return out;
}

/** n items, preferring ones not in `exclude`. */
export function pickFresh<T extends { id: string }>(items: T[], n: number, exclude: Set<string>, rng: Rng = Math.random): T[] {
  return shuffle(items, rng).sort((a, b) => Number(exclude.has(a.id)) - Number(exclude.has(b.id))).slice(0, n);
}

export type AptitudeKey = { id: string; topic: string; subtopic: string; answerIndex: number };
export type AptitudeResult = { score: number; max: number; byTopic: Record<string, number>; bySubtopic: Record<string, { correct: number; total: number }>;
  wrong: { id: string; topic: string; subtopic: string }[] };

/** One mark per correct answer; per-topic percentages and per-subtopic counts. Unanswered = wrong. */
export function gradeAptitude(keys: AptitudeKey[], answers: Record<string, number>): AptitudeResult {
  const byTopic: Record<string, [number, number]> = {};
  const bySubtopic: Record<string, { correct: number; total: number }> = {};
  const wrong: AptitudeResult["wrong"] = [];
  for (const k of keys) {
    const ok = answers[k.id] === k.answerIndex;
    const t = (byTopic[k.topic] ??= [0, 0]);
    const s = (bySubtopic[k.subtopic] ??= { correct: 0, total: 0 });
    t[1]++;
    s.total++;
    if (ok) { t[0]++; s.correct++; } else wrong.push({ id: k.id, topic: k.topic, subtopic: k.subtopic });
  }
  return { score: keys.length - wrong.length, max: keys.length,
    byTopic: Object.fromEntries(Object.entries(byTopic).map(([k, [c, n]]) => [k, pct(c, n)])), bySubtopic, wrong };
}

/** 10 × passed/total, rounded to the nearest 0.5. */
export const codingMarks = (passed: number, total: number) => (total ? Math.round(((CODING_MARKS * passed) / total) * 2) / 2 : 0);
/** Rubric score 0–3 → 0–4 marks (2 decimals). */
export const interviewMarks = (score: number) => Math.round(((Math.max(0, Math.min(3, score)) * INTERVIEW_MARKS) / 3) * 100) / 100;
const pct = (got: number, max: number) => (max ? Math.round((100 * got) / max) : 0);
const r1 = (n: number) => Math.round(n * 10) / 10;

export type CodingProblemResult = { id: string; title: string; tags: string[]; passed: number; total: number; marks: number; late: boolean; tests: boolean[] };
export type InterviewResult = { id: string; topic: string; question: string; score: number; marks: number; covered: string[]; missed: string[]; feedback: string };

export type MockReport = {
  rounds: {
    aptitude: { score: number; max: number; byTopic: Record<string, number>; late: boolean };
    coding: { score: number; max: number; perProblem: CodingProblemResult[] };
    interview: { score: number; max: number; perQuestion: InterviewResult[] };
  };
  /** Skill slugs scored below 60%. */
  weakTopics: string[];
  marksLost: string[];
  /** Per-skill percentages: these become the mock evidence (≥ 70% verifies, Phase 6). */
  skillScores: Record<string, number>;
};

const APT_SKILL: Record<string, string> = { quant: "aptitude-quant", logical: "aptitude-logical", verbal: "aptitude-verbal" };
const titleCase = (s: string) => s.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** Rounds → report. Unattempted rounds score 0 of their max. */
export function buildReport(input: {
  aptitude: (AptitudeResult & { late: boolean }) | null; aptitudeMax: number;
  coding: CodingProblemResult[]; codingCount: number;
  interview: InterviewResult[]; interviewCount: number;
}): MockReport {
  const names = new Map(getStaticData().skills.map((s) => [s.slug, s.name]));
  const name = (slug: string) => names.get(slug) ?? titleCase(slug);
  const acc = new Map<string, [number, number]>(); // slug → [got, max]
  const addScore = (slug: string, got: number, max: number) => {
    const a = acc.get(slug) ?? [0, 0];
    acc.set(slug, [a[0] + got, a[1] + max]);
  };
  const marksLost: string[] = [];

  const apt = input.aptitude;
  if (apt) {
    for (const [topic, p] of Object.entries(apt.byTopic)) addScore(APT_SKILL[topic] ?? topic, p, 100);
    const lostBySub = Object.entries(apt.bySubtopic).filter(([, s]) => s.correct < s.total).sort((a, b) => (b[1].total - b[1].correct) - (a[1].total - a[1].correct));
    for (const [sub, s] of lostBySub.slice(0, 4)) marksLost.push(`Lost ${s.total - s.correct} mark${s.total - s.correct > 1 ? "s" : ""} on ${titleCase(sub)} questions`);
  } else marksLost.push(`Aptitude round not attempted (${input.aptitudeMax} marks)`);

  input.coding.forEach((c, i) => {
    for (const tag of c.tags) addScore(tag, c.marks, CODING_MARKS);
    if (c.passed < c.total) marksLost.push(`Failed ${c.total - c.passed} hidden test${c.total - c.passed > 1 ? "s" : ""} on Problem ${i + 1} (${c.title})`);
    if (c.late) marksLost.push(`Problem ${i + 1} was submitted after the 60-minute limit (flagged late)`);
  });
  const codingMissing = input.codingCount - input.coding.length;
  if (codingMissing > 0) marksLost.push(`${codingMissing} coding problem${codingMissing > 1 ? "s" : ""} not submitted (${codingMissing * CODING_MARKS} marks)`);

  for (const q of input.interview) {
    addScore(q.topic, q.marks, INTERVIEW_MARKS);
    const lost = r1(INTERVIEW_MARKS - q.marks);
    if (lost > 0) marksLost.push(`Lost ${lost} mark${lost === 1 ? "" : "s"} on ${name(q.topic)} interview question${q.missed.length ? ` (missed: ${q.missed.slice(0, 2).join("; ")})` : ""}`);
  }
  const interviewMissing = input.interviewCount - input.interview.length;
  if (interviewMissing > 0) marksLost.push(`${interviewMissing} interview question${interviewMissing > 1 ? "s" : ""} not answered (${interviewMissing * INTERVIEW_MARKS} marks)`);

  const skillScores = Object.fromEntries([...acc].map(([slug, [got, max]]) => [slug, pct(got, max)]));
  const codingScore = input.coding.reduce((s, c) => s + c.marks, 0);
  const interviewScore = r1(input.interview.reduce((s, q) => s + q.marks, 0));
  return {
    rounds: {
      aptitude: { score: apt?.score ?? 0, max: input.aptitudeMax, byTopic: apt?.byTopic ?? {}, late: apt?.late ?? false },
      coding: { score: codingScore, max: input.codingCount * CODING_MARKS, perProblem: input.coding },
      interview: { score: interviewScore, max: input.interviewCount * INTERVIEW_MARKS, perQuestion: input.interview },
    },
    weakTopics: Object.entries(skillScores).filter(([, p]) => p < WEAK_BELOW).sort((a, b) => a[1] - b[1]).map(([s]) => s),
    marksLost,
    skillScores,
  };
}

/** Is a round submission late? (server clock vs round start + limit) */
export const isLate = (startedAt: string, round: keyof typeof ROUND_MINUTES, now = new Date()) =>
  now.getTime() > Date.parse(startedAt) + ROUND_MINUTES[round] * 60_000;
