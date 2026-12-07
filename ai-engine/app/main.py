import os
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .ml_traffic import traffic_model
from .assistant import handle_chat

root_env = Path(__file__).resolve().parents[2] / ".env"
if root_env.exists():
    load_dotenv(root_env)

app = FastAPI(
    title="AI Virtual Twin - AI & ML Engine",
    version="1.0.0",
    description="Geospatial conversational assistant and Scikit-learn traffic congestion forecasting service.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class ForecastRequest(BaseModel):
    hour: int = Field(default=12, ge=0, le=23)
    day_of_week: int = Field(default=2, ge=0, le=6)
    temperature_c: float = 26.0
    rainfall_mm: float = 0.0


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    lat: float = 28.4744
    lon: float = 77.5040
    city_name: str = "Greater Noida"


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "ai-virtual-twin-ai-engine",
        "mlModel": "RandomForestRegressor",
        "validationR2": traffic_model.r2_score_val,
        "llmMode": "openai" if os.getenv("OPENAI_API_KEY") else "deterministic-tool-router",
    }


@app.post("/ml/traffic-forecast")
def traffic_forecast(req: ForecastRequest):
    return traffic_model.predict_24h(
        start_hour=req.hour,
        day_of_week=req.day_of_week,
        temperature_c=req.temperature_c,
        rainfall_mm=req.rainfall_mm,
    )


@app.post("/ai/chat")
async def ai_chat(req: ChatRequest):
    return await handle_chat(req.message, req.lat, req.lon, req.city_name)
