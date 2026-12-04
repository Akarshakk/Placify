// Train the placement risk model on ml/training_data.csv (synthetic seed history) → ml/risk_model.json.
//   npm run train:risk
import { readFileSync, writeFileSync } from "node:fs";
import Papa from "papaparse";
import { evaluateModel, FEATURES, standardize, stratifiedSplit, trainLogistic, type RiskModel } from "@/lib/engines/risk";

const rows = Papa.parse<Record<string, string>>(readFileSync("ml/training_data.csv", "utf8"), { header: true, skipEmptyLines: true }).data;
const X = rows.map((r) => FEATURES.map((f) => Number(r[f])));
const y = rows.map((r) => Number(r.placed));
const { train, test } = stratifiedSplit(y, 42);
const { means, stds } = standardize(train.map((i) => X[i]));
const z = (row: number[]) => row.map((v, j) => (v - means[j]) / stds[j]);
const { coef, intercept } = trainLogistic(train.map((i) => z(X[i])), train.map((i) => y[i]));
const prob = (row: number[]) => 1 / (1 + Math.exp(-(intercept + z(row).reduce((a, v, j) => a + v * coef[j], 0))));
const metrics = { ...evaluateModel(test.map((i) => prob(X[i])), test.map((i) => y[i])), trainRows: train.length, testRows: test.length };
const r4 = (x: number) => Math.round(x * 10000) / 10000;
const model: RiskModel = {
  version: `lr-${new Date().toISOString().slice(0, 10)}`, trainedAt: new Date().toISOString(), features: [...FEATURES],
  means: means.map(r4), stds: stds.map(r4), coef: coef.map(r4), intercept: r4(intercept), metrics,
  note: "Trained on synthetic demo data; retrain on the college's real history at pilot",
};
writeFileSync("ml/risk_model.json", JSON.stringify(model, null, 2) + "\n");
console.log(`rows ${rows.length} (train ${train.length} / test ${test.length})`);
console.log(`accuracy ${metrics.accuracy}  AUC ${metrics.auc}  Brier ${metrics.brier}`);
console.table(metrics.calibration);
console.table(Object.fromEntries(FEATURES.map((f, j) => [f, { coef: model.coef[j], mean: model.means[j], std: model.stds[j] }])));
console.log(`→ ml/risk_model.json (${model.version}). ${model.note}.`);
if (metrics.auc <= 0.7) { console.error("AUC ≤ 0.7: model too weak"); process.exit(1); }
