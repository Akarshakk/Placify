// Static reference data in /data: zod schemas + parsed, typed accessors.
// Validated in depth by `npm run validate:data`.
import { z } from "zod";
import skillsJson from "../../data/skills.json";
import rolesJson from "../../data/roles.json";
import resourcesJson from "../../data/resources.json";
import aptitudeJson from "../../data/questions/aptitude.json";
import codingJson from "../../data/questions/coding.json";
import interviewJson from "../../data/questions/interview.json";
import briefsJson from "../../data/project-briefs.json";
import prereqsJson from "../../data/skill-prereqs.json";

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "must be lowercase kebab-case");
const lower = z.string().refine((s) => s === s.toLowerCase(), "must be lowercase");
const level = z.number().int().min(1).max(3);
const test = z.object({ stdin: z.string(), stdout: z.string() });

export const SKILL_CATEGORIES = ["frontend", "backend", "dsa", "cloud_devops", "data_ml", "core_cs", "soft"] as const;

export const SkillSchema = z.object({
  slug,
  name: z.string().min(1),
  category: z.enum(SKILL_CATEGORIES),
  aliases: z.array(lower),
  detect: z.object({
    languages: z.array(z.string()).optional(),
    packages: z.array(z.string()).optional(),
    files: z.array(z.string()).optional(),
    leetcodeTags: z.array(z.string()).optional(),
  }),
});

export const RoleSchema = z.object({
  slug,
  name: z.string().min(1),
  description: z.string().min(1),
  skills: z.array(z.object({ slug, weight: z.number().min(0.1).max(1), required: z.boolean() })).min(1),
  codingProblemTags: z.array(slug),
  interviewTopics: z.array(slug),
  aptitudeWeight: z.number().min(0).max(1),
});

export const ResourceSchema = z.object({
  skillSlug: slug,
  title: z.string().min(1),
  url: z.url(),
  type: z.enum(["docs", "course", "practice", "roadmap"]),
  free: z.literal(true),
});

export const AptitudeSchema = z.object({
  id: z.string().min(1),
  topic: z.enum(["quant", "logical", "verbal"]),
  subtopic: slug,
  difficulty: level,
  question: z.string().min(1),
  options: z.array(z.string().min(1)).length(4),
  answerIndex: z.number().int().min(0).max(3),
  explanation: z.string().min(1),
});

export const CodingSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  statement: z.string().min(1),
  inputFormat: z.string().min(1),
  outputFormat: z.string().min(1),
  constraints: z.string().min(1),
  tags: z.array(slug).min(1),
  difficulty: level,
  roles: z.array(slug).min(1),
  marks: z.literal(10),
  sampleTests: z.array(test).length(2),
  hiddenTests: z.array(test).length(8),
  referenceSolution: z.object({ language: z.literal("python3"), code: z.string().min(1) }),
});

export const InterviewSchema = z.object({
  id: z.string().min(1),
  role: slug,
  topic: slug,
  question: z.string().min(1),
  idealPoints: z.array(z.string().min(1)).min(4).max(6),
  rubric: z.object({ "0": z.string(), "1": z.string(), "2": z.string(), "3": z.string() }),
});

export const DetectSchema = z.object({ files: z.array(z.string()).optional(), packages: z.array(z.string()).optional(), languages: z.array(z.string()).optional() });
export const BriefSchema = z.object({ title: z.string().min(3), brief: z.string().min(20), acceptance: z.string().min(5), detect: DetectSchema });

export const staticSchemas = {
  skills: z.array(SkillSchema),
  roles: z.array(RoleSchema),
  resources: z.array(ResourceSchema),
  aptitude: z.array(AptitudeSchema),
  coding: z.array(CodingSchema),
  interview: z.array(InterviewSchema),
  /** Learning-path project briefs, keyed by skill slug. */
  briefs: z.record(slug, BriefSchema),
  /** prerequisite slug → skills it unlocks ("_note" is documentation). */
  prereqs: z.record(z.string(), z.union([z.array(slug), z.string()])),
};

export const rawStaticData = {
  skills: skillsJson,
  roles: rolesJson,
  resources: resourcesJson,
  aptitude: aptitudeJson,
  coding: codingJson,
  interview: interviewJson,
  briefs: briefsJson,
  prereqs: prereqsJson,
} as const;

export type Skill = z.infer<typeof SkillSchema>;
export type Role = z.infer<typeof RoleSchema>;
export type Resource = z.infer<typeof ResourceSchema>;
export type AptitudeQuestion = z.infer<typeof AptitudeSchema>;
export type CodingProblem = z.infer<typeof CodingSchema>;
export type InterviewQuestion = z.infer<typeof InterviewSchema>;
export type Brief = z.infer<typeof BriefSchema>;

let parsed: { [K in keyof typeof staticSchemas]: z.infer<(typeof staticSchemas)[K]> } | undefined;

/** Parsed static data (throws on schema errors). */
export function getStaticData() {
  parsed ??= {
    skills: staticSchemas.skills.parse(rawStaticData.skills),
    roles: staticSchemas.roles.parse(rawStaticData.roles),
    resources: staticSchemas.resources.parse(rawStaticData.resources),
    aptitude: staticSchemas.aptitude.parse(rawStaticData.aptitude),
    coding: staticSchemas.coding.parse(rawStaticData.coding),
    interview: staticSchemas.interview.parse(rawStaticData.interview),
    briefs: staticSchemas.briefs.parse(rawStaticData.briefs),
    prereqs: staticSchemas.prereqs.parse(rawStaticData.prereqs),
  };
  return parsed;
}
