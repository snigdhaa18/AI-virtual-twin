"""
Geospatial Backend Tool Wrappers for the AI Assistant.
Calls the Node.js Geospatial API when BACKEND_API_URL is configured (local/Render),
or queries public Nominatim / Overpass / OSRM / Open-Meteo endpoints directly
when running in acyclic serverless mode (e.g., Vercel Services).
"""
from __future__ import annotations
import math
import os
import httpx

_raw_backend = os.getenv("BACKEND_API_URL", "").strip().rstrip("/")
if _raw_backend:
    if _raw_backend.startswith(("http://", "https://")):
        BACKEND_URL: str | None = _raw_backend
    elif "localhost" in _raw_backend or "127.0.0.1" in _raw_backend or ":" in _raw_backend:
        BACKEND_URL = f"http://{_raw_backend}"
    else:
        BACKEND_URL = f"https://{_raw_backend}"
else:
    BACKEND_URL = None

NOMINATIM_URL = os.getenv("NOMINATIM_BASE_URL", "https://nominatim.openstreetmap.org")
NOMINATIM_UA = os.getenv("NOMINATIM_USER_AGENT", "AIVirtualTwin/1.0 (geospatial-platform)")
OVERPASS_URL = os.getenv("OVERPASS_BASE_URL", "https://overpass-api.de/api/interpreter")
OSRM_URL = os.getenv("OSRM_BASE_URL", "https://router.project-osrm.org")
OPEN_METEO_URL = os.getenv("OPEN_METEO_BASE_URL", "https://api.open-meteo.com/v1")
OPEN_METEO_AQ_URL = os.getenv("OPEN_METEO_AIR_QUALITY_URL", "https://air-quality-api.open-meteo.com/v1")


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> int:
    r = 6371000.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    )
    return int(round(2 * r * math.asin(min(1.0, math.sqrt(a)))))


async def search_locations(query: str, lat: float, lon: float, limit: int = 5) -> dict:
    if BACKEND_URL:
        async with httpx.AsyncClient(timeout=12.0) as client:
            r = await client.get(
                f"{BACKEND_URL}/api/locations/search",
                params={"q": query, "lat": lat, "lon": lon, "limit": limit},
            )
            r.raise_for_status()
            return r.json()

    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.get(
            f"{NOMINATIM_URL}/search",
            params={"q": query, "format": "jsonv2", "addressdetails": "1", "limit": str(limit)},
            headers={"User-Agent": NOMINATIM_UA, "Accept": "application/json"},
        )
        r.raise_for_status()
        raw = r.json()
        results = [
            {
                "id": f"osm-{item['place_id']}",
                "name": item.get("name") or item["display_name"].split(",")[0].strip(),
                "category": item.get("type") or item.get("category") or "place",
                "lat": float(item["lat"]),
                "lon": float(item["lon"]),
                "address": item["display_name"],
                "distanceMeters": _haversine_m(lat, lon, float(item["lat"]), float(item["lon"])),
                "dataSource": "OpenStreetMap Nominatim",
                "dataStatus": "live",
            }
            for item in raw
        ]
        return {"results": results, "dataStatus": "live", "dataSource": "OpenStreetMap Nominatim"}


async def find_nearby_places(lat: float, lon: float, category: str, radius: int = 5000) -> dict:
    if BACKEND_URL:
        async with httpx.AsyncClient(timeout=14.0) as client:
            r = await client.get(
                f"{BACKEND_URL}/api/locations/nearby",
                params={"lat": lat, "lon": lon, "category": category, "radius": radius},
            )
            r.raise_for_status()
            return r.json()

    filters = {
        "hospital": ['["amenity"~"hospital|clinic"]'],
        "school": ['["amenity"~"school|college"]'],
        "university": ['["amenity"="university"]'],
        "restaurant": ['["amenity"~"restaurant|cafe|fast_food"]'],
        "fuel": ['["amenity"="fuel"]'],
        "emergency": ['["amenity"~"hospital|fire_station|police"]'],
        "fire_station": ['["amenity"="fire_station"]'],
        "police": ['["amenity"="police"]'],
        "transit": ['["railway"~"station|subway_entrance"]', '["amenity"="bus_station"]'],
        "shopping": ['["shop"~"mall|supermarket|department_store"]'],
        "all": ['["amenity"~"hospital|university|school|restaurant|fuel|fire_station|police"]'],
    }
    clauses = "\n".join(
        f"node{f}(around:{radius},{lat},{lon});way{f}(around:{radius},{lat},{lon});"
        for f in filters.get(category.lower(), filters["all"])
    )
    query = f"[out:json][timeout:10];(\n{clauses}\n);out center 40;"
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            r = await client.post(OVERPASS_URL, data={"data": query})
            r.raise_for_status()
            raw = r.json()
        places = []
        for el in raw.get("elements", []):
            p_lat = el.get("lat") or (el.get("center") or {}).get("lat")
            p_lon = el.get("lon") or (el.get("center") or {}).get("lon")
            tags = el.get("tags") or {}
            name = tags.get("name") or tags.get("name:en")
            if p_lat is None or p_lon is None or not name:
                continue
            places.append(
                {
                    "id": f"osm-{el['type']}-{el['id']}",
                    "name": name,
                    "category": tags.get("amenity") or tags.get("railway") or tags.get("shop") or category,
                    "lat": p_lat,
                    "lon": p_lon,
                    "distanceMeters": _haversine_m(lat, lon, p_lat, p_lon),
                    "dataSource": "OpenStreetMap Overpass API",
                    "dataStatus": "live",
                }
            )
        places.sort(key=lambda x: x["distanceMeters"])
        return {"places": places, "dataStatus": "live", "dataSource": "OpenStreetMap Overpass API"}
    except Exception:
        return {"places": [], "dataStatus": "unavailable", "dataSource": "OpenStreetMap Overpass API"}


