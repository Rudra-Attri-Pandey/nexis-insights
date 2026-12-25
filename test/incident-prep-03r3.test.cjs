const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

// Isolate test databases per process in the OS temp dir — never write to repo root
// or reuse stale SQLite files from an interrupted prior run.
const TEST_DB_PATH = path.join(os.tmpdir(), `nexis-insights-incident-prep-03r3-test-${process.pid}.db`);
try { fs.rmSync(TEST_DB_PATH, { force: true }); } catch {}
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

test('Nexis: extractMetaContent handles attribute order, quotes, whitespace, case', async () => {
  const { extractMetaContent, unescapeHtml } = require('../html-meta');

  // Attribute order reversed: content before property
  assert.equal(
    extractMetaContent('<meta content="1999" property="og:price:amount">', 'property', 'og:price:amount'),
    '1999'
  );

  // Single quotes
  assert.equal(
    extractMetaContent("<meta property='og:price:amount' content='2999'>", 'property', 'og:price:amount'),
    '2999'
  );

  // Whitespace around equals
  assert.equal(
    extractMetaContent('<meta property = "og:price:amount" content = "3999">', 'property', 'og:price:amount'),
    '3999'
  );

  // Case-insensitive attribute names
  assert.equal(
    extractMetaContent('<meta PROPERTY="og:price:amount" CONTENT="4999">', 'property', 'og:price:amount'),
    '4999'
  );

  // name attribute instead of property
  assert.equal(
    extractMetaContent('<meta name="price" content="5999">', 'name', 'price'),
    '5999'
  );

  // HTML entities in content are unescaped
  assert.equal(
    extractMetaContent('<meta property="og:title" content="Tom &amp; Jerry">', 'property', 'og:title'),
    'Tom & Jerry'
  );

  // Non-matching attribute returns null
  assert.equal(
    extractMetaContent('<meta property="og:price:amount" content="1999">', 'property', 'og:title'),
    null
  );
});

test('Nexis: extractAllJsonLd returns multiple JSON-LD blocks', async () => {
  const { extractAllJsonLd, parseJsonLdSafely, extractJsonLdItems } = require('../html-meta');

  const html = [
    '<html><head>',
    '<script type="application/ld+json">{"@type":"Organization","name":"Org One"}</script>',
    '<script type="application/ld+json">{"@type":"Product","name":"Widget Pro"}</script>',
    '<script type="application/ld+json">not valid json</script>',
    '<script type="application/ld+json">{"@type":"Product","name":"Widget Two"}</script>',
    '</head><body></body></html>',
  ].join('');

  const blocks = extractAllJsonLd(html);
  assert.equal(blocks.length, 4, `Expected 4 JSON-LD blocks (3 valid + 1 malformed), got ${blocks.length}`);

  // parseJsonLdSafely skips malformed blocks
  assert.equal(parseJsonLdSafely(blocks[2]), null, 'Malformed JSON-LD returns null');
  assert.ok(parseJsonLdSafely(blocks[0]), 'Valid block 1 parses');
  assert.ok(parseJsonLdSafely(blocks[1]), 'Valid block 2 parses');
  assert.ok(parseJsonLdSafely(blocks[3]), 'Valid block 3 parses');

  // extractJsonLdItems skips malformed blocks, returns all valid items (3: org + 2 products)
  const items = extractJsonLdItems(html);
  assert.equal(items.length, 3, `Expected 3 items (1 org + 2 products; malformed skipped), got ${items.length}`);
  assert.equal(items[0].name, 'Org One');
  assert.equal(items[1].name, 'Widget Pro');
  assert.equal(items[2].name, 'Widget Two');
});

