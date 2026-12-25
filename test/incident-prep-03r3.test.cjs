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
    const blockedPaths = ['/server.js', '/supabase.js', '/db.js', '/firebase-auth.js', '/firebase-token.js', '/account-schema.sql', '/FIREBASE-AUTH-ROLLOUT.md', '/.env', '/.git/config'];
    const encodedPaths = [
      '/%73erver.js',
      '/%2eserver.js',
      '/%2573erver.js',
      '/%66irebase-auth.js',
      '/%2566irebase-token.js',
      '/%41ccount-schema.sql',
      '/agents.md',
      '/%41GENTS.md',
      '/%74est/api.test.cjs',
      '/%64ocs/JOURNAL.md',
      '/%76ercel.json',
      '/figma-sds/App.tsx',
    ];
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

test('Nexis: deleteAnalysis blocks null-owner rows, cross-user, and falsy userId in Supabase mode', async () => {
  const sb = require('../supabase');
  const origCfg = sb.sbConfigured;
  const origGet = sb.sbGet;
  const origDel = sb.sbDelete;
  const deletedIds = [];
  const sbRows = {
    'sb-alice': { id: 'sb-alice', user_id: 'uid-alice' },
    'sb-bob': { id: 'sb-bob', user_id: 'uid-bob' },
    'sb-null': { id: 'sb-null', user_id: null },
  };
  try {
    sb.sbConfigured = () => true;
    sb.sbGet = async (_t, id) => sbRows[id] || null;
    sb.sbDelete = async (_t, id) => { deletedIds.push(id); return true; };
    delete require.cache[require.resolve('../db')];
    const dbSb = require('../db');
    assert.equal(await dbSb.deleteAnalysis('sb-alice', null), false);
    assert.equal(await dbSb.deleteAnalysis('sb-alice', ''), false);
    assert.equal(await dbSb.deleteAnalysis('sb-bob', 'uid-alice'), false);
    assert.equal(await dbSb.deleteAnalysis('sb-null', 'uid-alice'), false);
    assert.equal(await dbSb.deleteAnalysis('missing', 'uid-alice'), false);
    assert.equal(await dbSb.deleteAnalysis('sb-alice', 'uid-alice'), true);
    assert.deepEqual(deletedIds, ['sb-alice']);
  } finally {
    sb.sbConfigured = origCfg;
    sb.sbGet = origGet;
    sb.sbDelete = origDel;
    delete require.cache[require.resolve('../db')];
  }
});

