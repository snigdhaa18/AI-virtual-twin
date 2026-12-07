-- ============================================================================
-- Seed Reference Locations & Baseline Records for Greater Noida, India
-- Coordinates represent real-world geographical landmarks in Greater Noida.
-- ============================================================================

INSERT INTO locations (name, category, city, state, country, address, geom, data_source, provenance_status)
VALUES
  ('Pari Chowk', 'landmark', 'Greater Noida', 'Uttar Pradesh', 'India', 'Pari Chowk, Greater Noida, UP 201310', ST_SetSRID(ST_MakePoint(77.5165, 28.4652), 4326)::geography, 'OpenStreetMap', 'verified'),
  ('Knowledge Park II Metro Station', 'transit', 'Greater Noida', 'Uttar Pradesh', 'India', 'Knowledge Park II, Greater Noida, UP 201310', ST_SetSRID(ST_MakePoint(77.4986, 28.4631), 4326)::geography, 'OpenStreetMap', 'verified'),
  ('Galgotias University', 'university', 'Greater Noida', 'Uttar Pradesh', 'India', 'Plot No. 2, Sector 17-A, Yamuna Expressway, Greater Noida, UP 203201', ST_SetSRID(ST_MakePoint(77.5409, 28.3669), 4326)::geography, 'OpenStreetMap', 'verified'),
  ('Sharda University', 'university', 'Greater Noida', 'Uttar Pradesh', 'India', 'Plot No. 32-34, Knowledge Park III, Greater Noida, UP 201310', ST_SetSRID(ST_MakePoint(77.4846, 28.4728), 4326)::geography, 'OpenStreetMap', 'verified'),
  ('India Expo Centre & Mart', 'commercial', 'Greater Noida', 'Uttar Pradesh', 'India', 'Plot No. 25,27,28,29, Knowledge Park II, Greater Noida, UP 201306', ST_SetSRID(ST_MakePoint(77.5015, 28.4606), 4326)::geography, 'OpenStreetMap', 'verified'),
  ('Yatharth Super Speciality Hospital', 'hospital', 'Greater Noida', 'Uttar Pradesh', 'India', 'Omega I, Greater Noida, UP 201308', ST_SetSRID(ST_MakePoint(77.5256, 28.4628), 4326)::geography, 'OpenStreetMap', 'verified'),
  ('Surajpur Bird Sanctuary & Wetland', 'environment', 'Greater Noida', 'Uttar Pradesh', 'India', 'Surajpur, Greater Noida, UP 201306', ST_SetSRID(ST_MakePoint(77.4938, 28.5150), 4326)::geography, 'OpenStreetMap', 'verified')
ON CONFLICT DO NOTHING;

INSERT INTO historical_records (city, record_year, category, title, summary, metrics, data_source)
VALUES
  ('Greater Noida', 2012, 'infrastructure', 'Yamuna Expressway Commissioning', '165 km access-controlled expressway linking Greater Noida (Pari Chowk) to Agra opened in August 2012, catalyzing corridor urbanization.', '{"corridor_length_km": 165, "lanes": 6}'::jsonb, 'Public Infrastructure Archive'),
  ('Greater Noida', 2019, 'transit', 'NMRC Aqua Line Opening', 'Noida Metro Aqua Line (29.7 km, 21 stations) inaugurated January 2019 connecting Noida Sector 51 to Depot Station, Greater Noida.', '{"stations": 21, "length_km": 29.7}'::jsonb, 'NMRC Public Records'),
  ('Greater Noida', 2024, 'urban_growth', 'Noida International Airport Corridor Development', 'Regional logistics, arterial road widening, and Jewar-Greater Noida multimodal growth recorded across public planning releases.', '{"region": "YEIDA / Greater Noida"}'::jsonb, 'Public GIS & Urban Planning Records')
ON CONFLICT DO NOTHING;
