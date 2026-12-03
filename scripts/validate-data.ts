// Cross-file integrity checks for /data. Run: npm run validate:data (exit 1 on any error).
import { z } from "zod";
import { rawStaticData, staticSchemas } from "@/lib/static-data";

// Resources may only point at these curated sites (no LLM-invented domains).
const ALLOWED_PREFIXES = [
  "https://roadmap.sh/", "https://developer.mozilla.org/", "https://docs.python.org/", "https://react.dev/",
  "https://nextjs.org/docs", "https://nodejs.org/en/learn", "https://expressjs.com/", "https://fastapi.tiangolo.com/",
  "https://docs.djangoproject.com/", "https://spring.io/guides", "https://www.postgresql.org/docs", "https://dev.mysql.com/doc",
  "https://www.mongodb.com/docs", "https://docs.docker.com/", "https://kubernetes.io/docs", "https://aws.amazon.com/getting-started",
  "https://learn.microsoft.com/", "https://cloud.google.com/docs", "https://scikit-learn.org/", "https://pandas.pydata.org/docs",
  "https://pytorch.org/tutorials", "https://www.tensorflow.org/tutorials", "https://leetcode.com/explore", "https://www.geeksforgeeks.org/",
  "https://www.freecodecamp.org/learn", "https://www.kaggle.com/learn", "https://sqlbolt.com/", "https://www.hackerrank.com/domains",
  "https://git-scm.com/", "https://cp-algorithms.com/", "https://www.indiabix.com/",
];
const ROLES = ["sde", "backend", "frontend", "fullstack", "data-analyst", "data-scientist-ml", "devops-cloud", "qa-automation"];

const errors: string[] = [];
const err = (msg: string) => errors.push(msg);

function dupes(values: string[]) {
  const seen = new Set<string>();
  return [...new Set(values.filter((v) => seen.has(v) || !seen.add(v)))];
}

// 1. Shapes.
const data = {} as { [K in keyof typeof staticSchemas]: z.infer<(typeof staticSchemas)[K]> };
for (const key of Object.keys(staticSchemas) as (keyof typeof staticSchemas)[]) {
  const res = staticSchemas[key].safeParse(rawStaticData[key]);
  if (res.success) (data as Record<string, unknown>)[key] = res.data;
  else err(`${key}: schema errors\n${z.prettifyError(res.error)}`);
}

if (errors.length === 0) {
  const { skills, roles, resources, aptitude, coding, interview } = data;
  const slugs = new Set(skills.map((s) => s.slug));
  const missing = (where: string, s: string) => !slugs.has(s) && err(`${where}: unknown skill slug "${s}"`);

  // 2. Skills: unique slugs, aliases unique across the file and never another skill's slug.
  dupes(skills.map((s) => s.slug)).forEach((s) => err(`skills: duplicate slug "${s}"`));
  dupes(skills.flatMap((s) => s.aliases)).forEach((a) => err(`skills: alias "${a}" used more than once`));
  skills.forEach((s) => s.aliases.filter((a) => slugs.has(a)).forEach((a) => err(`skills: alias "${a}" on ${s.slug} collides with a slug`)));

  // 3. Roles.
  dupes(roles.map((r) => r.slug)).forEach((s) => err(`roles: duplicate slug "${s}"`));
  ROLES.filter((r) => !roles.some((x) => x.slug === r)).forEach((r) => err(`roles: missing role "${r}"`));
  for (const r of roles) {
    r.skills.forEach((s) => missing(`roles.${r.slug}.skills`, s.slug));
    r.codingProblemTags.forEach((s) => missing(`roles.${r.slug}.codingProblemTags`, s));
    r.interviewTopics.forEach((s) => missing(`roles.${r.slug}.interviewTopics`, s));
  }

  // 4. Resources: known skill, allowed domain, 1–3 per skill.
  for (const r of resources) {
    missing(`resources "${r.title}"`, r.skillSlug);
    if (!ALLOWED_PREFIXES.some((p) => r.url.startsWith(p))) err(`resources: ${r.url} is not on an allowed domain`);
  }
  for (const s of skills) {
    const n = resources.filter((r) => r.skillSlug === s.slug).length;
    if (n < 1 || n > 3) err(`resources: skill "${s.slug}" has ${n} resources (need 1–3)`);
  }

  // 5. Aptitude: 50/50/50, unique ids and options.
  dupes(aptitude.map((q) => q.id)).forEach((id) => err(`aptitude: duplicate id ${id}`));
  for (const t of ["quant", "logical", "verbal"] as const) {
    const n = aptitude.filter((q) => q.topic === t).length;
    if (n !== 50) err(`aptitude: ${t} has ${n} questions (need 50)`);
  }
  aptitude.filter((q) => new Set(q.options).size !== 4).forEach((q) => err(`aptitude ${q.id}: duplicate options`));

  // 6. Coding: known tags/roles, ≥2 problems per role.
  dupes(coding.map((p) => p.id)).forEach((id) => err(`coding: duplicate id ${id}`));
  for (const p of coding) {
    p.tags.forEach((t) => missing(`coding ${p.id}.tags`, t));
    p.roles.filter((r) => !ROLES.includes(r)).forEach((r) => err(`coding ${p.id}: unknown role "${r}"`));
  }
  for (const r of ROLES) {
    const n = coding.filter((p) => p.roles.includes(r)).length;
    if (n < 2) err(`coding: role "${r}" has ${n} problems (need ≥2)`);
  }

  // 7. Interview: known topics/roles, 15 per role.
  dupes(interview.map((q) => q.id)).forEach((id) => err(`interview: duplicate id ${id}`));
  for (const q of interview) {
    missing(`interview ${q.id}.topic`, q.topic);
    if (!ROLES.includes(q.role)) err(`interview ${q.id}: unknown role "${q.role}"`);
  }
  for (const r of ROLES) {
    const n = interview.filter((q) => q.role === r).length;
    if (n !== 15) err(`interview: role "${r}" has ${n} questions (need 15)`);
  }

  console.log(
    `skills=${skills.length} roles=${roles.length} resources=${resources.length} ` +
      `aptitude=${aptitude.length} coding=${coding.length} interview=${interview.length}`,
  );
}

if (errors.length) {
  console.error(`\n✗ ${errors.length} error(s):\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("✓ data valid");
