"""
train_model.py - fits and checks the two CardioSentinel prediction models on open data,
then writes js/weights.js for the web app.

  1. Coronary disease model - Cleveland Clinic heart disease data (Detrano et al., 1989;
     UCI Machine Learning Repository, CC BY 4.0): 303 people who had coronary angiography.
     Outcome: significant narrowing (over 50%) in at least one main coronary artery.
     Only non-invasive inputs are used; the angiography vessel count and thallium scan
     are left out because they need the very tests the model is meant to help plan.
     Chest pain type is also left out: in this referral cohort, people with no chest pain
     had the most disease (a selection effect), which would mislead the model.
  2. Heart failure model - Heart failure clinical records (Chicco and Jurman, 2020;
     UCI, CC BY 4.0): 299 people with heart failure (reduced ejection fraction) in
     Faisalabad, Pakistan, 2015. Outcome: died during follow-up. Follow-up time is left
     out because a short follow-up would give the answer away.

Both datasets are small and old: these are research and teaching models only.
Run:  python model/train_model.py
"""
import argparse, os, sys
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from train_common import fit_model, write_js

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")


def coronary():
    cols = ["age", "sex", "cp", "trestbps", "chol", "fbs", "restecg", "thalach", "exang", "oldpeak", "slope", "ca", "thal", "num"]
    d = pd.read_csv(os.path.join(ROOT, "data", "cleveland_heart_disease.csv"), header=None, names=cols, na_values="?")
    X = pd.DataFrame({
        "age": d.age, "male": d.sex,
        "resting_sbp": d.trestbps, "cholesterol_mmol": (d.chol / 38.67).round(2),
        "max_hr": d.thalach, "exercise_angina": d.exang, "st_depression": d.oldpeak})
    labels = {"age": "Age (per year)", "male": "Male sex",
              "resting_sbp": "Resting systolic BP (per mmHg)", "cholesterol_mmol": "Total cholesterol (per mmol/L)",
              "max_hr": "Peak heart rate on exercise test (per beat/min)", "exercise_angina": "Angina during exercise test",
              "st_depression": "ST depression on exercise (per mm)"}
    y = (d.num > 0).astype(int)
    groups = {"Sex": d.sex.map({1: "Men", 0: "Women"}), "Age": pd.cut(d.age, [0, 54, 200], labels=["Under 55", "55 and over"])}
    return fit_model("coronary", "Coronary disease likelihood", X, y, labels, groups,
                     outcome="Significant coronary artery narrowing on angiography",
                     source="Cleveland Clinic heart disease data (Detrano et al., 1989), UCI Machine Learning Repository",
                     note="Chest pain type is deliberately left out: in this referral cohort people with no chest pain had the most disease (73%), a selection effect that would teach the model the wrong lesson. Mostly men (68%). The next test is chosen by NICE CG95, not by this estimate.")


def heart_failure():
    d = pd.read_csv(os.path.join(ROOT, "data", "heart_failure_clinical_records.csv"))
    X = pd.DataFrame({"age": d.age, "ejection_fraction": d.ejection_fraction, "serum_creatinine": (d.serum_creatinine * 88.4).round(0),
                      "serum_sodium": d.serum_sodium, "anaemia": d.anaemia, "high_bp": d.high_blood_pressure,
                      "diabetes": d.diabetes, "smoking": d.smoking, "male": d.sex,
                      "log_cpk": np.log2(d.creatinine_phosphokinase), "platelets_k": (d.platelets / 1000).round(0)})
    labels = {"age": "Age (per year)", "ejection_fraction": "Ejection fraction (per %)", "serum_creatinine": "Creatinine (per umol/L)",
              "serum_sodium": "Sodium (per mmol/L)", "anaemia": "Anaemia", "high_bp": "High blood pressure", "diabetes": "Diabetes",
              "smoking": "Smoker", "male": "Male sex", "log_cpk": "CPK enzyme (each doubling)", "platelets_k": "Platelets (per 10^9/L)"}
    groups = {"Sex": d.sex.map({1: "Men", 0: "Women"}), "Age": pd.cut(d.age, [0, 64, 200], labels=["Under 65", "65 and over"])}
    return fit_model("heart_failure", "Heart failure outcome risk", X, d.DEATH_EVENT, labels, groups,
                     outcome="Died during follow-up (about 4-285 days)",
                     source="Heart failure clinical records (Chicco and Jurman, 2020), UCI Machine Learning Repository",
                     note="All patients had reduced ejection fraction (NYHA class III-IV). Follow-up time removed to avoid leaking the outcome.")


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--js", default=os.path.join(ROOT, "js", "weights.js"), help="where to write the weights file ('' = do not write)")
    a = ap.parse_args(argv)
    print("CardioSentinel models")
    res = {"app": "CardioSentinel", "models": {"coronary": coronary(), "heart_failure": heart_failure()}}
    write_js(a.js, "APP_WEIGHTS", res, "CardioSentinel model weights, checks and open-data cases")
    return res


if __name__ == "__main__":
    main()
