// Placement risk model (plan §6, Phase 12): standardized L2 logistic regression trained by batch gradient
// descent, plus plain-language reasons from per-feature contributions. Pure and deterministic.

export const FEATURES = ["cgpa", "active_backlogs", "verified_coverage", "mock_avg", "mock_trend", "path_completion", "days_since_evidence", "shortlist_rate"] as const;
export type Feature = (typeof FEATURES)[number];
export type Features = Record<Feature, number | null>;
export type RiskModel = {
  version: string; trainedAt: string; features: Feature[]; means: number[]; stds: number[]; coef: number[]; intercept: number;
  metrics: { accuracy: number; auc: number; brier: number; calibration: { bin: string; n: number; predicted: number; observed: number }[]; trainRows: number; testRows: number };
  note: string;
};
export type Band = "High" | "Medium" | "Low";

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export function standardize(X: number[][]) {
  const k = X[0].length;
  const means = Array.from({ length: k }, (_, j) => X.reduce((a, r) => a + r[j], 0) / X.length);
  const stds = Array.from({ length: k }, (_, j) => Math.sqrt(X.reduce((a, r) => a + (r[j] - means[j]) ** 2, 0) / X.length) || 1);
  return { means, stds };
}

/** L2-regularised logistic regression on standardized X (batch gradient descent, zero init → deterministic). */
export function trainLogistic(Z: number[][], y: number[], opts = { lr: 0.3, iters: 3000, lambda: 0.01 }) {
  const k = Z[0].length;
  const w = new Array(k).fill(0);
  let b = 0;
  for (let it = 0; it < opts.iters; it++) {
    const gw = new Array(k).fill(0);
    let gb = 0;
    for (let i = 0; i < Z.length; i++) {
      const err = sigmoid(b + Z[i].reduce((a, z, j) => a + z * w[j], 0)) - y[i];
      for (let j = 0; j < k; j++) gw[j] += err * Z[i][j];
      gb += err;
    }
    for (let j = 0; j < k; j++) w[j] -= opts.lr * (gw[j] / Z.length + opts.lambda * w[j]);
    b -= opts.lr * (gb / Z.length);
  }
  return { coef: w, intercept: b };
}

