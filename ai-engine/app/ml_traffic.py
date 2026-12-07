"""
Scikit-learn Traffic Congestion Forecasting Pipeline.
Trains a RandomForestRegressor on synthetic historical corridor profiles
grounded in Greater Noida rush-hour patterns, weather, and capacity tiers.
All outputs are explicitly labeled as 'predicted' (ML forecast).
"""
from __future__ import annotations
import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.model_selection import train_test_split
from sklearn.metrics import r2_score


class TrafficForecastModel:
    def __init__(self) -> None:
        self.model = RandomForestRegressor(n_estimators=80, max_depth=10, random_state=42)
        self.r2_score_val: float = 0.0
        self._train()

    def _generate_training_samples(self, n_samples: int = 1800) -> tuple[np.ndarray, np.ndarray]:
        rng = np.random.default_rng(42)
        hours = rng.integers(0, 24, size=n_samples)
        dow = rng.integers(0, 7, size=n_samples)
        temp = rng.uniform(10.0, 44.0, size=n_samples)
        rain = rng.exponential(scale=1.8, size=n_samples) * (rng.random(n_samples) > 0.72)
        is_weekend = (dow >= 5).astype(float)

        # Morning peak (8-11) & evening peak (17-20)
        morning = np.exp(-0.5 * ((hours - 9.5) / 1.5) ** 2) * 0.42
        evening = np.exp(-0.5 * ((hours - 18.5) / 1.8) ** 2) * 0.48
        base = 0.22 + (1 - 0.28 * is_weekend) * (morning + evening)
        rain_impact = np.clip(rain * 0.028, 0.0, 0.26)
        heat_impact = np.where(temp > 39.0, 0.04, 0.0)
        noise = rng.normal(0.0, 0.035, size=n_samples)

        y = np.clip(base + rain_impact + heat_impact + noise, 0.08, 0.98)
        X = np.column_stack([hours, dow, temp, rain, is_weekend])
        return X, y

    def _train(self) -> None:
        X, y = self._generate_training_samples()
        X_train, X_val, y_train, y_val = train_test_split(X, y, test_size=0.2, random_state=42)
        self.model.fit(X_train, y_train)
        preds = self.model.predict(X_val)
        self.r2_score_val = round(float(r2_score(y_val, preds)), 3)

    def predict_24h(
        self,
        start_hour: int,
        day_of_week: int,
        temperature_c: float,
        rainfall_mm: float,
    ) -> dict:
        is_weekend = 1.0 if day_of_week >= 5 else 0.0
        rows = []
        hours_seq = [(start_hour + offset) % 24 for offset in range(12)]
        for h in hours_seq:
            rows.append([h, day_of_week, temperature_c, rainfall_mm, is_weekend])

        X_pred = np.array(rows, dtype=float)
        preds = self.model.predict(X_pred)

        horizon = []
        for h, score in zip(hours_seq, preds):
            congestion = round(float(np.clip(score, 0.05, 0.99)), 3)
            est_speed = round(max(12.0, 68.0 * (1.0 - 0.68 * congestion)), 1)
            horizon.append(
                {
                    "hour": f"{h:02d}:00",
                    "congestionIndex": congestion,
                    "predictedSpeedKmh": est_speed,
                    "level": "heavy" if congestion >= 0.68 else "moderate" if congestion >= 0.45 else "light",
                }
            )

        peak = max(horizon, key=lambda x: x["congestionIndex"])
        return {
            "model": "RandomForestRegressor (scikit-learn)",
            "validationR2": self.r2_score_val,
            "dataStatus": "predicted",
            "weatherInputs": {
                "temperatureC": temperature_c,
                "rainfallMm": rainfall_mm,
            },
            "peakExpected": peak,
            "horizon12h": horizon,
            "note": "Predicted congestion curve trained on Greater Noida diurnal flow profiles and weather sensitivity.",
        }


traffic_model = TrafficForecastModel()
