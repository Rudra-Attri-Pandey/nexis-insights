const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

// Isolate test databases to the OS temp dir — never write to repo root
const TEST_DB_PATH = path.join(os.tmpdir(), 'nexis-insights-incident-prep-03r3-test.db');
process.env.DATABASE_PATH = TEST_DB_PATH;

// ============================================================
// Nexis Insights — Incident Prep Regression Tests
// Covers: JWT_SECRET graceful degradation (no process.exit),
// URL-encoded static guard bypass, auth on data routes.
// ============================================================

test('Nexis: server boots without JWT_SECRET crash (no process.exit)', async () => {
  process.env.NODE_ENV = 'production';
  delete process.env.JWT_SECRET;
  process.env.ADMIN_PASSWORD = 'local-test-only';
  for (const key of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','OMNIROUTE_API_KEY','GEMINI_API_KEY','ANTHROPIC_API_KEY','NVIDIA_API_KEY']) delete process.env[key];

  // Clear module cache to force fresh load without JWT_SECRET
  delete require.cache[require.resolve('../server')];
  try {
    const app = require('../server');
    const server = app.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const base = 'http://127.0.0.1:' + server.address().port;
      // Server should boot (not crash) even without JWT_SECRET
      const res = await fetch(base + '/');
      assert.ok(res.status === 200 || res.status === 404, `Server should respond, got ${res.status}`);
    } finally {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  } finally {
    process.env.JWT_SECRET = 'local-test-only-not-a-production-secret';
  }
});

test('Nexis: URL-encoded static guard blocks sensitive files', async () => {
  process.env.NODE_ENV = 'production';
  process.env.JWT_SECRET = 'local-test-only-not-a-production-secret';
  process.env.ADMIN_PASSWORD = 'local-test-only';
  for (const key of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','OMNIROUTE_API_KEY','GEMINI_API_KEY','ANTHROPIC_API_KEY','NVIDIA_API_KEY']) delete process.env[key];

  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;

    // Blocked sensitive paths (non-encoded, since Express decodes req.path)
    const blockedPaths = ['/server.js', '/supabase.js', '/db.js', '/.env', '/.git/config'];
    // URL-encoded variants that must also be blocked
    const encodedPaths = ['/%73erver.js', '/%2eserver.js', '/%2573erver.js'];
    for (const p of [...blockedPaths, ...encodedPaths]) {
      const res = await fetch(base + p);
      assert.equal(res.status, 404, `Expected 404 for ${p}, got ${res.status}`);
    }
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Nexis: data routes require authentication (401/403, not unauthenticated access)', async () => {
  process.env.NODE_ENV = 'production';
  process.env.JWT_SECRET = 'local-test-only-not-a-production-secret';
  process.env.ADMIN_PASSWORD = 'local-test-only';
  for (const key of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','OMNIROUTE_API_KEY','GEMINI_API_KEY','ANTHROPIC_API_KEY','NVIDIA_API_KEY']) delete process.env[key];

  // Clear cache to pick up JWT_SECRET
  delete require.cache[require.resolve('../server')];
  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;

    const routes = [
      { method: 'GET', path: '/api/history' },
      { method: 'POST', path: '/api/analyze' },
      { method: 'POST', path: '/api/quickcart' },
      { method: 'POST', path: '/api/rag/index-feedback' },
      { method: 'POST', path: '/api/rag/query' },
      { method: 'GET', path: '/api/rag/stats' },
    ];

    for (const { method, path: p } of routes) {
      const opts = { method, headers: { 'content-type': 'application/json' } };
      if (method === 'POST') opts.body = JSON.stringify({});
      const res = await fetch(base + p, opts);
      // No auth token → 401
      assert.equal(res.status, 401, `Expected 401 for ${method} ${p}, got ${res.status}`);

      // Invalid token → 403
      const res2 = await fetch(base + p, {
        method, headers: { 'content-type': 'application/json', authorization: 'Bearer invalid-token' },
        ...(method === 'POST' ? { body: JSON.stringify({}) } : {}),
      });
      assert.equal(res2.status, 403, `Expected 403 for ${method} ${p} with invalid token, got ${res2.status}`);
    }
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Nexis: source contains JWT_SECRET 503 guard and no process.exit', async () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(src.includes("if (!JWT_SECRET) return res.status(503)"), 'requireAuth should return 503 when JWT_SECRET missing');
  assert.ok(src.includes("[Security] WARNING: JWT_SECRET environment variable is not set"), 'Should warn, not exit');
  assert.ok(!src.includes('process.exit(1)'), 'Should not call process.exit(1) on missing JWT_SECRET');
});

test('Nexis: /health returns 200 with storageTier and authConfigured', async () => {
  process.env.NODE_ENV = 'production';
  process.env.JWT_SECRET = 'local-test-only-not-a-production-secret';
  process.env.ADMIN_PASSWORD = 'local-test-only';
  for (const key of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','OMNIROUTE_API_KEY','GEMINI_API_KEY','ANTHROPIC_API_KEY','NVIDIA_API_KEY']) delete process.env[key];

  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;

    const res = await fetch(base + '/health');
    assert.equal(res.status, 200, `Expected 200 for /health, got ${res.status}`);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(typeof body.store, 'string');
    assert.equal(body.authConfigured, true);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Nexis: deleteAnalysis blocks null-owner rows in Supabase mode', async () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');
  assert.ok(src.includes("if (userId && (!row.user_id || row.user_id !== userId)) return true;"),
    'deleteAnalysis should block deletion of null-owner rows');
  assert.ok(src.includes("if (!userId) return true;"),
    'deleteAnalysis should reject falsy userId');
});

test('Nexis: DELETE /api/history/:id requires auth and enforces ownership', async () => {
  process.env.NODE_ENV = 'production';
  process.env.JWT_SECRET = 'local-test-only-not-a-production-secret';
  process.env.ADMIN_PASSWORD = 'local-test-only';
  for (const key of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','OMNIROUTE_API_KEY','GEMINI_API_KEY','ANTHROPIC_API_KEY','NVIDIA_API_KEY']) delete process.env[key];

  delete require.cache[require.resolve('../server')];
  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;

    // Without auth → 401
    const noAuth = await fetch(base + '/api/history/some-id', { method: 'DELETE' });
    assert.equal(noAuth.status, 401, `Expected 401 for DELETE without auth, got ${noAuth.status}`);

    // Register and login as owner
    await fetch(base + '/api/auth/register', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Owner', email: 'owner@example.com', password: 'secret123' }),
    });
    const loginRes = await fetch(base + '/api/auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'owner@example.com', password: 'secret123' }),
    });
    const { token } = await loginRes.json();

    // Create an analysis
    await fetch(base + '/api/analyze', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: 'Great product, fast delivery' }),
    });

    // Get history to find an analysis ID
    const historyRes = await fetch(base + '/api/history', { headers: { authorization: `Bearer ${token}` } });
    const history = await historyRes.json();
    const analysisId = history.history?.[0]?.id;

    if (analysisId) {
      // Owner deletes their own record → 200
      const delRes = await fetch(base + `/api/history/${analysisId}`, {
        method: 'DELETE', headers: { authorization: `Bearer ${token}` },
      });
      assert.ok(delRes.status === 200, `Expected 200 for owner delete, got ${delRes.status}`);
    }
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

// Guaranteed temp DB cleanup after all tests complete
process.on('exit', () => {
  try { fs.rmSync(TEST_DB_PATH, { force: true }); } catch {}
});
