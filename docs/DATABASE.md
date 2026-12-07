# Database Schema Documentation

The production spatial schema is defined in [`database/schema.sql`](../database/schema.sql) for **PostgreSQL 16 + PostGIS 3.4**.

## Spatial Tables & GIST Indexes

- `users`: Authenticated citizens, analysts, and city administrators (`uuid`, `email`, `password_hash`, `role`).
- `locations`: Indexed landmarks & POIs (`GEOGRAPHY(POINT, 4326)`, `GIST` index, `provenance_status`).
- `buildings`: 3D building footprints (`GEOGRAPHY(POLYGON, 4326)`, `levels`, `estimated_height_m`, `is_approximate_extrusion`).
- `roads`: Road network segments (`GEOGRAPHY(LINESTRING, 4326)`, `highway_class`, `is_closed`).
- `routes`: Calculated route history (`origin_geom`, `destination_geom`, `route_geom`, `ai_recommendation_reason`).
- `traffic_segments`: Corridor congestion records (`congestion_index`, `data_status` distinguishing `simulated`, `predicted`, `historical`, `live`).
- `weather_observations`: Weather & AQI snapshots (`temperature_c`, `rainfall_mm`, `aqi_us`, `pm2_5`).
- `infrastructure`, `hospitals`, `schools`: Geospatial civic and emergency directories.
- `incidents` & `citizen_reports`: Geo-tagged civic issue reports with photo URL and admin verification status.
- `simulations`: Stored what-if scenarios (`parameters`, `baseline_metrics`, `simulated_metrics`, `affected_geojson`).
- `historical_records`: City growth and infrastructure milestone records.
