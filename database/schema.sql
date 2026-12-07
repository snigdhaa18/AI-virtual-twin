-- ============================================================================
-- AI VIRTUAL TWIN - PostgreSQL + PostGIS Database Schema
-- Supports global multi-city geospatial storage, starting with Greater Noida.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Users & Role-Based Access Control
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    role VARCHAR(30) NOT NULL DEFAULT 'citizen' CHECK (role IN ('citizen', 'analyst', 'admin')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Saved & Indexed Geographical Locations
CREATE TABLE IF NOT EXISTS locations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    osm_id BIGINT,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(80) NOT NULL,
    city VARCHAR(120) NOT NULL DEFAULT 'Greater Noida',
    state VARCHAR(120) NOT NULL DEFAULT 'Uttar Pradesh',
    country VARCHAR(120) NOT NULL DEFAULT 'India',
    address TEXT,
    geom GEOGRAPHY(POINT, 4326) NOT NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    data_source VARCHAR(80) NOT NULL DEFAULT 'OpenStreetMap',
    provenance_status VARCHAR(30) NOT NULL DEFAULT 'verified' CHECK (provenance_status IN ('live', 'verified', 'historical', 'predicted', 'simulated')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_locations_geom ON locations USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_locations_category ON locations (category);
CREATE INDEX IF NOT EXISTS idx_locations_city ON locations (city);

-- 3. 3D Building Footprints (Extruded / Verified Heights)
CREATE TABLE IF NOT EXISTS buildings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    osm_way_id BIGINT UNIQUE,
    name VARCHAR(255),
    building_type VARCHAR(80),
    levels INTEGER,
    estimated_height_m NUMERIC(8,2),
    footprint GEOGRAPHY(POLYGON, 4326) NOT NULL,
    is_approximate_extrusion BOOLEAN NOT NULL DEFAULT TRUE,
    data_source VARCHAR(80) NOT NULL DEFAULT 'OpenStreetMap',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_buildings_footprint ON buildings USING GIST (footprint);

-- 4. Road Network Segments
CREATE TABLE IF NOT EXISTS roads (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    osm_way_id BIGINT,
    name VARCHAR(255) NOT NULL,
    highway_class VARCHAR(60) NOT NULL,
    lanes INTEGER,
    max_speed_kmh INTEGER,
    geom GEOGRAPHY(LINESTRING, 4326) NOT NULL,
    is_closed BOOLEAN NOT NULL DEFAULT FALSE,
    data_source VARCHAR(80) NOT NULL DEFAULT 'OpenStreetMap',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_roads_geom ON roads USING GIST (geom);

-- 5. Calculated & Cached Navigation Routes
CREATE TABLE IF NOT EXISTS routes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    origin_name VARCHAR(255),
    destination_name VARCHAR(255),
    origin_geom GEOGRAPHY(POINT, 4326) NOT NULL,
    destination_geom GEOGRAPHY(POINT, 4326) NOT NULL,
    profile VARCHAR(30) NOT NULL CHECK (profile IN ('driving', 'walking', 'cycling', 'emergency')),
    distance_m NUMERIC(12,2) NOT NULL,
    duration_s NUMERIC(12,2) NOT NULL,
    route_geom GEOGRAPHY(LINESTRING, 4326) NOT NULL,
    ai_recommendation_reason TEXT,
    routing_engine VARCHAR(50) NOT NULL DEFAULT 'OSRM',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_routes_geom ON routes USING GIST (route_geom);

-- 6. Traffic Observations & Simulated / Predicted Congestion
CREATE TABLE IF NOT EXISTS traffic_segments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    road_id UUID REFERENCES roads(id) ON DELETE CASCADE,
    segment_name VARCHAR(255) NOT NULL,
    geom GEOGRAPHY(LINESTRING, 4326) NOT NULL,
    congestion_index NUMERIC(4,3) NOT NULL CHECK (congestion_index >= 0 AND congestion_index <= 1),
    average_speed_kmh NUMERIC(6,2) NOT NULL,
    vehicle_density_per_km INTEGER,
    data_status VARCHAR(30) NOT NULL DEFAULT 'simulated' CHECK (data_status IN ('live', 'historical', 'predicted', 'simulated')),
    model_name VARCHAR(80),
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_traffic_geom ON traffic_segments USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_traffic_recorded_at ON traffic_segments (recorded_at DESC);

-- 7. Environmental & Weather Snapshots
CREATE TABLE IF NOT EXISTS weather_observations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    city VARCHAR(120) NOT NULL,
    geom GEOGRAPHY(POINT, 4326) NOT NULL,
    temperature_c NUMERIC(5,2),
    apparent_temperature_c NUMERIC(5,2),
    rainfall_mm NUMERIC(6,2),
    wind_speed_kmh NUMERIC(6,2),
    humidity_pct NUMERIC(5,2),
    aqi_us INTEGER,
    pm2_5 NUMERIC(7,2),
    pm10 NUMERIC(7,2),
    data_source VARCHAR(80) NOT NULL DEFAULT 'Open-Meteo',
    data_status VARCHAR(30) NOT NULL DEFAULT 'live',
    observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_weather_geom ON weather_observations USING GIST (geom);

-- 8. Infrastructure Assets (Bridges, Power, Water, Transit, Universities)
CREATE TABLE IF NOT EXISTS infrastructure (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    asset_type VARCHAR(80) NOT NULL,
    condition_status VARCHAR(40) NOT NULL DEFAULT 'unverified',
    geom GEOGRAPHY(POINT, 4326) NOT NULL,
    details JSONB DEFAULT '{}'::jsonb,
    data_source VARCHAR(100) NOT NULL DEFAULT 'OpenStreetMap',
    last_verified_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_infrastructure_geom ON infrastructure USING GIST (geom);

-- 9. Hospitals, Schools & Emergency Facilities
CREATE TABLE IF NOT EXISTS hospitals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    facility_type VARCHAR(60) NOT NULL DEFAULT 'hospital',
    emergency_capable BOOLEAN NOT NULL DEFAULT TRUE,
    phone VARCHAR(50),
    geom GEOGRAPHY(POINT, 4326) NOT NULL,
    address TEXT,
    data_source VARCHAR(80) NOT NULL DEFAULT 'OpenStreetMap'
);
CREATE INDEX IF NOT EXISTS idx_hospitals_geom ON hospitals USING GIST (geom);

CREATE TABLE IF NOT EXISTS schools (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    institution_type VARCHAR(60) NOT NULL DEFAULT 'school',
    geom GEOGRAPHY(POINT, 4326) NOT NULL,
    address TEXT,
    data_source VARCHAR(80) NOT NULL DEFAULT 'OpenStreetMap'
);
CREATE INDEX IF NOT EXISTS idx_schools_geom ON schools USING GIST (geom);

-- 10. Active Incidents & Hazards
CREATE TABLE IF NOT EXISTS incidents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title VARCHAR(200) NOT NULL,
    incident_type VARCHAR(60) NOT NULL,
    severity VARCHAR(20) NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    geom GEOGRAPHY(POINT, 4326) NOT NULL,
    description TEXT,
    is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'resolved', 'monitoring')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_incidents_geom ON incidents USING GIST (geom);

-- 11. Citizen Reports & Admin Verification Workflow
CREATE TABLE IF NOT EXISTS citizen_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    reporter_name VARCHAR(120),
    category VARCHAR(60) NOT NULL CHECK (category IN ('pothole', 'accident', 'road_closure', 'waterlogging', 'construction', 'damaged_infrastructure', 'other')),
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    photo_url TEXT,
    geom GEOGRAPHY(POINT, 4326) NOT NULL,
    address TEXT,
    status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'under_review', 'verified', 'rejected', 'resolved')),
    admin_notes TEXT,
    verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reports_geom ON citizen_reports USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_reports_status ON citizen_reports (status);

-- 12. Digital Twin Simulations
CREATE TABLE IF NOT EXISTS simulations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    scenario_type VARCHAR(60) NOT NULL CHECK (scenario_type IN ('road_closure', 'traffic_increase', 'heavy_rainfall', 'infrastructure_development')),
    name VARCHAR(200) NOT NULL,
    parameters JSONB NOT NULL,
    baseline_metrics JSONB NOT NULL,
    simulated_metrics JSONB NOT NULL,
    affected_geojson JSONB,
    is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Historical Geographical & Environmental Records
CREATE TABLE IF NOT EXISTS historical_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    city VARCHAR(120) NOT NULL,
    record_year INTEGER NOT NULL,
    category VARCHAR(80) NOT NULL,
    title VARCHAR(255) NOT NULL,
    summary TEXT NOT NULL,
    metrics JSONB DEFAULT '{}'::jsonb,
    data_source VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