test('Nexis: DELETE /api/history/:id requires auth and enforces ownership deterministically', async () => {
  process.env.NODE_ENV = 'production';
  process.env.JWT_SECRET = 'local-test-only-not-a-production-secret';
  process.env.ADMIN_PASSWORD = 'local-test-only';
  for (const key of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','OMNIROUTE_API_KEY','GEMINI_API_KEY','ANTHROPIC_API_KEY','NVIDIA_API_KEY']) delete process.env[key];

  delete require.cache[require.resolve('../server')];
  delete require.cache[require.resolve('../db')];
  const app = require('../server');
  const db = require('../db');
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;

    const noAuth = await fetch(base + '/api/history/some-id', { method: 'DELETE' });
    assert.equal(noAuth.status, 401);

    const aliceReg = await fetch(base + '/api/auth/register', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Alice', email: 'alice-del@example.com', password: 'secret123' }),
    });
    assert.equal(aliceReg.status, 200);
    const { token: aliceToken, user: aliceUser } = await aliceReg.json();

    const bobReg = await fetch(base + '/api/auth/register', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Bob', email: 'bob-del@example.com', password: 'secret123' }),
    });
    assert.equal(bobReg.status, 200);
    const { token: bobToken, user: bobUser } = await bobReg.json();

    // Seed records directly (AI key unset → /api/analyze returns 503)
    const aliceRec = await db.saveAnalysis(aliceUser.id, 'Alice feedback', { executive_summary: 'Alice' });
    const bobRec = await db.saveAnalysis(bobUser.id, 'Bob feedback', { executive_summary: 'Bob' });
    const nullRec = await db.saveAnalysis(null, 'Orphan feedback', { executive_summary: 'Orphan' });

    const delCross = await fetch(base + `/api/history/${bobRec.id}`, {
      method: 'DELETE', headers: { authorization: `Bearer ${aliceToken}` },
    });
    assert.equal(delCross.status, 404);

    const delNull = await fetch(base + `/api/history/${nullRec.id}`, {
      method: 'DELETE', headers: { authorization: `Bearer ${aliceToken}` },
    });
    assert.equal(delNull.status, 404);

    const delMissing = await fetch(base + '/api/history/does-not-exist-id', {
      method: 'DELETE', headers: { authorization: `Bearer ${aliceToken}` },
    });
    assert.equal(delMissing.status, 404);

    const allRows = await db.getUserHistory(null);
    assert.ok(allRows.some(r => r.id === bobRec.id), 'Bob record must remain after rejected cross-delete');
    assert.ok(allRows.some(r => r.id === nullRec.id), 'Null-owner record must remain after rejected delete');

    const delOwn = await fetch(base + `/api/history/${aliceRec.id}`, {
      method: 'DELETE', headers: { authorization: `Bearer ${aliceToken}` },
    });
    assert.equal(delOwn.status, 200);

    const delBob = await fetch(base + `/api/history/${bobRec.id}`, {
      method: 'DELETE', headers: { authorization: `Bearer ${bobToken}` },
    });
    assert.equal(delBob.status, 200);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

// Guaranteed temp DB cleanup after all tests complete
test('Nexis: dependency-free HTML metadata extraction works (no cheerio/parse5/css-what)', async () => {
  const { extractTitle, extractFirstTag, extractMetaContent, extractJsonLd, getBodyText, removeElements } = require('../html-meta');
  const html = [
    '<html><head>',
    '<title>Test Product</title>',
    '<meta property="og:price:amount" content="1999">',
    '<script type="application/ld+json">{"@type":"Product","name":"Widget Pro","brand":{"name":"Acme"},"offers":{"price":1999,"priceCurrency":"INR"}}</script>',
    '</head><body><h1>Widget Pro</h1><p>Surrogate \uDC00\uD800\uDC01\uD83D ok</p></body></html>',
  ].join('');

  assert.equal(extractTitle(html), 'Test Product');
  assert.equal(extractFirstTag(html, 'h1'), 'Widget Pro');
  assert.equal(extractMetaContent(html, 'property', 'og:price:amount'), '1999');
  assert.equal(JSON.parse(extractJsonLd(html)).brand.name, 'Acme');
  assert.ok(getBodyText(html).includes('Surrogate'));

  // Surrogate pairs do not crash the dependency-free parser (GHSA-wp8c-jm64-5g84 fix)
  const malformed = '<div>' + '\uDC00'.repeat(100) + '\uD800'.repeat(100) + '<span>ok</span></div>';
  const bodyText = getBodyText(malformed);
  assert.ok(bodyText.includes('ok'), 'Body text should contain span content');
  assert.ok(bodyText.length > 0, 'Parser should not crash on malformed surrogates');

  // Element removal works
  const cleaned = removeElements('<script>bad</script><p>keep</p><style>css</style>', ['script', 'style']);
  assert.ok(cleaned.includes('keep'));
  assert.ok(!cleaned.includes('script'));
  assert.ok(!cleaned.includes('style'));
});

test('Nexis: runtime startup returns healthy /health and graceful /auth endpoints', async () => {
  process.env.NODE_ENV = 'production';
  process.env.JWT_SECRET = 'local-test-only-not-a-production-secret';
  process.env.ADMIN_PASSWORD = 'local-test-only';
  // No Firebase configured → auth endpoints degrade gracefully
  for (const key of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','OMNIROUTE_API_KEY','GEMINI_API_KEY','ANTHROPIC_API_KEY','NVIDIA_API_KEY','APP_AUTH_MODE','FIREBASE_WEB_API_KEY','FIREBASE_WEB_APP_ID','APP_AUTH_ORIGIN']) delete process.env[key];

  // Clear cache to force fresh load
  delete require.cache[require.resolve('../server')];
  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;

    // /health returns 200
    const health = await fetch(base + '/health');
    assert.equal(health.status, 200, `Expected 200 for /health, got ${health.status}`);
    const healthBody = await health.json();
    assert.equal(healthBody.ok, true);
    assert.ok(typeof healthBody.store === 'string');
    assert.ok(typeof healthBody.authConfigured === 'boolean');

    // /auth/login does not crash (404 when Firebase disabled, 503 when enabled but unconfigured)
    const login = await fetch(base + '/auth/login');
    assert.ok(login.status === 404 || login.status === 503, `Expected 404/503 for /auth/login without Firebase config, got ${login.status}`);

    // /auth/session returns 200 with disabled mode when Firebase not configured (graceful, not 500)
    const session = await fetch(base + '/auth/session');
    assert.equal(session.status, 200, `Expected 200 for /auth/session without Firebase config, got ${session.status}`);
    const sessionBody = await session.json();
    assert.equal(sessionBody.mode, 'disabled');

    // Firebase auth config endpoint does not crash (404 when disabled, 503 when enabled but unconfigured)
    const config = await fetch(base + '/auth/firebase/config');
    assert.ok(config.status === 404 || config.status === 503, `Expected 404/503 for /auth/firebase/config without config, got ${config.status}`);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

process.on('exit', () => {
  try { fs.rmSync(TEST_DB_PATH, { force: true }); } catch {}
});
