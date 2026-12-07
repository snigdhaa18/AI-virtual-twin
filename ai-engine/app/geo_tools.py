"""
Geospatial Backend Tool Wrappers for the AI Assistant.
Every factual geographical answer comes from calling the Node.js Geospatial API
(which queries Nominatim, Overpass, OSRM, Open-Meteo, and SQLite/PostGIS).
"""
from __future__ import annotations
import os
import httpx

_raw_backend = os.getenv("BACKEND_API_URL", "http://localhost:4000").strip().rstrip("/")
if _raw_backend.startswith(("http://", "https://")):
    BACKEND_URL = _raw_backend
elif "localhost" in _raw_backend or "127.0.0.1" in _raw_backend or ":" in _raw_backend:
    BACKEND_URL = f"http://{_raw_backend}"
else:
    BACKEND_URL = f"https://{_raw_backend}"


async def search_locations(query: str, lat: float, lon: float, limit: int = 5) -> dict:
    async with httpx.AsyncClient(timeout=12.0) as client:
        r = await client.get(
            f"{BACKEND_URL}/api/locations/search",
            params={"q": query, "lat": lat, "lon": lon, "limit": limit},
        )
        r.raise_for_status()
        return r.json()


async def find_nearby_places(lat: float, lon: float, category: str, radius: int = 5000) -> dict:
    async with httpx.AsyncClient(timeout=14.0) as client:
        r = await client.get(
            f"{BACKEND_URL}/api/locations/nearby",
            params={"lat": lat, "lon": lon, "category": category, "radius": radius},
        )
        r.raise_for_status()
        return r.json()


async def calculate_route(
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    profile: str = "driving",
) -> dict:
    async with httpx.AsyncClient(timeout=14.0) as client:
        r = await client.post(
            f"{BACKEND_URL}/api/routes/calculate",
            json={
                "origin": {"lat": origin_lat, "lon": origin_lon},
                "destination": {"lat": dest_lat, "lon": dest_lon},
                "profile": profile,
            },
        )
        r.raise_for_status()
        return r.json()


async def get_weather(lat: float, lon: float) -> dict:
    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.get(f"{BACKEND_URL}/api/weather", params={"lat": lat, "lon": lon})
        r.raise_for_status()
        return r.json()


async def get_traffic_information(lat: float, lon: float) -> dict:
    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.get(f"{BACKEND_URL}/api/traffic", params={"lat": lat, "lon": lon})
        r.raise_for_status()
        return r.json()


async def get_reports() -> dict:
    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.get(f"{BACKEND_URL}/api/reports")
        r.raise_for_status()
        return r.json()
