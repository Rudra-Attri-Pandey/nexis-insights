const firebaseAuth = require('./firebase-auth');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { OpenAI } = require('openai');
const axios = require('axios');
const { extractTitle, extractFirstTag, extractMetaContent, extractJsonLd, extractAllJsonLd, extractJsonLdItems, unescapeHtml, removeElements, getBodyText } = require('./html-meta');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const dns = require('dns').promises;
const db = require('./db');

dotenv.config();

const app = express();

// API responses may contain user-provided data; prevent HTTP cache retention.
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});


// Baseline browser response protections; preserve existing frontend behavior.
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(cors({ origin: (process.env.CORS_ORIGINS || 'http://localhost:3005').split(',') }));
app.use(express.json());

// Degraded-mode visibility: every response names the storage tier that served
// it (X-Storage-Tier: supabase | sqlite-wasm | unavailable), so "sometimes the
// data disappears" is debuggable in production without guessing.
app.use((req, res, next) => {
  res.setHeader('X-Storage-Tier', db.storageTier());
  next();
});

// SECURITY: Replace express.static(__dirname) with an explicit public asset
// allowlist. Decode + lowercase request paths and block internal docs, tests,
// config, and server files (including encoded/double-encoded/case variants).
const NEXIS_PUBLIC_ASSETS = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/app.js', ['app.js', 'application/javascript']],
  ['/figma-sds/index.css', ['figma-sds/index.css', 'text/css']],
  ['/figma-sds/reset.css', ['figma-sds/reset.css', 'text/css']],
  ['/figma-sds/responsive.css', ['figma-sds/responsive.css', 'text/css']],
  ['/figma-sds/theme.css', ['figma-sds/theme.css', 'text/css']],
  ['/figma-sds/icons.css', ['figma-sds/icons.css', 'text/css']],
  ['/figma-sds/ui/compositions/cards/cards.css', ['figma-sds/ui/compositions/Cards/cards.css', 'text/css']],
  ['/figma-sds/ui/primitives/tag/tag.css', ['figma-sds/ui/primitives/Tag/tag.css', 'text/css']],
]);
const NEXIS_BLOCKED_PREFIXES = ['/agents.md', '/room.md', '/skill.md', '/claude.md', '/gemini.md', '/llms.txt', '/readme.md', '/test/', '/docs/'];
const NEXIS_BLOCKED_FILES = ['/package.json', '/package-lock.json', '/vercel.json', '/server.js', '/db.js', '/supabase.js', '/firebase-auth.js', '/firebase-token.js', '/account-schema.sql', '/firebase-auth-rollout.md', '/.env', '/.npmrc', '/docker-compose.yml', '/dockerfile', '/render.yaml'];
const NEXIS_PUBLIC_AUTH_SKIP = new Set([
  '/health', '/api/health', '/styles.css', '/app.js',
  '/logo.svg', '/logo.jpg', '/logo.png', '/favicon.ico',
  '/figma-sds/index.css', '/figma-sds/reset.css', '/figma-sds/responsive.css',
  '/figma-sds/theme.css', '/figma-sds/icons.css',
  '/figma-sds/ui/compositions/cards/cards.css',
  '/figma-sds/ui/primitives/tag/tag.css',
]);
function decodeAndLowerPath(rawPath) {
  let p = rawPath;
  for (let i = 0; i < 3; i++) {
    let decoded;
    try { decoded = decodeURIComponent(p); } catch { return null; }
    if (decoded === p) break;
    p = decoded;
  }
  return p.toLowerCase();
}
function isBlockedNexisPath(lower) {
  return /(\.env$|\.db$|\.db-journal$|\.log$|\.git|server\.js$|supabase\.js$|db\.js$|firebase-auth\.js$|firebase-token\.js$|account-schema\.sql$|firebase-auth-rollout\.md$|package.*\.json$|vercel\.json$|render\.yaml$|dockerfile$|docker-compose\.yml$|\.npmrc$)/i.test(lower)
    || NEXIS_BLOCKED_PREFIXES.some(prefix => lower.startsWith(prefix))
    || NEXIS_BLOCKED_FILES.includes(lower);
}
app.use((req, res, next) => {
  const lower = decodeAndLowerPath(req.path);
  if (lower === null) return res.sendStatus(400);
  if (isBlockedNexisPath(lower)) return res.status(404).send('Not found');
  next();
});
firebaseAuth.install(app, {
  requireAccount: req => {
    const lower = decodeAndLowerPath(req.path);
    if (lower === null) return true;
    if (lower === '/auth' || (lower.startsWith('/auth/') && !lower.includes('..'))) return false;
    return !NEXIS_PUBLIC_AUTH_SKIP.has(lower);
  },
  storageReady: require('./supabase').storageReady,
});
app.use('/auth', (_req, res) => res.status(404).json({ error: 'Not found' }));
app.use('/api/auth', (req, res, next) => (
  firebaseAuth.enabled && req.method === 'POST'
    ? res.status(410).json({ error: 'Use Google sign-in instead.' })
    : next()
));
app.use((req, res, next) => {
  if (req.path.startsWith('/api') || req.path === '/health') return next();
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(404).send('Not found');
  const lower = decodeAndLowerPath(req.path);
  if (lower === null) return res.sendStatus(400);
  const asset = NEXIS_PUBLIC_ASSETS.get(lower);
  if (asset) {
    res.setHeader('Content-Type', asset[1]);
    return res.sendFile(path.join(__dirname, asset[0]));
  }
  return res.status(404).send('Not found');
});

