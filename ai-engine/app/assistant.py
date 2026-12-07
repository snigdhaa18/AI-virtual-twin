"""
Conversational Geospatial AI Assistant Orchestrator.
Parses natural language queries, invokes real geospatial backend tools,
and returns grounded answers plus structured mapActions for the 3D Globe.
Supports optional LLM synthesis (OpenAI / Gemini) when API keys are configured,
never inventing geographical facts outside tool outputs.
"""
from __future__ import annotations
import math
import os
import re
import httpx
from . import geo_tools


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(dlon / 2) ** 2
    )
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


async def _optional_llm_refine(user_query: str, factual_context: str) -> str | None:
    """Optionally polish tool output using configured LLM API without altering facts."""
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    if openai_key:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {openai_key}"},
                    json={
                        "model": "gpt-4o-mini",
                        "temperature": 0.1,
                        "messages": [
                            {
                                "role": "system",
                                "content": (
                                    "You are AI Virtual Twin's geospatial assistant. Summarize ONLY the factual "
                                    "tool results below concisely in markdown. Never invent coordinates, names, or statuses."
                                ),
                            },
                            {
                                "role": "user",
                                "content": f"User query: {user_query}\n\nVerified Backend Tool Data:\n{factual_context}",
                            },
                        ],
                    },
                )
                if res.status_code == 200:
                    return res.json()["choices"][0]["message"]["content"]
        except Exception:
            pass
    return None