/** AUC by the rank-sum (Mann–Whitney) formula, ties averaged. */
export function auc(p: number[], y: number[]): number {
  const idx = p.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const rank = new Array(p.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let t = i; t <= j; t++) rank[idx[t][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  const pos = y.filter((v) => v === 1).length;
  const neg = y.length - pos;
  if (!pos || !neg) return 0.5;
  const sum = y.reduce((a, v, i) => a + (v === 1 ? rank[i] : 0), 0);
  return (sum - (pos * (pos + 1)) / 2) / (pos * neg);
}

export function evaluateModel(p: number[], y: number[]) {
  const accuracy = p.filter((v, i) => (v >= 0.5 ? 1 : 0) === y[i]).length / p.length;
  const brier = p.reduce((a, v, i) => a + (v - y[i]) ** 2, 0) / p.length;
  const calibration = [0, 1, 2, 3, 4].map((b) => {
    const lo = b / 5, hi = (b + 1) / 5;
    const ix = p.map((v, i) => i).filter((i) => p[i] >= lo && (b === 4 ? p[i] <= hi : p[i] < hi));
    const r3 = (x: number) => Math.round(x * 1000) / 1000;
    return { bin: `${lo.toFixed(1)}-${hi.toFixed(1)}`, n: ix.length, predicted: ix.length ? r3(ix.reduce((a, i) => a + p[i], 0) / ix.length) : 0,
      observed: ix.length ? r3(ix.reduce((a, i) => a + y[i], 0) / ix.length) : 0 };
  });
  const r4 = (x: number) => Math.round(x * 10000) / 10000;
  return { accuracy: r4(accuracy), auc: r4(auc(p, y)), brier: r4(brier), calibration };
}

/** Stratified 80/20 split, deterministic. */
export function stratifiedSplit(y: number[], seed = 42, testShare = 0.2) {
  const r = rng(seed);
  const train: number[] = [];
  const test: number[] = [];
  for (const cls of [0, 1]) {
    const ix = y.map((v, i) => (v === cls ? i : -1)).filter((i) => i >= 0);
    for (let i = ix.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ix[i], ix[j]] = [ix[j], ix[i]]; }
    const nTest = Math.round(ix.length * testShare);
    test.push(...ix.slice(0, nTest));
    train.push(...ix.slice(nTest));
  }
  return { train: train.sort((a, b) => a - b), test: test.sort((a, b) => a - b) };
}

/** Missing features are imputed with the training mean (z = 0 → no contribution, never a reason). */
export function zScores(model: RiskModel, f: Features): number[] {
  return model.features.map((name, j) => (f[name] === null || f[name] === undefined ? 0 : ((f[name] as number) - model.means[j]) / model.stds[j]));
}

export function predict(model: RiskModel, f: Features) {
  const z = zScores(model, f);
  const contributions = model.features.map((name, j) => ({ feature: name, value: f[name], contribution: Math.round(model.coef[j] * z[j] * 1000) / 1000 }));
  const prob = sigmoid(model.intercept + contributions.reduce((a, c) => a + model.coef[model.features.indexOf(c.feature)] * z[model.features.indexOf(c.feature)], 0));
  return { prob: Math.round(prob * 1000) / 1000, band: band(prob), contributions };
}

export const band = (p: number): Band => (p < 0.4 ? "High" : p <= 0.65 ? "Medium" : "Low");

const pct = (x: number) => `${Math.round(x * 100)}%`;
/** Plain words for a feature that pulls the prediction down. Never "failing". */
export function reasonText(feature: Feature, value: number | null, ctx: { roleLabel?: string } = {}): string {
  const v = value ?? 0;
  switch (feature) {
    case "cgpa": return `CGPA ${v.toFixed(2)} is below what past placed students typically had`;
    case "active_backlogs": return `${v} active backlog${v === 1 ? "" : "s"} to clear`;
    case "verified_coverage": return `Few verified ${ctx.roleLabel ?? "role"} skills (coverage ${pct(v)})`;
    case "mock_avg": return `Mock Drive scores average ${Math.round(v)}%`;
    case "mock_trend": return v < 0 ? "Mock scores falling over the last 2 attempts" : "Mock scores not improving between attempts";
    case "path_completion": return `Learning path only ${pct(v)} complete`;
    case "days_since_evidence": return `No new proof of skills added in ${Math.round(v)} days`;
    case "shortlist_rate": return `Shortlisted in ${pct(v)} of applications so far`;
  }
}

/** Top 3 most negative contributions as plain-language reasons. */
export function reasons(model: RiskModel, f: Features, ctx: { roleLabel?: string } = {}): string[] {
  return predict(model, f).contributions.filter((c) => c.contribution < 0 && c.value !== null).sort((a, b) => a.contribution - b.contribution)
    .slice(0, 3).map((c) => reasonText(c.feature, c.value, ctx));
}

/** Batch placement forecast = mean probability, with a deterministic bootstrap 90% interval. */
export function forecast(probs: number[], samples = 1000, seed = 7) {
  if (!probs.length) return { mean: 0, interval: [0, 0] as [number, number] };
  const r = rng(seed);
  const mean = probs.reduce((a, b) => a + b, 0) / probs.length;
  const means = Array.from({ length: samples }, () => {
    let s = 0;
    for (let i = 0; i < probs.length; i++) s += probs[Math.floor(r() * probs.length)];
    return s / probs.length;
  }).sort((a, b) => a - b);
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  return { mean: r3(mean), interval: [r3(means[Math.floor(0.05 * samples)]), r3(means[Math.floor(0.95 * samples) - 1])] as [number, number] };
}
