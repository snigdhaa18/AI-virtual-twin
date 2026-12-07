import unittest
from app.main import ForecastRequest, health, traffic_forecast


class TestAIEngine(unittest.TestCase):
    def test_health(self) -> None:
        body = health()
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["mlModel"], "RandomForestRegressor")
        self.assertGreater(body["validationR2"], 0.7)

    def test_ml_traffic_forecast(self) -> None:
        body = traffic_forecast(
            ForecastRequest(hour=9, day_of_week=2, temperature_c=31.5, rainfall_mm=4.2)
        )
        self.assertEqual(body["dataStatus"], "predicted")
        self.assertEqual(len(body["horizon12h"]), 12)
        self.assertIn("peakExpected", body)


if __name__ == "__main__":
    unittest.main()
