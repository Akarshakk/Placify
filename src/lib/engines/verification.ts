// Verification engine (plan §6.1): evidence → per-skill Claimed / Verified / Expired with readable reasons.
// Pure: evidence + existing rows + taxonomy + now in, computed rows out. No AI-code detection, ever:
// thin commit history is flagged for a walkthrough instead. Resume/LinkedIn/self claims never verify.
import type { Skill } from "@/lib/static-data";
import { fileMatches, normalizeSkill, skillsInText } from "./taxonomy";

export type SkillState = "claimed" | "verified" | "expired";
export type EvidenceInput = {
  id: string; type: string; title: string | null; url: string | null; observed_at: string | null; created_at: string;
  status?: string | null; meta: Record<string, unknown> | null;
};
export type ExistingSkill = { slug: string; state: SkillState; confidence: number | null; evidence_ids: string[]; origin: string | null; verified_at: string | null };
export type EvidenceRef = { id: string; type: string; title: string | null; url: string | null; observed_at: string; contribution: string };
export type Explanation = {
  state: SkillState; confidence: number; summary: string; reasons: string[]; evidence: EvidenceRef[];
  verified_at: string | null; expires_at: string | null; integrityNotes: string[];
};
export type ComputedSkill = {
  slug: string; state: SkillState; confidence: number; evidence_ids: string[]; origin: string; verified_at: string | null;
  expires_at: string | null; expiring_soon: boolean; explanation: Explanation;
};

type Signal = {
  ev: EvidenceInput; observedAt: string; conf: number; qualifying: boolean; kind: string;
  contribution: string; integrity?: string;
};

const DAY = 86_400_000;
const VALIDITY_MS = 365 * DAY; // 12 months
const UMBRELLA = new Set(["data-structures", "algorithms"]);
const round2 = (n: number) => Math.round(n * 100) / 100;
const SOURCE_LABEL: Record<string, string> = { repo: "GitHub", leetcode: "LeetCode", codeforces: "Codeforces", badge: "Credly badge", cert: "certificate",
  mentor: "mentor attestation", mock: "mock drive", quiz: "quiz" };
const ORIGIN: Record<string, string> = { repo: "github", leetcode: "leetcode", codeforces: "codeforces", badge: "credly", cert: "coursera",
  mentor: "mentor", mock: "mock", quiz: "quiz" };

// Codeforces tag names → LeetCode-style tag slugs used in skills.json detect.leetcodeTags.
const CF_TAGS: Record<string, string[]> = {
  dp: ["dynamic-programming"], greedy: ["greedy"], math: ["math"], "number theory": ["number-theory"], strings: ["string"], sortings: ["sorting"],
  "binary search": ["binary-search"], "two pointers": ["two-pointers"], bitmasks: ["bit-manipulation"], graphs: ["graph"], trees: ["tree"],
  "dfs and similar": ["depth-first-search"], "shortest paths": ["shortest-path"], dsu: ["union-find"], hashing: ["hash-function"],
  combinatorics: ["combinatorics"], "data structures": [], implementation: [], "constructive algorithms": [], "brute force": [],
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const rec = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });

/** Tag counts relevant to a skill: its detect.leetcodeTags (plus its own slug). */
function tagCount(skill: Skill, byTag: Record<string, number>) {
  const tags = new Set([...(skill.detect.leetcodeTags ?? []), skill.slug]);
  return Object.entries(byTag).reduce((sum, [t, n]) => sum + (tags.has(t) ? n : 0), 0);
}

/** Does one repo show this skill? Returns why, or null. */
function repoDetects(skill: Skill, meta: Record<string, unknown>): string | null {
  const langs = rec(meta.languages) as Record<string, number>;
  const total = Object.values(langs).reduce((a, b) => a + num(b), 0);
  for (const l of skill.detect.languages ?? []) {
    const bytes = num(langs[l]);
    if (bytes && (bytes >= 3072 || (total && bytes / total >= 0.05))) return `${l} code (${Math.round(bytes / 1024)} KB)`;
  }
  const deps = new Set(arr(meta.deps).map((d) => d.toLowerCase()));
  const pkg = (skill.detect.packages ?? []).find((p) => deps.has(p.toLowerCase()));
  if (pkg) return `depends on ${pkg}`;
  const files = arr(meta.files);
  for (const pattern of skill.detect.files ?? []) {
    const f = files.find((x) => fileMatches(x, pattern));
    if (f) return `contains ${f}`;
  }
  return null;
}

