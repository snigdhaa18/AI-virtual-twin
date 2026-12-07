import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../dist/server.js';

let server;
let baseUrl;

test.before(async () => {
  const { server: httpServer } = await createApp();
  server = httpServer;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET /api/health returns ok and sqlite mode', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.dbMode, 'sqlite');
});

test('Authentication flow: demo login, citizen report submission, and admin verification', async () => {
  // Citizen login
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'citizen@aivirtualtwin.local', password: 'Citizen@123' }),
  });
  assert.equal(loginRes.status, 200);
  const { token: citizenToken, user } = await loginRes.json();
  assert.equal(user.role, 'citizen');

  // Unauthenticated report rejected
  const unauthRes = await fetch(`${baseUrl}/api/reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      category: 'pothole',
      title: 'Test Pothole',
      description: 'Test description',
      lat: 28.4652,
      lon: 77.5165,
    }),
  });
  assert.equal(unauthRes.status, 401);

  // Authenticated report creation
  const createRes = await fetch(`${baseUrl}/api/reports`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${citizenToken}`,
    },
    body: JSON.stringify({
      category: 'pothole',
      title: 'Pari Chowk Service Lane Pothole',
      description: 'Deep surface depression near service lane entry.',
      lat: 28.4652,
      lon: 77.5165,
    }),
  });
  assert.equal(createRes.status, 201);
  const { report } = await createRes.json();
  assert.equal(report.status, 'pending');

  // Citizen cannot verify reports
  const forbiddenVerify = await fetch(`${baseUrl}/api/reports/${report.id}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${citizenToken}`,
    },
    body: JSON.stringify({ status: 'verified' }),
  });
  assert.equal(forbiddenVerify.status, 403);

  // Admin login and verify report
  const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@aivirtualtwin.local', password: 'Admin@123' }),
  });
  const { token: adminToken } = await adminLogin.json();

  const verifyRes = await fetch(`${baseUrl}/api/reports/${report.id}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ status: 'verified', adminNotes: 'Verified by field team' }),
  });
  assert.equal(verifyRes.status, 200);
  const verifiedBody = await verifyRes.json();
  assert.equal(verifiedBody.report.status, 'verified');
});

test('Traffic & Simulations (Traffic Increase, Heavy Rainfall, Proposed Infrastructure)', async () => {
  const tRes = await fetch(`${baseUrl}/api/traffic?hour=9&multiplier=1.2`);
  assert.equal(tRes.status, 200);
  const tBody = await tRes.json();
  assert.equal(tBody.dataStatus, 'simulated');
  assert.ok(tBody.corridors.length >= 5);

  // Traffic Increase simulation
  const simTraffic = await fetch(`${baseUrl}/api/simulations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenarioType: 'traffic_increase', increasePct: 50, hourOfDay: 18 }),
  });
  assert.equal(simTraffic.status, 201);
  const simTBody = await simTraffic.json();
  assert.equal(simTBody.isSimulated, true);
  assert.ok(simTBody.simulatedMetrics.avgCongestionIndex >= simTBody.baselineMetrics.avgCongestionIndex);

  // Heavy Rainfall simulation
  const simRain = await fetch(`${baseUrl}/api/simulations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenarioType: 'heavy_rainfall', rainfallMmPerHour: 110 }),
  });
  assert.equal(simRain.status, 201);
  const simRBody = await simRain.json();
  assert.equal(simRBody.simulatedMetrics.riskLevel, 'critical');
  assert.ok(simRBody.floodRiskZones.length >= 1);

  // Proposed Infrastructure simulation
  const simInfra = await fetch(`${baseUrl}/api/simulations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      scenarioType: 'infrastructure_development',
      name: 'Knowledge Park Flyover',
      assetType: 'proposed_road',
      coordinates: [
        [77.495, 28.462],
        [77.515, 28.466],
      ],
    }),
  });
  assert.equal(simInfra.status, 201);
  const simIBody = await simInfra.json();
  assert.equal(simIBody.simulatedMetrics.clearlyMarkedAsProposed, true);
});

test('Location search & history endpoints respond properly', async () => {
  const sRes = await fetch(`${baseUrl}/api/locations/search?q=Galgotias%20University`);
  assert.equal(sRes.status, 200);
  const sBody = await sRes.json();
  assert.ok(Array.isArray(sBody.results));
  assert.ok(sBody.results.length >= 1);

  const hRes = await fetch(`${baseUrl}/api/locations/history`);
  assert.equal(hRes.status, 200);
  const hBody = await hRes.json();
  assert.ok(hBody.anchors.length >= 8);
});
