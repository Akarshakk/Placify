import { describe, expect, it } from "vitest";
import { auc, band, type Features, evaluateModel, forecast, predict, reasons, standardize, stratifiedSplit, trainLogistic, type RiskModel } from "@/lib/engines/risk";
import model from "../../ml/risk_model.json";

const m = model as RiskModel;
const avg = Object.fromEntries(m.features.map((f, j) => [f, m.means[j]])) as Features;

describe("risk model", () => {
  it("AUC: perfect, inverted, random ties", () => {
    expect(auc([0.1, 0.2, 0.8, 0.9], [0, 0, 1, 1])).toBe(1);
    expect(auc([0.9, 0.8, 0.2, 0.1], [0, 0, 1, 1])).toBe(0);
    expect(auc([0.5, 0.5, 0.5, 0.5], [0, 1, 0, 1])).toBe(0.5);
  });

  it("training recovers the sign of a separable signal", () => {
    const X = Array.from({ length: 200 }, (_, i) => [i % 2 ? 1 + (i % 7) / 10 : -1 - (i % 5) / 10, (i % 3) - 1]);
    const y = X.map((r) => (r[0] > 0 ? 1 : 0));
    const { means, stds } = standardize(X);
    const w = trainLogistic(X.map((r) => r.map((v, j) => (v - means[j]) / stds[j])), y);
    expect(w.coef[0]).toBeGreaterThan(1);
    expect(Math.abs(w.coef[1])).toBeLessThan(0.2);
  });

  it("stratified split keeps class shares and is deterministic", () => {
    const y = Array.from({ length: 100 }, (_, i) => (i < 30 ? 1 : 0));
    const a = stratifiedSplit(y, 1);
    expect(a.test.length).toBe(20);
    expect(a.test.filter((i) => y[i] === 1).length).toBe(6);
    expect(stratifiedSplit(y, 1)).toEqual(a);
  });

  it("an average student predicts sigmoid(intercept) with zero contributions; missing features are imputed", () => {
    const p = predict(m, avg);
    expect(p.prob).toBeCloseTo(1 / (1 + Math.exp(-m.intercept)), 3);
    expect(p.contributions.every((c) => c.contribution === 0)).toBe(true);
    expect(predict(m, { ...avg, mock_avg: null }).prob).toBe(p.prob);
  });

  it("reasons are the top 3 negative contributions in plain words, never 'failing'", () => {
    const weak = { ...avg, cgpa: 5.8, active_backlogs: 3, verified_coverage: 0.2, path_completion: 0.1, mock_trend: -8 };
    const r = reasons(m, weak, { roleLabel: "Backend Developer" });
    expect(r).toHaveLength(3);
    expect(r).toContain("3 active backlogs to clear");
    expect(r.some((x) => x.startsWith("CGPA 5.80"))).toBe(true);
    expect(reasons(m, { ...avg, verified_coverage: 0.2 }, { roleLabel: "Backend Developer" })).toEqual(["Few verified Backend Developer skills (coverage 20%)"]);
    expect(r.join(" ")).not.toMatch(/fail/i);
    expect(predict(m, weak).band).toBe("High");
  });

  it("bands and forecast interval", () => {
    expect([band(0.39), band(0.4), band(0.65), band(0.66)]).toEqual(["High", "Medium", "Medium", "Low"]);
    const f = forecast([0.2, 0.5, 0.8, 0.9]);
    expect(f.mean).toBe(0.6);
    expect(f.interval[0]).toBeLessThanOrEqual(f.mean);
    expect(f.interval[1]).toBeGreaterThanOrEqual(f.mean);
    expect(evaluateModel([0.9, 0.1], [1, 0]).accuracy).toBe(1);
  });
});