async def handle_chat(message: str, lat: float, lon: float, city_name: str = "Greater Noida") -> dict:
    lower = message.lower().strip()
    tool_calls: list[str] = []
    map_actions: list[dict] = []

    # 1. Compare two geographical locations
    cmp_match = re.search(r"compare\s+(.+?)\s+(?:and|vs|versus|with)\s+(.+)", message, re.IGNORECASE)
    if cmp_match:
        place_a_q = cmp_match.group(1).strip(" ?.!")
        place_b_q = cmp_match.group(2).strip(" ?.!")
        tool_calls.extend(["search_locations", "get_weather", "find_nearby_places"])

        res_a = await geo_tools.search_locations(place_a_q, lat, lon, limit=1)
        res_b = await geo_tools.search_locations(place_b_q, lat, lon, limit=1)
        a = (res_a.get("results") or [None])[0]
        b = (res_b.get("results") or [None])[0]

        if not a or not b:
            return {
                "reply": f"Could not resolve both locations for comparison (`{place_a_q}` vs `{place_b_q}`).",
                "toolCalls": tool_calls,
                "mapActions": map_actions,
                "dataStatus": "unavailable",
            }

        wa, wb, na, nb = (
            await geo_tools.get_weather(a["lat"], a["lon"]),
            await geo_tools.get_weather(b["lat"], b["lon"]),
            await geo_tools.find_nearby_places(a["lat"], a["lon"], "all", 3000),
            await geo_tools.find_nearby_places(b["lat"], b["lon"], "all", 3000),
        )
        sep_km = _haversine_km(a["lat"], a["lon"], b["lat"], b["lon"])
        map_actions.append({"type": "SHOW_MARKERS", "places": [a, b], "center": {"lat": a["lat"], "lon": a["lon"]}})

        summary = (
            f"### Spatial Comparison: **{a['name']}** vs **{b['name']}**\n"
            f"- Direct separation: **{sep_km:.2f} km**\n"
            f"- **{a['name']}**: `{a['lat']:.4f}, {a['lon']:.4f}` | Temp: **{wa['weather'].get('temperatureC', 'N/A')}°C** | "
            f"US AQI: **{wa['airQuality'].get('usAqi', 'N/A')}** | OSM POIs (3 km): **{len(na.get('places', []))}**\n"
            f"- **{b['name']}**: `{b['lat']:.4f}, {b['lon']:.4f}` | Temp: **{wb['weather'].get('temperatureC', 'N/A')}°C** | "
            f"US AQI: **{wb['airQuality'].get('usAqi', 'N/A')}** | OSM POIs (3 km): **{len(nb.get('places', []))}**"
        )
        refined = await _optional_llm_refine(message, summary)
        return {
            "reply": refined or summary,
            "toolCalls": tool_calls,
            "mapActions": map_actions,
            "data": {"locations": [a, b], "distanceKm": round(sep_km, 2)},
            "dataStatus": "live",
        }

    # 2. Navigation / Route calculation
    route_match = re.search(r"(?:route|directions?|navigate|way)\s+(?:to|towards|for)\s+(.+)", message, re.IGNORECASE)
    if route_match:
        dest_query = route_match.group(1).strip(" ?.!")
        profile = "walking" if "walk" in lower else "cycling" if "cycl" in lower or "bike" in lower else "driving"
        tool_calls.extend(["search_locations", "calculate_route"])

        search_res = await geo_tools.search_locations(dest_query, lat, lon, limit=1)
        target = (search_res.get("results") or [None])[0]
        if not target:
            return {
                "reply": f"Unable to find geographical coordinates for **{dest_query}**.",
                "toolCalls": tool_calls,
                "mapActions": map_actions,
                "dataStatus": search_res.get("dataStatus", "unavailable"),
            }

        route_res = await geo_tools.calculate_route(lat, lon, target["lat"], target["lon"], profile)
        routes = route_res.get("routes") or []
        if not routes:
            return {
                "reply": f"Located **{target['name']}**, but OSRM routing could not calculate a {profile} path.",
                "toolCalls": tool_calls,
                "mapActions": map_actions,
                "dataStatus": route_res.get("dataStatus", "unavailable"),
            }

        best = routes[0]
        map_actions.append({"type": "DISPLAY_ROUTE", "route": best, "destination": target})
        summary = (
            f"### Route to **{target['name']}** ({profile})\n"
            f"- Address: {target.get('address', 'N/A')}\n"
            f"- Distance: **{best['distanceMeters'] / 1000:.2f} km** | Duration: **{round(best['durationSeconds'] / 60)} min**\n"
            f"- {best['aiExplanation']}\n"
            f"- _{route_res.get('trafficNotice', '')}_"
        )
        return {
            "reply": summary,
            "toolCalls": tool_calls,
            "mapActions": map_actions,
            "data": {"destination": target, "routes": routes},
            "dataStatus": route_res.get("dataStatus", "live"),
        }

    # 3. Construction / citizen incident reports
    if any(k in lower for k in ["construction", "pothole", "damage", "waterlog", "citizen report", "road closure"]):
        tool_calls.extend(["get_reports", "activate_map_layer"])
        rep_res = await geo_tools.get_reports()
        reports = rep_res.get("reports") or []
        matching = [
            r for r in reports
            if ("construction" in lower and r.get("category") == "construction")
            or ("construction" not in lower)
        ]
        map_actions.append({"type": "ACTIVATE_LAYER", "layer": "reports"})
        if not matching:
            return {
                "reply": "There are currently **0** logged citizen/infrastructure reports matching that filter in the database.",
                "toolCalls": tool_calls,
                "mapActions": map_actions,
                "dataStatus": "live",
            }
        lines = [f"- **{r['title']}** (`{r['category']}`, status: `{r['status']}`) at `{r['lat']:.4f}, {r['lon']:.4f}`" for r in matching[:6]]
        return {
            "reply": f"Found **{len(matching)}** logged geographical reports:\n" + "\n".join(lines),
            "toolCalls": tool_calls,
            "mapActions": map_actions,
            "data": {"reports": matching[:10]},
            "dataStatus": "live",
        }

    # 4. Traffic intelligence
    if any(k in lower for k in ["traffic", "congestion", "jam", "bottleneck"]):
        tool_calls.extend(["get_traffic_information", "activate_map_layer"])
        traffic = await geo_tools.get_traffic_information(lat, lon)
        corridors = sorted(traffic.get("corridors", []), key=lambda c: c["congestionIndex"], reverse=True)
        map_actions.append({"type": "ACTIVATE_LAYER", "layer": "traffic"})
        lines = [
            f"- **{c['name']}**: **{round(c['congestionIndex'] * 100)}%** simulated load (~{c['estimatedSpeedKmh']} km/h)"
            for c in corridors[:4]
        ]
        summary = (
            f"### Traffic Intelligence ({city_name})\n"
            + "\n".join(lines)
            + f"\n\n_{traffic.get('disclaimer', '')}_"
        )
        return {
            "reply": summary,
            "toolCalls": tool_calls,
            "mapActions": map_actions,
            "data": traffic,
            "dataStatus": "simulated",
        }

    # 5. Weather / AQI
    if any(k in lower for k in ["weather", "temperature", "rain", "aqi", "air quality", "pollution", "wind"]):
        tool_calls.extend(["get_weather", "activate_map_layer"])
        w = await geo_tools.get_weather(lat, lon)
        map_actions.append({"type": "ACTIVATE_LAYER", "layer": "environment"})
        weather = w.get("weather", {})
        aq = w.get("airQuality", {})
        return {
            "reply": (
                f"### Environmental Intelligence ({city_name})\n"
                f"- Temperature: **{weather.get('temperatureC', 'N/A')}°C** ({weather.get('weatherDescription', 'N/A')})\n"
                f"- Wind: **{weather.get('windSpeedKmh', 'N/A')} km/h** | Rainfall: **{weather.get('rainfallMm', 'N/A')} mm**\n"
                f"- US AQI: **{aq.get('usAqi', 'N/A')}** ({aq.get('category', 'N/A')}) | PM2.5: **{aq.get('pm25', 'N/A')} µg/m³**\n"
                f"- Source: {w.get('dataSource')} (`{w.get('dataStatus')}`)"
            ),
            "toolCalls": tool_calls,
            "mapActions": map_actions,
            "data": w,
            "dataStatus": w.get("dataStatus", "live"),
        }

    # 6. Nearby Places / POIs (Hospitals, Restaurants, Petrol Pumps, Schools, Emergency, etc.)
    poi_patterns = [
        (r"emergency|ambulance|trauma", "emergency", "emergency facilities"),
        (r"hospital|clinic|medical", "hospital", "hospitals"),
        (r"fire\s*station", "fire_station", "fire stations"),
        (r"police", "police", "police stations"),
        (r"restaurant|food|cafe|eat|dining", "restaurant", "restaurants"),
        (r"petrol|fuel|gas\s*station|pump|diesel|cng", "fuel", "petrol/fuel stations"),
        (r"school|college", "school", "schools"),
        (r"university|campus", "university", "universities"),
        (r"metro|station|transit|bus", "transit", "transit stations"),
        (r"mall|shopping|market", "shopping", "shopping centres"),
    ]
    for pattern, category, label in poi_patterns:
        if re.search(pattern, lower):
            tool_calls.append("find_nearby_places")
            anchor_lat, anchor_lon, anchor_name = lat, lon, city_name
            around_m = re.search(r"(?:around|near|at|in)\s+([A-Za-z0-9\s,.-]+)$", message, re.IGNORECASE)
            if around_m and not re.search(r"\b(here|me|current|nearby)\b", around_m.group(1), re.IGNORECASE):
                anchor_query = around_m.group(1).strip(" ?.!")
                tool_calls.insert(0, "search_locations")
                g = await geo_tools.search_locations(anchor_query, lat, lon, limit=1)
                if g.get("results"):
                    anchor_lat = g["results"][0]["lat"]
                    anchor_lon = g["results"][0]["lon"]
                    anchor_name = g["results"][0]["name"]

            rad_m = re.search(r"(\d+)\s*km", lower)
            radius_m = int(rad_m.group(1)) * 1000 if rad_m else 5000
            nearby = await geo_tools.find_nearby_places(anchor_lat, anchor_lon, category, radius_m)
            places = (nearby.get("places") or [])[:8]
            map_actions.append({
                "type": "SHOW_MARKERS",
                "places": places,
                "center": {"lat": anchor_lat, "lon": anchor_lon},
            })
            if not places:
                return {
                    "reply": f"No {label} found within {radius_m / 1000:.1f} km of {anchor_name} (status: `{nearby.get('dataStatus')}`).",
                    "toolCalls": tool_calls,
                    "mapActions": map_actions,
                    "dataStatus": nearby.get("dataStatus", "unavailable"),
                }

            lines = [
                f"{i + 1}. **{p['name']}** ({p['category']}) — **{p.get('distanceMeters', 0) / 1000:.2f} km**"
                for i, p in enumerate(places[:6])
            ]
            summary = (
                f"Found **{len(nearby.get('places', []))}** {label} within {radius_m / 1000:.1f} km of **{anchor_name}** "
                f"({nearby.get('dataSource')}):\n" + "\n".join(lines)
            )
            refined = await _optional_llm_refine(message, summary)
            return {
                "reply": refined or summary,
                "toolCalls": tool_calls,
                "mapActions": map_actions,
                "data": {"places": places},
                "dataStatus": nearby.get("dataStatus", "live"),
            }

    # 7. Analyse location or direct geocoding query
    tool_calls.extend(["search_locations", "analyse_location"])
    cleaned = re.sub(r"^(?:analyse|analyze|inspect|show|find|locate|where is)\s+", "", message, flags=re.IGNORECASE).strip(" ?.!")
    search_res = await geo_tools.search_locations(cleaned or message, lat, lon, limit=4)
    results = search_res.get("results") or []
    if results:
        top = results[0]
        w = await geo_tools.get_weather(top["lat"], top["lon"])
        nearby = await geo_tools.find_nearby_places(top["lat"], top["lon"], "all", 3000)
        map_actions.append({"type": "FLY_TO", "lat": top["lat"], "lon": top["lon"], "place": top})
        return {
            "reply": (
                f"### Location Analysis: **{top['name']}**\n"
                f"- Coordinates: `{top['lat']:.5f}, {top['lon']:.5f}`\n"
                f"- Address: {top.get('address', 'N/A')}\n"
                f"- Weather: **{w['weather'].get('temperatureC', 'N/A')}°C**, US AQI **{w['airQuality'].get('usAqi', 'N/A')}**\n"
                f"- Nearby OSM amenities (3 km): **{len(nearby.get('places', []))}**"
            ),
            "toolCalls": tool_calls,
            "mapActions": map_actions,
            "data": {"place": top, "weather": w},
            "dataStatus": search_res.get("dataStatus", "live"),
        }

    return {
        "reply": (
            "I am ready to query real geographical services. Try asking:\n"
            "- *Find the nearest hospital*\n"
            "- *Show restaurants within 5 km*\n"
            "- *Find the fastest route to Delhi Airport*\n"
            "- *Find schools around Galgotias University*\n"
            "- *Compare Galgotias University and Sharda University*"
        ),
        "toolCalls": tool_calls,
        "mapActions": map_actions,
        "dataStatus": "live",
    }