/** All signals one evidence row gives each skill. */
function signalsFor(ev: EvidenceInput, skills: Skill[], now: number): Map<string, Signal> {
  const out = new Map<string, Signal>();
  const meta = rec(ev.meta);
  const observedAt = new Date(ev.observed_at ?? ev.created_at).toISOString(); // one format whatever the DB returns
  const add = (slug: string, s: Omit<Signal, "ev" | "observedAt" | "kind">) => {
    const prev = out.get(slug);
    if (!prev || s.conf > prev.conf || (s.qualifying && !prev.qualifying)) out.set(slug, { ...s, ev, observedAt, kind: ev.type });
  };
  if (ev.status && ev.status !== "accepted") return out;
  const ownerVerified = meta.owner_verified === true;

  switch (ev.type) {
    case "repo": {
      const c = rec(meta.coherence);
      const commits = num(c.commitCount);
      const days = num(c.distinctDays);
      const coherent = commits >= 3 && days >= 2;
      for (const skill of skills) {
        const why = repoDetects(skill, meta);
        if (!why) continue;
        const name = ev.title ?? "repo";
        if (!ownerVerified) {
          add(skill.slug, { conf: 0.2, qualifying: false, contribution: `${name}: ${why}, but GitHub ownership isn't verified yet (link your GitHub account)` });
        } else if (coherent) {
          add(skill.slug, { conf: 0.6 + (num(c.coherenceScore) > 0.7 ? 0.1 : 0), qualifying: true,
            contribution: `${name}: ${why}; ${commits} of your commits over ${days} days` });
        } else if (c.singleDumpRisk === true) {
          add(skill.slug, { conf: 0.4, qualifying: false, contribution: `${name}: ${why}, but only ${commits} commit(s)`,
            integrity: `${name}: repo has too little commit history — needs a walkthrough or live modification task` });
        } else {
          add(skill.slug, { conf: 0.4, qualifying: false,
            contribution: `${name}: ${why}, but only ${commits} commit(s) by you over ${days} day(s) (needs ≥ 3 commits on ≥ 2 days)` });
        }
      }
      break;
    }
    case "leetcode": {
      if (!ownerVerified) break;
      const byTag = rec(meta.byTag) as Record<string, number>;
      const total = num(meta.totalSolved);
      for (const skill of skills) {
        if (UMBRELLA.has(skill.slug)) {
          if (total >= 100) add(skill.slug, { conf: 0.8, qualifying: true, contribution: `LeetCode: ${total} problems solved` });
          continue;
        }
        const n = tagCount(skill, byTag);
        if (n >= 15) add(skill.slug, { conf: n >= 40 ? 0.85 : 0.7, qualifying: true, contribution: `LeetCode: ${n} ${skill.name} problems solved` });
      }
      break;
    }
    case "codeforces": {
      if (!ownerVerified) break;
      const rating = Math.max(num(meta.rating), num(meta.maxRating));
      const byTag: Record<string, number> = {};
      for (const [tag, n] of Object.entries(rec(meta.acceptedByTag))) {
        for (const t of CF_TAGS[tag] ?? [tag]) byTag[t] = (byTag[t] ?? 0) + num(n);
      }
      for (const skill of skills) {
        if (UMBRELLA.has(skill.slug)) {
          if (rating >= 1200) add(skill.slug, { conf: 0.8, qualifying: true, contribution: `Codeforces rating ${rating}` });
          continue;
        }
        const n = tagCount(skill, byTag);
        if (n >= 10) add(skill.slug, { conf: 0.7, qualifying: true, contribution: `Codeforces: ${n} accepted ${skill.name} problems` });
      }
      break;
    }
    case "badge":
    case "cert": {
      const match = num(meta.name_match);
      const expiresAt = typeof meta.expiresAt === "string" ? Date.parse(meta.expiresAt) : NaN;
      const slugs = new Set([...skillsInText(`${ev.title ?? ""} ${typeof meta.issuer === "string" ? meta.issuer : ""}`),
        ...(typeof meta.skill === "string" ? [meta.skill] : [])]);
      for (const slug of slugs) {
        const label = `${SOURCE_LABEL[ev.type]} "${ev.title}"`;
        if (match < 0.8) add(slug, { conf: 0.2, qualifying: false, contribution: `${label}: recipient name doesn't match yours (${match})` });
        else if (meta.valid === false) add(slug, { conf: 0.2, qualifying: false, contribution: `${label}: certificate page could not be verified` });
        else if (expiresAt < now) add(slug, { conf: 0.2, qualifying: false, contribution: `${label}: expired on ${fmtDate(meta.expiresAt as string)}` });
        else add(slug, { conf: 0.7, qualifying: true, contribution: `${label}, name match ${match}` });
      }
      break;
    }
    case "mentor": {
      for (const raw of arr(meta.skills)) {
        const slug = normalizeSkill(raw) ?? raw;
        add(slug, { conf: 0.7, qualifying: true, contribution: `Attested by ${typeof meta.mentor === "string" ? meta.mentor : "a mentor"}${meta.note ? `: ${meta.note}` : ""}` });
      }
      break;
    }
    case "mock":
    case "quiz": {
      const scores = { ...(typeof meta.skill === "string" ? { [meta.skill]: num(meta.score) } : {}), ...(rec(meta.scores) as Record<string, number>), ...(rec(meta.skillScores) as Record<string, number>) };
      for (const [slug, pct] of Object.entries(scores)) {
        const label = ev.type === "mock" ? "Mock drive" : "Quiz";
        if (pct >= 70) add(slug, { conf: ev.type === "mock" ? 0.8 : 0.6, qualifying: true, contribution: `${label} score ${pct}%` });
        else add(slug, { conf: 0.2, qualifying: false, contribution: `${label} score ${pct}% (needs ≥ 70%)` });
      }
      break;
    }
    // resume, linkedin, upload (until attested), commit: never verify.
  }
  return out;
}

