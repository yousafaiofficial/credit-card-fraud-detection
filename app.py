from flask import Flask, render_template, request, jsonify
import numpy as np
import pandas as pd
import joblib
import os
from sklearn.neighbors import NearestNeighbors

app = Flask(__name__)

# ── Load artifacts ────────────────────────────────────────
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

def load_artifact(filename):
    path = os.path.join(BASE_DIR, filename)
    if not os.path.exists(path):
        raise FileNotFoundError(f"Required file not found: {path}")
    return joblib.load(path)

try:
    model         = load_artifact("model.pkl")
    amount_scaler = load_artifact("amount_scaler.pkl")
    time_scaler   = load_artifact("time_scaler.pkl")
except FileNotFoundError as e:
    print(f"[STARTUP ERROR] {e}")
    raise

# ── Load reference data ───────────────────────────────────
ref_path = os.path.join(BASE_DIR, "reference_data.csv")
if not os.path.exists(ref_path):
    raise FileNotFoundError(f"reference_data.csv not found at {ref_path}")

df = pd.read_csv(ref_path)

# Validate required columns
required_cols = ['Time', 'Amount', 'Class'] + [f"V{i}" for i in range(1, 29)]
missing = [c for c in required_cols if c not in df.columns]
if missing:
    raise ValueError(f"reference_data.csv is missing columns: {missing}")

df['Hour'] = (df['Time'] // 3600) % 24
V_COLS = [f"V{i}" for i in range(1, 29)]

# ── Fit KNN ───────────────────────────────────────────────
knn = NearestNeighbors(n_neighbors=1, algorithm='ball_tree')
knn.fit(df[['Amount', 'Hour']].values)

print(f"[INFO] Loaded {len(df):,} reference transactions. Model ready.")

# ── Feature completion ────────────────────────────────────
def complete_features(amount, hour):
    _, idx = knn.kneighbors([[amount, hour]])
    matched_row = df.iloc[idx[0][0]]
    v_features  = matched_row[V_COLS].tolist()
    return v_features, matched_row

# ── Routes ────────────────────────────────────────────────
@app.route('/')
def home():
    return render_template("index.html")


@app.route('/predict', methods=['POST'])
def predict():
    # Parse JSON body
    data = request.get_json(silent=True)
    if data is None:
        return jsonify({"error": "Invalid JSON body"}), 400

    # Extract + validate
    try:
        amount = float(data['amount'])
        hour   = int(data['hour'])
    except (KeyError, TypeError, ValueError):
        return jsonify({"error": "Provide valid 'amount' (number) and 'hour' (integer)"}), 400

    if amount <= 0:
        return jsonify({"error": "Amount must be greater than $0"}), 400
    if not (0 <= hour <= 23):
        return jsonify({"error": "Hour must be between 0 and 23"}), 400

    try:
        # KNN fills in V1–V28 from the nearest real transaction
        v_features, matched_row = complete_features(amount, hour)

        # ── Scale inputs using DataFrames to match how the scaler was fitted ──
        # (avoids "X does not have valid feature names" warnings)
        scaled_amount = float(
            amount_scaler.transform(pd.DataFrame([[amount]], columns=['Amount']))[0][0]
        )
        scaled_time = float(
            time_scaler.transform(pd.DataFrame([[hour * 3600]], columns=['Time']))[0][0]
        )

        # ── Build feature vector — order MUST match training column order ──
        # Training order: V1–V28 (28) | Hour (1) | scaled_amount (1) | scaled_time (1) = 31
        feature_values  = v_features + [hour, scaled_amount, scaled_time]
        feature_columns = V_COLS + ['Hour', 'scaled_amount', 'scaled_time']
        feature_df      = pd.DataFrame([feature_values], columns=feature_columns)

        # ── Predict ──
        prediction  = int(model.predict(feature_df)[0])
        proba       = model.predict_proba(feature_df)[0]
        probability = float(proba[1])   # probability of fraud class

        # Risk tier
        if probability >= 0.7:
            risk = "HIGH"
        elif probability >= 0.3:
            risk = "MEDIUM"
        else:
            risk = "LOW"

        return jsonify({
            "prediction":  prediction,
            "probability": round(probability, 4),
            "risk_level":  risk,
            "matched_transaction": {
                "amount": round(float(matched_row["Amount"]), 2),
                "hour":   int(matched_row["Hour"]),
                "class":  int(matched_row["Class"]),
            }
        })

    except Exception as e:
        # Log full traceback server-side, return safe message to client
        import traceback
        traceback.print_exc()
        return jsonify({"error": "Prediction failed — check server logs"}), 500


# ── Dev server ────────────────────────────────────────────
if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0", port=5000)