const JWT_SECRET = process.env.JWT_SECRET;
if (!firebaseAuth.enabled && !JWT_SECRET) {
  console.warn('[Security] WARNING: JWT_SECRET environment variable is not set. Auth routes will return 503 until configured.');
}

app.get('/health', (_req, res) => {
  res.json({ ok: true, store: db.storageTier(), authConfigured: firebaseAuth.enabled ? firebaseAuth.configured : Boolean(JWT_SECRET) });
});

app.use(async (req, res, next) => {
  try {
    await db.initDb();
  } catch (err) {
    console.error('[Server] DB initialization warning:', err.message);
  }
  next();
});

function authenticateToken(req, res, next) {
  if (firebaseAuth.enabled) return req.user ? next() : res.status(401).json({ error: 'Sign in with Google to continue.' });
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return next();

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (!err) req.user = user;
    next();
  });
}

function requireAuth(req, res, next) {
  if (firebaseAuth.enabled) return req.user ? next() : res.status(401).json({ error: 'Sign in with Google to continue.' });
  if (!JWT_SECRET) return res.status(503).json({ error: 'Authentication service is not configured (missing JWT_SECRET)' });
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Authentication token required' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token' });
    req.user = user;
    next();
  });
}

// The NIM/OmniRoute key is optional: when absent, AI routes return 503
// instead of calling the gateway with a dummy key.
const AI_ENABLED = Boolean(process.env.OMNIROUTE_API_KEY);
if (!AI_ENABLED) {
  console.warn('[Security] WARNING: OMNIROUTE_API_KEY is not set. AI routes (/api/analyze, /api/quickcart) will return 503.');
}

let omniRouteClient = null;
if (AI_ENABLED) {
  omniRouteClient = new OpenAI({
    baseURL: process.env.OMNIROUTE_GATEWAY_URL || 'https://integrate.api.nvidia.com/v1',
    apiKey: process.env.OMNIROUTE_API_KEY
  });
}

const SYSTEM_PROMPT = `
Analyze only supplied customer feedback. Do not invent reviews, prices, or sentiment. Return raw JSON with positive_pct, neutral_pct, negative_pct, pain_points, feature_requests, executive_summary. Use null percentages and empty lists when there is no feedback.
`;