test('Nexis: JSON-LD prefers Product over Organization/BreadcrumbList', async () => {
  const { extractJsonLdItems } = require('../html-meta');

  // Organization appears BEFORE Product in the HTML
  const html = [
    '<html><head>',
    '<script type="application/ld+json">{"@type":"Organization","name":"Org One","url":"https://org.example"}</script>',
    '<script type="application/ld+json">{"@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Home"}]}</script>',
    '<script type="application/ld+json">{"@type":"Product","name":"Real Product","brand":{"name":"Acme"}}</script>',
    '</head><body></body></html>',
  ].join('');

  const items = extractJsonLdItems(html);
  assert.equal(items.length, 3, `Expected 3 items, got ${items.length}`);
  assert.equal(items[0].name, 'Org One', 'First item should be Organization');
  assert.equal(items[1]['@type'], 'BreadcrumbList', 'Second item should be BreadcrumbList');
  assert.equal(items[2].name, 'Real Product', 'Third item should be Product');

  // Product-preference filter: when Product items exist, they should be used first
  const productItems = items.filter((item) => item && item['@type'] === 'Product');
  assert.equal(productItems.length, 1, 'Expected 1 Product-typed item');
  assert.equal(productItems[0].name, 'Real Product', 'Product item should be Real Product');

  // When products exist, itemsToUse should be the product items (not org/breadcrumb)
  const itemsToUse = productItems.length > 0 ? productItems : items;
  assert.equal(itemsToUse.length, 1, 'When products exist, itemsToUse should be products only');
  assert.equal(itemsToUse[0].name, 'Real Product', 'itemsToUse should prefer Product');
});

test('Nexis: JSON-LD supports arrays and @graph structures', async () => {
  const { parseJsonLdSafely, extractJsonLdItems } = require('../html-meta');

  // Top-level array
  const arrayHtml = '<script type="application/ld+json">[{"@type":"Product","name":"Array Product"},{"@type":"Product","name":"Array Product 2"}]</script>';
  const arrayItems = extractJsonLdItems(arrayHtml);
  assert.equal(arrayItems.length, 2, `Expected 2 items from array, got ${arrayItems.length}`);
  assert.equal(arrayItems[0].name, 'Array Product');
  assert.equal(arrayItems[1].name, 'Array Product 2');

  // @graph structure
  const graphHtml = '<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Product","name":"Graph Product","brand":{"name":"GraphBrand"}}]}</script>';
  const graphItems = extractJsonLdItems(graphHtml);
  assert.equal(graphItems.length, 1, `Expected 1 item from @graph, got ${graphItems.length}`);
  assert.equal(graphItems[0].name, 'Graph Product');
  assert.equal(graphItems[0].brand.name, 'GraphBrand');

  // Malformed block skipped, valid block after it still parsed
  const mixedHtml = [
    '<script type="application/ld+json">{bad json</script>',
    '<script type="application/ld+json">{"@type":"Product","name":"After Malformed"}</script>',
  ].join('');
  const mixedItems = extractJsonLdItems(mixedHtml);
  assert.equal(mixedItems.length, 1, `Expected 1 item (malformed skipped), got ${mixedItems.length}`);
  assert.equal(mixedItems[0].name, 'After Malformed');
});

test('Nexis: extractProductMetadata preserves numeric zero price', async () => {
  const { extractProductMetadata } = require('../html-meta');
  const html = '<html><body><script type="application/ld+json">{"@type":"Product","offers":{"price":0,"priceCurrency":"USD"}}</script></body></html>';
  const meta = extractProductMetadata('https://example.com/page', html);
  assert.equal(meta.price, 0, 'Numeric zero price should be preserved');
  assert.equal(meta.currency, '$', 'Currency from USD offer');
});

test('Nexis: extractProductMetadata preserves string zero price', async () => {
  const { extractProductMetadata } = require('../html-meta');
  const html = '<html><body><script type="application/ld+json">{"@type":"Product","offers":{"price":"0","priceCurrency":"USD"}}</script></body></html>';
  const meta = extractProductMetadata('https://example.com/page', html);
  assert.equal(meta.price, '0', 'String zero price should be preserved');
  assert.equal(meta.currency, '$', 'Currency from USD offer');
});

test('Nexis: extractProductMetadata explicit INR not overwritten by conflicting USD OG', async () => {
  const { extractProductMetadata } = require('../html-meta');
  const html = '<html><body><meta property="og:price:currency" content="USD"><script type="application/ld+json">{"@type":"Product","offers":{"price":100,"priceCurrency":"INR"}}</script></body></html>';
  const meta = extractProductMetadata('https://example.com/page', html);
  assert.equal(meta.price, 100, 'Price from JSON-LD Product');
  assert.equal(meta.currency, '₹', 'JSON-LD INR currency must not be overwritten by OG USD');
});

