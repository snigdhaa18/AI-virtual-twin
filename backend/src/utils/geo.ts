export interface LatLon {
  lat: number;
  lon: number;
}

const EARTH_RADIUS_M = 6371000;

export function haversineDistanceMeters(a: LatLon, b: LatLon): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;

  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pointToSegmentDistanceMeters(p: LatLon, a: LatLon, b: LatLon): number {
  const latScale = 111320;
  const lonScale = 111320 * Math.cos((p.lat * Math.PI) / 180);

  const px = (p.lon - a.lon) * lonScale;
  const py = (p.lat - a.lat) * latScale;
  const bx = (b.lon - a.lon) * lonScale;
  const by = (b.lat - a.lat) * latScale;

  const lenSq = bx * bx + by * by;
  if (lenSq === 0) return Math.hypot(px, py);

  const t = Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
  const projX = t * bx;
  const projY = t * by;
  return Math.hypot(px - projX, py - projY);
}

export function routePassesNearPoint(
  coordinates: [number, number][],
  target: LatLon,
  thresholdMeters = 120
): boolean {
  for (let i = 0; i < coordinates.length - 1; i++) {
    const [lonA, latA] = coordinates[i];
    const [lonB, latB] = coordinates[i + 1];
    const dist = pointToSegmentDistanceMeters(
      target,
      { lat: latA, lon: lonA },
      { lat: latB, lon: lonB }
    );
    if (dist <= thresholdMeters) return true;
  }
  return false;
}

export function isValidCoordinate(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}