// Universal Category & Retailer Detection Engine
function detectCategoryAndRetailers(title, url, text) {
  const combined = (title + ' ' + url + ' ' + text).toLowerCase();

  if (/myntra|ajio|zara|h&m|shirt|tshirt|shoes|sneakers|jeans|dress|jacket|apparel|nike|adidas|puma/i.test(combined)) {
    return {
      category: 'Fashion & Apparel',
      stores: ['Myntra', 'Ajio', 'Tata CLiQ', 'Flipkart', 'Amazon Fashion']
    };
  }

  if (/nykaa|purplle|tira|lipstick|serum|shampoo|skincare|makeup|perfume|fragrance|loreal|maybelline/i.test(combined)) {
    return {
      category: 'Beauty & Cosmetics',
      stores: ['Nykaa', 'Purplle', 'Tira Beauty', 'Amazon Beauty', 'Myntra']
    };
  }

  if (/ryzen|intel|rtx|gtx|radeon|motherboard|processor|cpu|gpu|ram|ddr4|ddr5|ssd|nvme|mdcomputers|vedant|primeabgb/i.test(combined)) {
    return {
      category: 'PC Hardware & Components',
      stores: ['MDComputers', 'Vedant Computers', 'PrimeABGB', 'Amazon', 'Flipkart']
    };
  }

  if (/iphone|galaxy|oneplus|realme|xiaomi|redmi|pixel|smartphone|mobile|tablet|ipad|smartwatch/i.test(combined)) {
    return {
      category: 'Smartphones & Mobile',
      stores: ['Amazon', 'Flipkart', 'Croma', 'Reliance Digital', 'Vijay Sales']
    };
  }

  if (/television|smart tv|fridge|refrigerator|washing machine|air conditioner|ac|headphones|earbuds|soundbar|sony|samsung|lg/i.test(combined)) {
    return {
      category: 'Home Appliances & Audio',
      stores: ['Croma', 'Reliance Digital', 'Amazon', 'Flipkart', 'Vijay Sales']
    };
  }

  if (/saas|software|appsumo|g2|capterra|subscription|api|cloud|license|plugin/i.test(combined)) {
    return {
      category: 'SaaS & Digital Products',
      stores: ['Official Site', 'AppSumo', 'G2 Deals', 'ProductHunt']
    };
  }

  return {
    category: 'General Product',
    stores: ['Amazon', 'Flipkart', 'Croma', 'Reliance Digital', 'Tata CLiQ']
  };
}

// URL Product Slug Parser for Amazon/Flipkart/Myntra/E-commerce links
function parseProductSlugFromUrl(url) {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;
    const parts = pathname.split('/').filter(p => p.length > 2 && !['dp', 'gp', 'product', 'buy', 'p', 'itm', 'in'].includes(p));
    if (parts.length > 0) {
      let slug = parts[0];
      let cleanTitle = slug.replace(/[-_]/g, ' ').trim();
      if (cleanTitle.length > 3) {
        return cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);
      }
    }
  } catch(e) {}
  return null;
}

// Universal Structured Metadata & Price Extractor
// Dependency-free HTML parsing (replaces cheerio). Uses html-meta helpers
// built on regex/string operations — no css-what, domutils, or parse5 CVEs.
function extractProductMetadata(url, html) {
  const productInfo = {
    title: null,
    price: null,
    currency: '₹',
    brand: null
  };

  if (!html) return productInfo;

  // Title: prefer <title>, fall back to <h1>
  productInfo.title = extractTitle(html) || extractFirstTag(html, 'h1');

  const slugTitle = parseProductSlugFromUrl(url);
  if (slugTitle && (!productInfo.title || productInfo.title.toLowerCase().includes('amazon') || productInfo.title.length < 5)) {
    productInfo.title = slugTitle;
  }

  // 1. JSON-LD Schema parsing
  // Support multiple JSON-LD blocks, @graph arrays, and skip malformed blocks.
  // Prefer Product-typed items over Organization/BreadcrumbList/etc.
  const jsonLdItems = extractJsonLdItems(html);
  const productItems = jsonLdItems.filter(
    (item) => item && item['@type'] === 'Product'
  );
  const itemsToUse = productItems.length > 0 ? productItems : jsonLdItems;

  let jsonLdUsed = false;
  for (const item of itemsToUse) {
    if (!item || typeof item !== 'object') continue;
    // Only use Product-typed items for title/brand/price when available;
    // otherwise fall back to the first item that has usable fields.
    if (!jsonLdUsed || item['@type'] === 'Product') {
      if (item.name) productInfo.title = item.name;
      if (item.brand) productInfo.brand = typeof item.brand === 'object' ? item.brand.name : item.brand;
      const offer = Array.isArray(item.offers) ? item.offers[0] : item.offers;
      if (offer) {
        if (offer.price) productInfo.price = offer.price;
        if (offer.priceCurrency) productInfo.currency = offer.priceCurrency === 'INR' ? '₹' : (offer.priceCurrency === 'USD' ? '$' : offer.priceCurrency);
      }
      jsonLdUsed = true;
    }
  }

  // 2. OpenGraph / Twitter Meta Tags
  if (!productInfo.price) {
    productInfo.price = extractMetaContent(html, 'property', 'og:price:amount')
      || extractMetaContent(html, 'property', 'product:price:amount')
      || extractMetaContent(html, 'name', 'price');
  }
  if (!productInfo.currency || productInfo.currency === '₹') {
    const metaCurr = extractMetaContent(html, 'property', 'og:price:currency')
      || extractMetaContent(html, 'property', 'product:price:currency');
    if (metaCurr) productInfo.currency = metaCurr === 'INR' ? '₹' : (metaCurr === 'USD' ? '$' : metaCurr);
  }

  // 3. Regex Fallback
  if (!productInfo.price && html) {
    const priceRegex = /(?:₹|Rs\.?|INR|\$)\s?([\d,]{2,7})/i;
    const match = html.match(priceRegex);
    if (match && match[1]) {
      productInfo.price = match[1].replace(/,/g, '');
    }
  }

  return productInfo;
}