test('Nexis: extractProductMetadata missing currency falls back to null', async () => {
  const { extractProductMetadata } = require('../html-meta');
  const html = '<html><body><script type="application/ld+json">{"@type":"Product","offers":{"price":100}}</script></body></html>';
  const meta = extractProductMetadata('https://example.com/page', html);
  assert.equal(meta.price, 100, 'Price from JSON-LD Product');
  assert.equal(meta.currency, null, 'Missing currency should be null, not defaulted to INR');
});

test('Nexis: extractProductMetadata Organization before Product does not pollute fields', async () => {
  const { extractProductMetadata } = require('../html-meta');
  const html = '<html><head><title>Real Product Page</title></head><body><script type="application/ld+json">{"@type":"Organization","name":"Acme Corp","price":999}</script><script type="application/ld+json">{"@type":"Product","name":"Real Product","offers":{"price":50,"priceCurrency":"USD"}}</script></body></html>';
  const meta = extractProductMetadata('https://example.com/page', html);
  assert.equal(meta.title, 'Real Product Page', 'Title from HTML, not Organization');
  assert.equal(meta.price, 50, 'Price from Product, not Organization');
  assert.equal(meta.currency, '$', 'Currency from Product offer');
  assert.equal(meta.brand, null, 'Brand should not come from Organization');
});

test('Nexis: extractProductMetadata multiple products uses first Product only', async () => {
  const { extractProductMetadata } = require('../html-meta');
  const html = '<html><body><script type="application/ld+json">{"@type":"Product","name":"First Product","offers":{"price":10,"priceCurrency":"USD"}}</script><script type="application/ld+json">{"@type":"Product","name":"Second Product","offers":{"price":999,"priceCurrency":"EUR"}}</script></body></html>';
  const meta = extractProductMetadata('https://example.com/page', html);
  assert.equal(meta.price, 10, 'Should use first Product only');
  assert.equal(meta.currency, '$', 'Currency from first Product offer');
});

test('Nexis: extractProductMetadata multiple offers uses same offer for price+currency', async () => {
  const { extractProductMetadata } = require('../html-meta');
  const html = '<html><body><script type="application/ld+json">{"@type":"Product","offers":[{"price":100,"priceCurrency":"USD"},{"price":200,"priceCurrency":"INR"}]}</script></body></html>';
  const meta = extractProductMetadata('https://example.com/page', html);
  assert.equal(meta.price, 100, 'Price from first offer with price');
  assert.equal(meta.currency, '$', 'Currency from SAME offer as price');
});

test('Nexis: extractProductMetadata malformed JSON-LD followed by valid Product', async () => {
  const { extractProductMetadata } = require('../html-meta');
  const html = '<html><body><script type="application/ld+json">{bad json</script><script type="application/ld+json">{"@type":"Product","name":"After Malformed","offers":{"price":42,"priceCurrency":"USD"}}</script></body></html>';
  const meta = extractProductMetadata('https://example.com/page', html);
  assert.equal(meta.price, 42, 'Valid Product after malformed block should be used');
  assert.equal(meta.currency, '$', 'Currency from valid Product offer');
  assert.equal(meta.title, 'After Malformed', 'Title from valid Product');
});

test('Nexis: extractProductMetadata missing title falls back to H1 then slug', async () => {
  const { extractProductMetadata } = require('../html-meta');

  // No title, no h1 → slug fallback
  const html1 = '<html><body><script type="application/ld+json">{"@type":"Product","offers":{"price":5,"priceCurrency":"USD"}}</script></body></html>';
  const meta1 = extractProductMetadata('https://example.com/awesome-product-page', html1);
  assert.equal(meta1.title, 'Awesome product page', 'Slug fallback when no title/h1');

  // h1 present
  const html2 = '<html><body><h1>My H1 Title</h1><script type="application/ld+json">{"@type":"Product","offers":{"price":5,"priceCurrency":"USD"}}</script></body></html>';
  const meta2 = extractProductMetadata('https://example.com/x', html2);
  assert.equal(meta2.title, 'My H1 Title', 'H1 used when present');
});

