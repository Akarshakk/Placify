// Skill-name normalization against data/skills.json (names + aliases) and fuzzy person-name matching.
// Pure: no LLM, no I/O.
import { getStaticData } from "@/lib/static-data";

/** Lowercase, '+' and '#' kept (C++, C#), '.', '-', '_' and whitespace collapsed away. */
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#]+/g, "");

let index: Map<string, string> | undefined;

function getIndex() {
  if (index) return index;
  index = new Map();
  for (const s of getStaticData().skills) {
    for (const name of [s.slug, s.name, ...s.aliases]) {
      const k = key(name);
      if (k && !index.has(k)) index.set(k, s.slug);
    }
  }
  // Common spellings the aliases don't carry (suffix forms are handled below).
  const extra: Record<string, string> = { postgres: "postgresql", k8s: "kubernetes", golang: "go", "c#": "csharp", sklearn: "scikit-learn",
    springboot: "spring-boot", tf: "tensorflow", dsa: "data-structures", ml: "machine-learning", dl: "deep-learning" };
  for (const [k, v] of Object.entries(extra)) if (!index.has(key(k))) index.set(key(k), v);
  return index;
}

// Tokens dropped when an exact lookup fails: versions ("3.11", "v18", "2.0", "5.x", "17+") and qualifiers.
const VERSION = /^v?\d+(\.\d+)*(\.?x|\+)?$/;
const QUALIFIERS = new Set(["basic", "basics", "fundamentals", "beginner", "intermediate", "advanced", "expert", "programming", "language",
  "framework", "library", "flash", "pro", "lite", "turbo", "mini", "latest", "lts", "stable"]);

/** "React.js" → "react", "Next.js 16" → "nextjs", "Python 3.11" → "python", "Gemini 2.0 Flash" → "llm-apis"; unknown → null. */
export function normalizeSkill(text: string): string | null {
  const idx = getIndex();
  const lookup = (k: string) => (k ? idx.get(k) ?? idx.get(k.replace(/(js|lang)$/, "")) ?? null : null);
  const exact = lookup(key(text));
  if (exact) return exact;
  const tokens = text.toLowerCase().replace(/\(.*?\)/g, " ").split(/[^a-z0-9+#.]+/).filter((t) => t && !VERSION.test(t) && !QUALIFIERS.has(t))
    .map((t) => (/[a-z]/.test(t.replace(/\d+(\.\d+)*$/, "")) ? t.replace(/(?<=[a-z])v?\d+(\.\d+)*$/, "") : t)); // "python3.11" → "python"
  return lookup(key(tokens.join(" ")));
}

/** Distinct known skill slugs in a list of free-text names; unknown names are returned separately. */
export function normalizeSkills(texts: string[]) {
  const slugs = new Set<string>();
  const unknown: string[] = [];
  for (const t of texts) {
    const s = normalizeSkill(t);
    if (s) slugs.add(s);
    else if (t.trim()) unknown.push(t.trim());
  }
  return { slugs: [...slugs], unknown };
}

/** Slugs whose name or alias appears as a whole phrase inside free text (badge/cert titles). */
export function skillsInText(text: string): string[] {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9+#]+/g, " ")} `;
  const found = new Set<string>();
  for (const s of getStaticData().skills) {
    for (const name of [s.name, ...s.aliases]) {
      const n = name.toLowerCase().replace(/[^a-z0-9+#]+/g, " ").trim();
      if (n.length >= 2 && t.includes(` ${n} `)) found.add(s.slug);
    }
  }
  return [...found];
}

function levenshtein(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

const ratio = (a: string, b: string) => (a.length + b.length === 0 ? 1 : (a.length + b.length - levenshtein(a, b)) / (a.length + b.length));

/** fuzzywuzzy-style token_set_ratio in 0..1 ("Rahul Sharma" vs "SHARMA, Rahul K." ≈ 1). */
export function nameMatch(a: string, b: string): number {
  const tokens = (s: string) => new Set(s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean));
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return 0;
  const inter = [...ta].filter((t) => tb.has(t)).sort().join(" ");
  const restA = [...ta].filter((t) => !tb.has(t)).sort().join(" ");
  const restB = [...tb].filter((t) => !ta.has(t)).sort().join(" ");
  const s1 = `${inter} ${restA}`.trim();
  const s2 = `${inter} ${restB}`.trim();
  return Math.round(Math.max(inter ? ratio(inter, s1) : 0, inter ? ratio(inter, s2) : 0, ratio(s1, s2)) * 100) / 100;
}

/**
 * Does a repo path match a skills.json `detect.files` pattern?
 * "k8s/" or ".github/workflows" → directory anywhere; ".tf" → extension; "Dockerfile" → basename.
 */
export function fileMatches(filePath: string, pattern: string): boolean {
  const segments = filePath.split("/");
  const base = segments[segments.length - 1];
  const p = pattern.replace(/\/$/, "");
  if (p.includes("/")) return filePath.startsWith(p + "/") || filePath.includes("/" + p + "/") || filePath === p;
  if (base === p || segments.slice(0, -1).includes(p)) return true;
  return p.startsWith(".") && base.endsWith(p);
}