// AUTH ROUTES
app.post('/api/auth/register', async (req, res) => {
  if (!JWT_SECRET) return res.status(503).json({ error: 'Authentication service is not configured (missing JWT_SECRET)' });
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }

    const existingUser = await db.findUserByEmail(email);
    if (existingUser) {
      return res.status(400).json({ error: 'User with this email already exists' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);
    const user = await db.createUser(name, email, passwordHash);

    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '7d' });

    res.json({ token, user });
  } catch (err) {
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  if (!JWT_SECRET) return res.status(503).json({ error: 'Authentication service is not configured (missing JWT_SECRET)' });
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await db.findUserByEmail(email);
    if (!user) {
      return res.status(400).json({ error: 'Invalid email or password' });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(400).json({ error: 'Invalid email or password' });
    }

    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '7d' });

    res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  try {
    const user = firebaseAuth.enabled ? req.user : await db.findUserById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user });
  } catch (err) {
    console.error('Auth me error:', err);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

// HISTORY ROUTES
app.get('/api/history', requireAuth, async (req, res) => {
  try {
    const history = await db.getUserHistory(req.user.id);
    res.json({ history });
  } catch (err) {
    console.error('History fetch error:', err);
    res.status(500).json({ error: 'Failed to fetch history' });
  }
});

app.delete('/api/history/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await db.deleteAnalysis(id, req.user.id);
    if (!deleted) return res.status(404).json({ error: 'Item not found' });
    res.json({ success: true, message: 'Item deleted' });
  } catch (err) {
    console.error('Delete error:', err);
    res.status(500).json({ error: 'Failed to delete item' });
  }
});

// SECURITY: SSRF guard for the URL-fetch path in /api/analyze.
// Only http/https URLs whose hostnames resolve to public IPs are fetched.
function isPrivateIP(ip) {
  if (!ip) return true;
  const lower = String(ip).toLowerCase();
  if (lower === '::1' || lower === '::' || lower === '0.0.0.0') return true;
  if (lower.startsWith('fe80:')) return true; // IPv6 link-local
  if (lower.startsWith('::ffff:')) return isPrivateIP(lower.slice('::ffff:'.length)); // IPv4-mapped
  const v4 = lower.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const a = Number(v4[1]), b = Number(v4[2]);
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 127) return true; // 127.0.0.0/8
    if (a === 0) return true; // 0.0.0.0/8
    return false;
  }
  return false;
}

async function assertPublicUrl(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    const err = new Error('Invalid URL');
    err.statusCode = 400;
    throw err;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    const err = new Error('Only http(s) URLs are allowed');
    err.statusCode = 400;
    throw err;
  }
  let address;
  try {
    ({ address } = await dns.lookup(u.hostname));
  } catch {
    const err = new Error('Could not resolve URL hostname');
    err.statusCode = 400;
    throw err;
  }
  if (isPrivateIP(address)) {
    const err = new Error('URL resolves to a private/internal address and is not allowed');
    err.statusCode = 400;
    throw err;
  }
}