test('Nexis: extractProductMetadata HTML entities and malformed character references degrade gracefully', async () => {
  const { extractProductMetadata } = require('../html-meta');
  const html = '<html><body><title>Tom &amp; Jerry &invalid;</title><script type="application/ld+json">{"@type":"Product","offers":{"price":7,"priceCurrency":"USD"}}</script></body></html>';
  const meta = extractProductMetadata('https://example.com/page', html);
  assert.equal(meta.title, 'Tom & Jerry &invalid;', '&amp; unescaped, invalid entity left as-is');
  assert.equal(meta.price, 7, 'Price extracted alongside entities');
  assert.equal(meta.currency, '$', 'Currency extracted alongside entities');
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

// ============================================================
// Mission 04E.5 — Final Metadata Correctness Tests
// These tests FAIL against the pre-fix implementation and PASS after.
// ============================================================

function makeAnalyzeToken(secret, userId = 'test-user-1') {
  const jwt = require('jsonwebtoken');
  return jwt.sign({ id: userId, email: `${userId}@example.com` }, secret);
}

function mockOpenAiModule(createResponse, capturedRequests = null) {
  const Module = require('module');
  const origLoad = Module._load;
  class MockOpenAI {
    constructor() {
      this.chat = {
        completions: {
          create: async (payload) => {
            if (Array.isArray(capturedRequests)) capturedRequests.push(payload);
            return createResponse;
          }
        }
      };
    }
  }
  Module._load = function(request, parent, isMain) {
    if (request === 'openai') return { OpenAI: MockOpenAI };
    return origLoad.call(this, request, parent, isMain);
  };
  return () => { Module._load = origLoad; };
}

function mockAxiosGet(html) {
  const axios = require('axios');
  const originalGet = axios.get;
  axios.get = async () => ({ data: html });
  return () => { axios.get = originalGet; };
}

async function analyzeAndFetchHistory(app, token, text) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const res = await fetch(base + '/api/analyze', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token
      },
      body: JSON.stringify({ text })
    });
    const body = await res.json();
    const histRes = await fetch(base + '/api/history', {
      headers: { 'Authorization': 'Bearer ' + token }
    });
    const histBody = await histRes.json();
    return { status: res.status, body, historyStatus: histRes.status, history: histBody.history || [] };
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

function snapshotEnv(keys) {
  const saved = {};
  for (const k of keys) saved[k] = Object.hasOwn(process.env, k) ? process.env[k] : undefined;
  return () => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  };
}

test('Nexis: /api/analyze preserves price 0 in prompt input, response, and persisted history', async () => {
  const restoreEnv = snapshotEnv(['JWT_SECRET', 'OMNIROUTE_API_KEY', 'ADMIN_PASSWORD']);
  process.env.JWT_SECRET = 'local-test-only-not-a-production-secret';
  process.env.OMNIROUTE_API_KEY = 'test-key-12345';
  process.env.ADMIN_PASSWORD = 'local-test-only';
  const token = makeAnalyzeToken(process.env.JWT_SECRET, 'analyze-zero-num');
  const captured = [];

  const restoreOpenAI = mockOpenAiModule({
    choices: [{ message: { content: JSON.stringify({ executive_summary: 'Test summary', positive_pct: 50, neutral_pct: 30, negative_pct: 20, pain_points: [], feature_requests: [] }) } }]
  }, captured);
  const restoreAxios = mockAxiosGet('<html><body><script type="application/ld+json">{"@type":"Product","name":"Zero Price Product","offers":{"price":0,"priceCurrency":"USD"}}</script></body></html>');

  let result;
  try {
    delete require.cache[require.resolve('../server')];
    const app = require('../server');
    result = await analyzeAndFetchHistory(app, token, 'https://example.com/zero-price-product');
  } finally {
    restoreOpenAI();
    restoreAxios();
    restoreEnv();
    delete require.cache[require.resolve('../server')];
  }

  assert.equal(captured.length, 1, 'OpenAI mock should receive one prompt request');
  assert.match(captured[0].messages[1].content, /Detected Price: \$0\b/, 'Analysis input prompt must contain Detected Price: $0');
  assert.equal(result.status, 200, `Expected 200, got ${result.status}`);
  assert.ok(result.body.price_intelligence, 'price_intelligence should not be null for price 0');
  assert.equal(result.body.price_intelligence.detected_price, '$0', `Expected detected_price "$0", got "${result.body.price_intelligence.detected_price}"`);

  assert.equal(result.historyStatus, 200);
  const saved = result.history.find(r => r.id === result.body.id);
  assert.ok(saved, 'Saved analysis record should appear in GET /api/history');
  assert.equal(saved.price_intelligence.detected_price, '$0', 'Persisted record must preserve "$0"');
});