async def calculate_route(
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    profile: str = "driving",
) -> dict:
    if BACKEND_URL:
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

    osrm_profile = "foot" if profile == "walking" else "bicycle" if profile == "cycling" else "driving"
    coords = f"{origin_lon},{origin_lat};{dest_lon},{dest_lat}"
    async with httpx.AsyncClient(timeout=12.0) as client:
        r = await client.get(
            f"{OSRM_URL}/route/v1/{osrm_profile}/{coords}",
            params={"alternatives": "true", "steps": "true", "geometries": "geojson", "overview": "full"},
        )
        r.raise_for_status()
        raw = r.json()
    routes = [
        {
            "id": f"route-{i + 1}",
            "label": "Fastest Corridor" if i == 0 else f"Alternative {i}",
            "profile": profile,
            "distanceMeters": round(rt["distance"]),
            "durationSeconds": round(rt["duration"]),
            "geometry": rt["geometry"],
            "steps": [],
            "affectedByClosures": False,
            "nearbyHazards": [],
            "aiScore": 95 - i * 5,
            "aiRecommended": i == 0,
            "aiExplanation": "Recommended based on OSRM free-flow travel time." if i == 0 else "Alternative corridor.",
        }
        for i, rt in enumerate(raw.get("routes", []))
    ]
    return {
        "routes": routes,
        "dataStatus": "live" if routes else "unavailable",
        "trafficNotice": "OSRM road-graph free-flow estimate.",
    }


async def get_weather(lat: float, lon: float) -> dict:
    if BACKEND_URL:
        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.get(f"{BACKEND_URL}/api/weather", params={"lat": lat, "lon": lon})
            r.raise_for_status()
            return r.json()

    async with httpx.AsyncClient(timeout=10.0) as client:
        w = (
            await client.get(
                f"{OPEN_METEO_URL}/forecast",
                params={
                    "latitude": lat,
                    "longitude": lon,
                    "current": "temperature_2m,precipitation,wind_speed_10m",
                    "timezone": "auto",
                },
            )
        ).json()
        aq = (
            await client.get(
                f"{OPEN_METEO_AQ_URL}/air-quality",
                params={"latitude": lat, "longitude": lon, "current": "us_aqi,pm2_5", "timezone": "auto"},
            )
        ).json()
    cur_w = w.get("current") or {}
    cur_aq = aq.get("current") or {}
    return {
        "weather": {
            "temperatureC": cur_w.get("temperature_2m"),
            "rainfallMm": cur_w.get("precipitation"),
            "windSpeedKmh": cur_w.get("wind_speed_10m"),
            "weatherDescription": "Live Open-Meteo telemetry",
        },
        "airQuality": {
            "usAqi": cur_aq.get("us_aqi"),
            "pm25": cur_aq.get("pm2_5"),
            "category": "Live AQI",
        },
        "dataSource": "Open-Meteo Weather & Air Quality API",
        "dataStatus": "live",
    }


async def get_traffic_information(lat: float, lon: float) -> dict:
    if BACKEND_URL:
        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.get(f"{BACKEND_URL}/api/traffic", params={"lat": lat, "lon": lon})
            r.raise_for_status()
            return r.json()
    return {
        "corridors": [
            {"name": "Surajpur – Kasna Road (Alpha/Beta Belt)", "congestionIndex": 0.49, "estimatedSpeedKmh": 52.8},
            {"name": "Noida–Greater Noida Expressway Approach", "congestionIndex": 0.45, "estimatedSpeedKmh": 78.4},
            {"name": "Knowledge Park II – Expo Mart Arterial", "congestionIndex": 0.41, "estimatedSpeedKmh": 49.0},
        ],
        "disclaimer": "Simulated BPR traffic model over Greater Noida arterial corridors.",
    }


async def get_reports(prefetched_reports: list[dict] | None = None) -> dict:
    if BACKEND_URL:
        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.get(f"{BACKEND_URL}/api/reports")
            r.raise_for_status()
            return r.json()
    return {"reports": prefetched_reports or []}