// ANALYSIS ROUTE WITH UNIVERSAL MULTI-CATEGORY PRICE INTELLIGENCE
app.post('/api/analyze', requireAuth, async (req, res) => {
  if (!AI_ENABLED) {
    return res.status(503).json({ error: 'AI service is not configured. Set OMNIROUTE_API_KEY.' });
  }

  let { text } = req.body;
  if (!text) return res.status(400).json({ error: 'Text or URL is required' });
  if (typeof text !== 'string') return res.status(400).json({ error: 'Text must be a string' });
  if (text.length > 20000) return res.status(400).json({ error: 'Text exceeds maximum length of 20000 characters' });

  let analysisContent = text;
  let extractedMeta = null;
  let categoryInfo = null;

  const urlRegex = /(https?:\/\/[^\s]+|www\.[^\s]+)/g;
  const urls = text.match(urlRegex);

  if (urls && urls.length > 0) {
    console.log(`[Scraper] URLs detected in text: ${urls.join(', ')}`);
    let scrapedData = [];

    for (let rawUrl of urls.slice(0, 5)) {
      let fetchUrl = rawUrl.startsWith('www.') ? 'https://' + rawUrl : rawUrl;

      try {
        await assertPublicUrl(fetchUrl); // SSRF guard: http(s) + public IP only
        console.log(`[Scraper] Fetching: ${fetchUrl}`);
        const response = await axios.get(fetchUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9'
          },
          timeout: 8000,
          maxContentLength: 2 * 1024 * 1024,
          maxBodyLength: 2 * 1024 * 1024
        });

        const html = response.data;
        const fullBodyText = getBodyText(html);

        extractedMeta = extractProductMetadata(fetchUrl, html);
        categoryInfo = detectCategoryAndRetailers(extractedMeta.title, fetchUrl, fullBodyText);

        console.log(`[Scraper] Category: ${categoryInfo.category} | Meta:`, extractedMeta);

        const cleanedHtml = removeElements(html, ['script', 'style', 'noscript', 'nav', 'footer', 'header']);
        const scrapedText = getBodyText(cleanedHtml);

        let metaHeader = `--- Live Web Scraping from ${fetchUrl} ---\n`;
        metaHeader += `Detected Category: ${categoryInfo.category}\n`;
        if (extractedMeta.title) metaHeader += `Detected Title: ${extractedMeta.title}\n`;
        if (extractedMeta.price) metaHeader += `Detected Price: ${extractedMeta.currency}${extractedMeta.price}\n`;
        metaHeader += `Target Competitor Outlets: ${categoryInfo.stores.join(', ')}\n\n`;

        scrapedData.push(metaHeader + scrapedText.substring(0, 12000));
      } catch (scrapeErr) {
        console.error(`[Scraper] Notice: Scraping fallback for ${fetchUrl}:`, scrapeErr.message);
        const slugTitle = parseProductSlugFromUrl(fetchUrl);
        extractedMeta = extractProductMetadata(fetchUrl, '');
        if (slugTitle && !extractedMeta.title) extractedMeta.title = slugTitle;
        categoryInfo = detectCategoryAndRetailers(extractedMeta.title || '', fetchUrl, '');
        const titleText = extractedMeta.title || fetchUrl;
        scrapedData.push(`--- E-Commerce Product Link Analysis (${titleText}) ---\nDetected Product Title: ${titleText}\nTarget Outlets: ${categoryInfo.stores.join(', ')}`);
      }
    }

    if (scrapedData.length > 0) {
      analysisContent = text + "\n\n" + scrapedData.join("\n\n");
    }
  }

  if (!categoryInfo) {
    categoryInfo = detectCategoryAndRetailers(text, '', text);
  }

  let finalAnalysisData;

  try {
    const selectedModel = process.env.MODEL_NAME || 'nvidia/nemotron-3-ultra-550b-a55b';
    console.log(`[AI Engine] Dispatching request for Category [${categoryInfo.category}] to model: ${selectedModel}`);
    
    const response = await omniRouteClient.chat.completions.create({
      model: selectedModel,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: analysisContent }
      ],
      temperature: 0.1,
      max_tokens: 1500
    });

    let rawContent = response.choices[0].message.content.trim();
    if (rawContent.startsWith('```json')) {
      rawContent = rawContent.replace(/^```json/g, '').replace(/```$/g, '').trim();
    }

    finalAnalysisData = JSON.parse(rawContent);
    if (!finalAnalysisData || typeof finalAnalysisData.executive_summary !== 'string') {
      throw new Error('Feedback provider returned incomplete results');
    }

  } catch (omniErr) {
    console.error('[OmniRoute/NIM] Engine call error:', omniErr.message);

    return res.status(503).json({ error: 'Feedback analysis is temporarily unavailable.' });
  }

  finalAnalysisData.price_intelligence = Number(extractedMeta?.price) > 0 ? {
    detected_price: (extractedMeta.currency || '') + Number(extractedMeta.price).toLocaleString(),
    buy_recommendation: 'Not available',
    reasoning: 'Price observed on the submitted product page. No verified history or competitor quotes are available.',
    price_trend_last_6_months: [],
    competitor_prices: []
  } : null;

  // Save to persistent store (Supabase Postgres when configured, else local sql.js)
  try {
    const userId = req.user ? req.user.id : null;
    const savedRecord = await db.saveAnalysis(userId, text, finalAnalysisData);
    finalAnalysisData.id = savedRecord.id;
    console.log(`[Database] Analysis saved with ID: ${savedRecord.id}`);
  } catch (dbErr) {
    console.error('[Database] Failed to save analysis:', dbErr.message);
  }

  return res.json(finalAnalysisData);
});