/**
 * Recompute every skill for one student. Rows are produced for skills with any signal or an existing row;
 * skills with neither are skipped.
 */
export function computeSkills(input: { evidence: EvidenceInput[]; existing: ExistingSkill[]; skills: Skill[]; now?: Date }): ComputedSkill[] {
  const now = (input.now ?? new Date()).getTime();
  const known = new Set(input.skills.map((s) => s.slug));
  const bySkill = new Map<string, Signal[]>();
  for (const ev of input.evidence) {
    for (const [slug, sig] of signalsFor(ev, input.skills, now)) {
      if (!known.has(slug)) continue;
      bySkill.set(slug, [...(bySkill.get(slug) ?? []), sig]);
    }
  }
  const existing = new Map(input.existing.map((e) => [e.slug, e]));
  const name = new Map(input.skills.map((s) => [s.slug, s.name]));
  const out: ComputedSkill[] = [];

  for (const slug of new Set([...bySkill.keys(), ...existing.keys()])) {
    const signals = (bySkill.get(slug) ?? []).sort((a, b) => b.conf - a.conf || b.observedAt.localeCompare(a.observedAt));
    const prev = existing.get(slug);
    const qualifying = signals.filter((s) => s.qualifying);
    const fresh = qualifying.filter((s) => Date.parse(s.observedAt) + VALIDITY_MS > now);
    const integrityNotes = signals.flatMap((s) => (s.integrity ? [s.integrity] : []));
    const skillName = name.get(slug) ?? slug;

    let state: SkillState;
    let confidence: number;
    let used: Signal[];
    let expiresAt: string | null = null;
    if (qualifying.length) {
      used = fresh.length ? fresh : qualifying;
      const newest = Math.max(...qualifying.map((s) => Date.parse(s.observedAt)));
      expiresAt = new Date(newest + VALIDITY_MS).toISOString();
      state = fresh.length ? "verified" : "expired";
      // max of the signals + 0.1 per extra qualifying repo (cap 0.9) + 0.05 per extra independent source type (cap 0.98)
      const repos = used.filter((s) => s.kind === "repo");
      const repoConf = repos.length ? Math.min(0.9, Math.max(...repos.map((s) => s.conf)) + 0.1 * (repos.length - 1)) : 0;
      const kinds = new Set(used.map((s) => s.kind));
      confidence = Math.min(0.98, Math.max(repoConf, ...used.map((s) => s.conf)) + 0.05 * (kinds.size - 1));
    } else {
      used = signals.slice(0, 3);
      state = "claimed";
      confidence = signals.length ? Math.max(0.2, ...signals.map((s) => s.conf)) : 0.2;
    }
    confidence = round2(confidence);

    const sources = [...new Set(used.filter((s) => s.qualifying).map((s) => SOURCE_LABEL[s.kind] ?? s.kind))];
    let summary: string;
    if (state === "verified") summary = `${skillName} is verified by ${sources.join(" and ")} evidence, valid until ${fmtDate(expiresAt!)}.`;
    else if (state === "expired") summary = `${skillName} proof is older than 12 months (it expired ${fmtDate(expiresAt!)}); add fresh evidence to re-verify.`;
    else if (integrityNotes.length) summary = `${skillName} is claimed: the repo evidence needs a walkthrough or live modification task before it can count.`;
    else if (signals.length) summary = `${skillName} is claimed: there is related evidence, but it doesn't meet the bar for proof yet.`;
    else summary = `${skillName} is self-reported (${prev?.origin ?? "claimed"}) and not verified; add proof such as a repo, a coding profile, a quiz or a mentor sign-off.`;

    const verifiedAt = state === "verified" ? new Date(prev?.state === "verified" && prev.verified_at ? prev.verified_at : now).toISOString() : null;
    const reasons = (state === "claimed" ? signals : used).map((s) => s.contribution);
    if (state === "claimed" && !signals.length) reasons.push("Resume, LinkedIn and self-claims never verify a skill on their own.");
    out.push({
      slug, state, confidence,
      evidence_ids: [...new Set(used.map((s) => s.ev.id))],
      origin: prev?.origin ?? ORIGIN[used[0]?.kind ?? ""] ?? "evidence",
      verified_at: verifiedAt,
      expires_at: expiresAt,
      expiring_soon: state === "verified" && Date.parse(expiresAt!) < now + 30 * DAY,
      explanation: {
        state, confidence, summary, reasons, integrityNotes, verified_at: verifiedAt, expires_at: expiresAt,
        evidence: used.map((s) => ({ id: s.ev.id, type: s.ev.type, title: s.ev.title, url: s.ev.url, observed_at: s.observedAt, contribution: s.contribution })),
      },
    });
  }
  return out;
}