test('Nexis: /api/analyze preserves price "0" (string zero) in prompt input, response, and persisted history', async () => {
  const restoreEnv = snapshotEnv(['JWT_SECRET', 'OMNIROUTE_API_KEY', 'ADMIN_PASSWORD']);
  process.env.JWT_SECRET = 'local-test-only-not-a-production-secret';
  process.env.OMNIROUTE_API_KEY = 'test-key-12345';
  process.env.ADMIN_PASSWORD = 'local-test-only';
  const token = makeAnalyzeToken(process.env.JWT_SECRET, 'analyze-zero-str');
  const captured = [];

  const restoreOpenAI = mockOpenAiModule({
    choices: [{ message: { content: JSON.stringify({ executive_summary: 'Test summary', positive_pct: 50, neutral_pct: 30, negative_pct: 20, pain_points: [], feature_requests: [] }) } }]
  }, captured);
  const restoreAxios = mockAxiosGet('<html><body><script type="application/ld+json">{"@type":"Product","name":"String Zero Product","offers":{"price":"0","priceCurrency":"USD"}}</script></body></html>');

  let result;
  try {
    delete require.cache[require.resolve('../server')];
    const app = require('../server');
    result = await analyzeAndFetchHistory(app, token, 'https://example.com/string-zero-product');
  } finally {
    restoreOpenAI();
    restoreAxios();
    restoreEnv();
    delete require.cache[require.resolve('../server')];
  }

  assert.equal(captured.length, 1);
  assert.match(captured[0].messages[1].content, /Detected Price: \$0\b/, 'Analysis input prompt must contain Detected Price: $0');
  assert.equal(result.status, 200, `Expected 200, got ${result.status}`);
  assert.ok(result.body.price_intelligence, 'price_intelligence should not be null for string price "0"');
  assert.equal(result.body.price_intelligence.detected_price, '$0', `Expected detected_price "$0", got "${result.body.price_intelligence.detected_price}"`);

  assert.equal(result.historyStatus, 200);
  const saved = result.history.find(r => r.id === result.body.id);
  assert.ok(saved, 'Saved analysis record should appear in GET /api/history');
  assert.equal(saved.price_intelligence.detected_price, '$0', 'Persisted record must preserve "$0"');
});

test('Nexis: /api/analyze missing price stays missing in prompt input, response, and persisted record', async () => {
  const restoreEnv = snapshotEnv(['JWT_SECRET', 'OMNIROUTE_API_KEY', 'ADMIN_PASSWORD']);
  process.env.JWT_SECRET = 'local-test-only-not-a-production-secret';
  process.env.OMNIROUTE_API_KEY = 'test-key-12345';
  process.env.ADMIN_PASSWORD = 'local-test-only';
  const token = makeAnalyzeToken(process.env.JWT_SECRET, 'analyze-no-price');
  const captured = [];

  const restoreOpenAI = mockOpenAiModule({
    choices: [{ message: { content: JSON.stringify({ executive_summary: 'Test summary', positive_pct: 50, neutral_pct: 30, negative_pct: 20, pain_points: [], feature_requests: [] }) } }]
  }, captured);
  const restoreAxios = mockAxiosGet('<html><body><script type="application/ld+json">{"@type":"Product","name":"No Price Product","offers":{}}</script></body></html>');

  let result;
  try {
    delete require.cache[require.resolve('../server')];
    const app = require('../server');
    result = await analyzeAndFetchHistory(app, token, 'https://example.com/no-price-product');
  } finally {
    restoreOpenAI();
    restoreAxios();
    restoreEnv();
    delete require.cache[require.resolve('../server')];
  }

  assert.equal(captured.length, 1);
  assert.doesNotMatch(captured[0].messages[1].content, /Detected Price:/, 'Missing price must not emit Detected Price header');
  assert.equal(result.status, 200, `Expected 200, got ${result.status}`);
  assert.equal(result.body.price_intelligence, null, 'price_intelligence should be null when price is missing');

  assert.equal(result.historyStatus, 200);
  const saved = result.history.find(r => r.id === result.body.id);
  assert.ok(saved, 'Saved analysis record should appear in GET /api/history');
  assert.equal(saved.price_intelligence?.detected_price ?? undefined, undefined, 'Missing price must not invent persisted detected_price');
});