// QUICK-COMMERCE CART INTELLIGENCE ROUTE (GLOBAL & INDIAN)
app.post('/api/quickcart', requireAuth, (req, res) => {
  const { items } = req.body;
  if (typeof items !== 'string' || !items.trim() || items.length > 8000) {
    return res.status(400).json({ error: 'A grocery item list of at most 8000 characters is required.' });
  }
  return res.status(503).json({ error: 'Live QuickCart prices are unavailable. No retailer prices, stock or delivery estimates were verified.' });
});

// ==========================================
// RAG (Retrieval-Augmented Generation) Engine
// ==========================================

// Vector Embedding Engine: 128-dim Normalized Hash / TF-IDF Vectorizer
function generateTextVector(text) {
  const dim = 128;
  const vec = new Array(dim).fill(0);
  if (!text || typeof text !== 'string') return vec;

  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 1);
  if (words.length === 0) return vec;

  words.forEach(word => {
    let hash = 0;
    for (let i = 0; i < word.length; i++) {
      hash = (hash << 5) - hash + word.charCodeAt(i);
      hash |= 0;
    }
    const idx = Math.abs(hash) % dim;
    vec[idx] += 1;
  });

  // L2 Normalize
  let norm = 0;
  for (let i = 0; i < dim; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < dim; i++) vec[i] = vec[i] / norm;
  }
  return vec;
}

// Cosine Similarity Calculator
function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// RAG Indexing Endpoint: Vectorizes and persists feedback entries
app.post('/api/rag/index-feedback', requireAuth, async (req, res) => {
  try {
    const { feedback_text, source_tag = 'Batch Upload' } = req.body;
    if (!feedback_text || typeof feedback_text !== 'string') {
      return res.status(400).json({ error: 'feedback_text is required' });
    }

    const userId = req.user ? req.user.id : 'anonymous';

    // Split text into individual customer reviews/paragraphs
    const rawChunks = feedback_text.split(/(?:\r?\n){2,}|\n(?=[-\*•]|\d+\.)/).map(c => c.trim()).filter(c => c.length > 10);
    const chunks = rawChunks.length > 0 ? rawChunks : [feedback_text.trim()];

    const itemsToSave = chunks.map((chunkText, idx) => {
      const vector = generateTextVector(chunkText);
      const isNeg = /bad|slow|crash|bug|fail|broken|poor|expensive|issue|delay|worst|terrible|hate/i.test(chunkText);
      const isPos = /great|love|fast|awesome|good|excellent|perfect|best|like|super/i.test(chunkText);
      const sentiment = isNeg ? 'Negative' : (isPos ? 'Positive' : 'Neutral');

      return {
        text: chunkText,
        source: `${source_tag} #${idx + 1}`,
        sentiment,
        vector
      };
    });

    const savedIds = await db.saveVectorEntries(userId, itemsToSave);

    res.json({
      success: true,
      indexedCount: savedIds.length,
      message: `Successfully indexed ${savedIds.length} feedback vector chunks into RAG database.`
    });
  } catch (err) {
    console.error('[RAG Engine] Indexing Error:', err);
    res.status(500).json({ error: 'Failed to index feedback into RAG engine' });
  }
});

