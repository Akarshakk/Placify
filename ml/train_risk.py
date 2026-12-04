"""Optional cross-check of scripts/train-risk.ts with scikit-learn (not used at runtime).
   python3 ml/train_risk.py   (needs pandas + scikit-learn)"""
import json
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

FEATURES = ["cgpa", "active_backlogs", "verified_coverage", "mock_avg", "mock_trend", "path_completion", "days_since_evidence", "shortlist_rate"]
df = pd.read_csv("ml/training_data.csv")
Xtr, Xte, ytr, yte = train_test_split(df[FEATURES], df["placed"], test_size=0.2, stratify=df["placed"], random_state=42)
sc = StandardScaler().fit(Xtr)
m = LogisticRegression(C=1 / (0.01 * len(Xtr))).fit(sc.transform(Xtr), ytr)
ts = json.load(open("ml/risk_model.json"))
print("sklearn AUC", round(roc_auc_score(yte, m.predict_proba(sc.transform(Xte))[:, 1]), 4), "| TS AUC", ts["metrics"]["auc"])
for f, c, t in zip(FEATURES, m.coef_[0], ts["coef"]):
    print(f"{f:22s} sklearn {c:+.3f}  ts {t:+.3f}")