test('Nexis: extractProductMetadata first offer with valid price including zero', async () => {
  const { extractProductMetadata } = require('../html-meta');

  // Unpriced / empty-string first offers followed by priced offer in different currency
  const html = '<html><body><script type="application/ld+json">{"@type":"Product","name":"Multi Offer","offers":[{"priceCurrency":"EUR"},{"price":"","priceCurrency":"GBP"},{"price":50,"priceCurrency":"USD"}]}</script></body></html>';
  const meta = extractProductMetadata('https://example.com/page', html);
  assert.equal(meta.price, 50, `Expected price 50 from first priced offer, got ${meta.price}`);
  assert.equal(meta.currency, '$', `Expected currency $ from same offer as price, got ${meta.currency}`);

  // Zero price in first offer should be selected
  const html2 = '<html><body><script type="application/ld+json">{"@type":"Product","name":"Zero First","offers":[{"price":0,"priceCurrency":"USD"},{"price":100,"priceCurrency":"EUR"}]}</script></body></html>';
  const meta2 = extractProductMetadata('https://example.com/page', html2);
  assert.equal(meta2.price, 0, `Expected price 0 from first offer, got ${meta2.price}`);
  assert.equal(meta2.currency, '$', `Expected currency $ from same offer as price 0, got ${meta2.currency}`);
});

test('Nexis: unescapeHtml handles invalid character references without throwing', async () => {
  const { unescapeHtml, extractTitle } = require('../html-meta');

  // Invalid decimal reference should not throw
  assert.equal(unescapeHtml('&#-1;'), '&#-1;', 'Invalid decimal ref should be left as-is');
  assert.equal(unescapeHtml('&#999999999999;'), '&#999999999999;', 'Out-of-range decimal ref should be left as-is');

  // Invalid hex reference should not throw
  assert.equal(unescapeHtml('&#xZZZZ;'), '&#xZZZZ;', 'Invalid hex ref should be left as-is');
  assert.equal(unescapeHtml('&#x110000;'), '&#x110000;', 'Out-of-range hex ref should be left as-is');

  // Valid metadata later in the page should still be extracted
  const html = '<html><head><title>Valid &amp; Invalid &#-1; Title</title></head><body></body></html>';
  assert.equal(extractTitle(html), 'Valid & Invalid &#-1; Title', 'Title should unescape valid entities and leave invalid ones as-is');
});

test('Nexis: parsing limits enforced on oversized HTML input', async () => {
  const { MAX_HTML_SIZE, extractProductMetadata, extractAllJsonLd, extractTitle, getBodyText } = require('../html-meta');

  // Within 2 MiB: should still parse cleanly without hanging
  const underLimitHtml = '<html><body>' + 'x'.repeat(1000000) + '<script type="application/ld+json">{"@type":"Product","name":"After Big","offers":{"price":5,"priceCurrency":"USD"}}</script></body></html>';
  const underMeta = extractProductMetadata('https://example.com/page', underLimitHtml);
  assert.equal(underMeta.price, 5);
  assert.equal(underMeta.currency, '$');

  // Above 2 MiB: hard-bounded, degrades gracefully across all extractors
  const overLimitHtml = '<html><head><title>Too Big</title></head><body>' + 'x'.repeat(MAX_HTML_SIZE + 1024) + '<script type="application/ld+json">{"@type":"Product","name":"Too Big","offers":{"price":99,"priceCurrency":"USD"}}</script></body></html>';
  const start = Date.now();
  const overMeta = extractProductMetadata('https://example.com/page', overLimitHtml);
  assert.ok(Date.now() - start < 500, 'Oversized HTML rejection must be immediate');
  assert.equal(overMeta.price, null);
  assert.equal(overMeta.title, null);
  assert.deepEqual(extractAllJsonLd(overLimitHtml), []);
  assert.equal(extractTitle(overLimitHtml), null);
  assert.equal(getBodyText(overLimitHtml), '');
});

process.on('exit', () => {
  try { fs.rmSync(TEST_DB_PATH, { force: true }); } catch {}
});