// RAG Q&A Query Endpoint: Semantic Search + NVIDIA LLM Grounded Answer
app.post('/api/rag/query', requireAuth, async (req, res) => {
  try {
    const { query, top_k = 5 } = req.body;
    if (!query || typeof query !== 'string') {
      return res.status(400).json({ error: 'Search query is required' });
    }

    const userId = req.user ? req.user.id : 'anonymous';
    const allVectors = await db.getUserVectors(userId);

    if (allVectors.length === 0) {
      return res.json({
        success: true,
        answer: "No customer feedback data has been indexed into the RAG database yet. Please submit or index feedback items first!",
        citations: [],
        totalIndexed: 0
      });
    }

    const queryVec = generateTextVector(query);

    // Compute Cosine Similarities
    const scored = allVectors.map(item => {
      const sim = cosineSimilarity(queryVec, item.vector || []);
      return { ...item, similarityScore: sim };
    });

    // Sort by highest similarity
    scored.sort((a, b) => b.similarityScore - a.similarityScore);

    // Filter Top K matches
    const topMatches = scored.slice(0, Math.min(top_k, scored.length));

    // Construct Context for NVIDIA Nemotron LLM Grounded Q&A
    const contextText = topMatches.map((match, idx) => `[Source #${idx + 1} | Tag: ${match.source_tag} | Sentiment: ${match.sentiment}]: "${match.feedback_text}"`).join('\n\n');

    let ragAnswer = '';

    const apiKey = process.env.NVIDIA_API_KEY || process.env.OMNIROUTE_API_KEY || process.env.GEMINI_API_KEY;

    if (omniRouteClient && apiKey) {
      try {
        const ragPrompt = `You are Nexis Insights RAG AI. Answer the user question based STRICTLY on the retrieved customer feedback context below. Include citations like [Source #1], [Source #2] wherever applicable. If the context does not contain relevant info, summarize what was found honestly.
        
RETRIEVED CUSTOMER FEEDBACK CONTEXT:
${contextText}

USER QUESTION:
"${query}"`;

        const completion = await omniRouteClient.chat.completions.create({
          model: 'nvidia/nemotron-4-340b-instruct',
          messages: [
            { role: 'system', content: 'You are an executive product manager answering user queries using RAG citations.' },
            { role: 'user', content: ragPrompt }
          ],
          temperature: 0.2,
          max_tokens: 1000
        });

        if (completion.choices && completion.choices[0]?.message?.content) {
          ragAnswer = completion.choices[0].message.content.trim();
        }
      } catch (llmErr) {
        console.warn('[RAG LLM Error] Utilizing fallback RAG synthesizer:', llmErr.message);
      }
    }

    // Fallback Synthesizer if LLM key is absent or fails
    if (!ragAnswer) {
      ragAnswer = `Based on the RAG semantic analysis of your indexed customer feedback for query "${query}":\n\n` +
        `Top relevant findings (${topMatches.length} matching sources):\n` +
        topMatches.map((m, i) => `• [Source #${i + 1}]: "${m.feedback_text.slice(0, 140)}..." (Match Confidence: ${Math.round(m.similarityScore * 100)}%)`).join('\n\n');
    }

    const citations = topMatches.map((m, i) => ({
      citation_id: `Source #${i + 1}`,
      source_tag: m.source_tag,
      sentiment: m.sentiment,
      text: m.feedback_text,
      similarity_pct: Math.round(m.similarityScore * 100)
    }));

    res.json({
      success: true,
      query,
      answer: ragAnswer,
      citations,
      totalIndexed: allVectors.length
    });

  } catch (err) {
    console.error('[RAG Engine] Query Error:', err);
    res.status(500).json({ error: 'Failed to process RAG query' });
  }
});

// RAG Stats Endpoint
app.get('/api/rag/stats', requireAuth, async (req, res) => {
  try {
    const userId = req.user ? req.user.id : 'anonymous';
    const allVectors = await db.getUserVectors(userId);
    res.json({
      success: true,
      totalIndexed: allVectors.length,
      lastIndexedAt: allVectors.length > 0 ? allVectors[0].created_at : null
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch RAG stats' });
  }
});

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`🚀 Nexis Insights API running on port ${PORT}`);
    console.log(`🌍 Universal Multi-Category Price & Product Intelligence Engine Active`);
    console.log(`🧠 RAG Vector Semantic Search & Q&A Engine Active`);
  });
}

module.exports = app;

