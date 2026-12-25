'use strict';

// Lightweight HTML metadata extraction — dependency-free replacement for cheerio.
// Uses regex/string operations only. Avoids css-what, domutils, parse5,
// htmlparser2, cheerio-select and all their transitive CVEs.
//
// Functions are intentionally narrow: title, h1, meta tags, JSON-LD,
// body text, and element removal. This covers the metadata extraction
// used by the /api/analyze scraping path without a full DOM parser.

// Parsing limits. HTML larger than MAX_HTML_SIZE bytes is rejected up
// front rather than being fed to regexes, providing a hard execution
// bound that non-greedy quantifiers alone cannot guarantee.
// Matches the axios maxContentLength/maxBodyLength used in server.js.
const MAX_HTML_SIZE = 2 * 1024 * 1024; // 2 MiB

// Escape a string for safe use in a regex literal.
function regExpEscape(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Unescape common HTML entities in text.
// Invalid / out-of-range character references are left as-is rather than
// throwing, so a malformed reference never crashes extraction of valid
// metadata elsewhere on the page.
function unescapeHtml(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      try { return String.fromCodePoint(n); } catch { return `&#${code};`; }
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const n = parseInt(hex, 16);
      try { return String.fromCodePoint(n); } catch { return `&#x${hex};`; }
    });
}

// Strip all HTML tags from a string.
function stripTags(html) {
  if (typeof html !== 'string') return '';
  return html.replace(/<[^>]*>/g, ' ');
}

// Extract the text content of the first <title> element.
function extractTitle(html) {
  if (typeof html !== 'string' || html.length > MAX_HTML_SIZE) return null;
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? unescapeHtml(m[1].replace(/<[^>]*>/g, '').trim()) : null;
}

// Extract the text content of the first occurrence of a given tag (e.g. 'h1').
function extractFirstTag(html, tagName) {
  if (typeof html !== 'string' || html.length > MAX_HTML_SIZE) return null;
  const tag = regExpEscape(tagName);
  const m = html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return m ? unescapeHtml(m[1].replace(/<[^>]*>/g, '').trim()) : null;
}

// Extract attribute value from an HTML tag string.
// Supports single/double quotes, whitespace around '=', and case-insensitive names.
function extractAttr(tagString, attrName) {
  if (typeof tagString !== 'string') return null;
  const escaped = regExpEscape(attrName);
  // Match: attr="value" or attr='value' or attr=value
  const m = tagString.match(
    new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')
  );
  if (m) return unescapeHtml(m[1] !== undefined ? m[1] : m[2]);
  const m2 = tagString.match(
    new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*([^\\s>]+)`, 'i')
  );
  return m2 ? unescapeHtml(m2[1]) : null;
}

// Extract the `content` attribute of a <meta> element matched by property or name.
// Attribute order does not matter: property and content can appear in any order.
// Supports single/double quotes, whitespace around '=', and case-insensitive names.
// The attribute VALUE must match the expected `value` parameter.
function extractMetaContent(html, attr, value) {
  if (typeof html !== 'string' || html.length > MAX_HTML_SIZE) return null;
  const escapedAttr = regExpEscape(attr);
  const escapedValue = regExpEscape(value);
  // Find a <meta> tag where attr="value" appears, then read its content attribute.
  const metaRegex = new RegExp(
    `<meta\\b[^>]*?\\b${escapedAttr}\\s*=\\s*(['\"])\\s*${escapedValue}\\s*\\1[^>]*>`,
    'i'
  );
  let m = html.match(metaRegex);
  if (!m) return null;
  const tagString = m[0];
  const content = extractAttr(tagString, 'content');
  return content;
}

// Extract the inner HTML of ALL <script type="application/ld+json"> elements.
// Returns an array of raw JSON-LD strings (unescaped). Skips malformed blocks
// gracefully — callers parse each entry individually.
// Bounded: HTML larger than MAX_HTML_SIZE yields no blocks.
function extractAllJsonLd(html) {
  if (typeof html !== 'string') return [];
  if (html.length > MAX_HTML_SIZE) return [];
  const blocks = [];
  const regex = /<script[^>]+type\s*=\s*['"]application\/ld\+json['"][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = regex.exec(html)) !== null) {
    blocks.push(unescapeHtml(m[1]));
  }
  return blocks;
}

// Backward-compatible: return the first JSON-LD block's inner HTML (or null).
function extractJsonLd(html) {
  const blocks = extractAllJsonLd(html);
  return blocks.length > 0 ? blocks[0] : null;
}

// Parse a JSON-LD string safely, returning null on failure.
// Handles bare objects, arrays, and @graph structures.
function parseJsonLdSafely(jsonLdString) {
  if (typeof jsonLdString !== 'string') return null;
  let data;
  try {
    data = JSON.parse(jsonLdString);
  } catch (e) {
    return null;
  }
  if (data === null || data === undefined) return null;
  // Flatten @graph structures into a flat array of items.
  if (Array.isArray(data)) return data;
  if (data['@graph']) {
    if (Array.isArray(data['@graph'])) return data['@graph'];
    return [data['@graph']];
  }
  return [data];
}

// Extract all Product-relevant items from JSON-LD blocks.
// Prefers items with @type === 'Product' over Organization/BreadcrumbList/etc.
// Skips malformed blocks without losing valid later blocks.
function extractJsonLdItems(html) {
  if (typeof html !== 'string') return [];
  const items = [];
  for (const block of extractAllJsonLd(html)) {
    const parsed = parseJsonLdSafely(block);
    if (!parsed) continue;
    for (const item of parsed) {
      if (item && typeof item === 'object') items.push(item);
    }
  }
  return items;
}

// Extract the text content of the <body> element (tags stripped, whitespace collapsed).
function getBodyText(html) {
  if (typeof html !== 'string' || html.length > MAX_HTML_SIZE) return '';
  const m = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const inner = m ? m[1] : html;
  return stripTags(inner).replace(/\s+/g, ' ').trim();
}

// Remove all elements matching the given tag names and return the remaining HTML.
function removeElements(html, tagNames) {
  if (typeof html !== 'string') return html;
  if (html.length > MAX_HTML_SIZE) return '';
  let result = html;
  for (const tag of tagNames) {
    const tagEscaped = regExpEscape(tag);
    result = result.replace(new RegExp(`<${tagEscaped}[\\s\\S]*?<\\/${tagEscaped}>`, 'gi'), '');
  }
  return result;
}

function isValidPriceValue(val) {
  return (typeof val === 'number' && Number.isFinite(val))
    || (typeof val === 'string' && val.trim() !== '');
}

function normalizeCurrency(rawCurrency) {
  if (typeof rawCurrency !== 'string') return null;
  const trimmed = rawCurrency.trim();
  if (!trimmed) return null;
  if (trimmed === 'INR') return '₹';
  if (trimmed === 'USD') return '$';
  return trimmed;
}

function isProductType(typeValue) {
  if (typeValue === 'Product') return true;
  return Array.isArray(typeValue) && typeValue.includes('Product');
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
// Dependency-free HTML parsing. All fields come from the same source item;
// price and currency are always taken from the same offer.
function extractProductMetadata(url, html) {
  const productInfo = {
    title: null,
    price: null,
    currency: null,
    brand: null
  };

  if (!html) return productInfo;
  // Hard parse-size bound: oversized HTML degrades gracefully instead of
  // blocking the event loop on regex backtracking.
  if (html.length > MAX_HTML_SIZE) return productInfo;

  // Title: prefer HTML <title>, then <h1>, then JSON-LD Product name, then slug
  productInfo.title = extractTitle(html) || extractFirstTag(html, 'h1');

  // JSON-LD: only Product-typed items contribute fields.
  // First valid Product item wins — no mixing across products.
  const jsonLdItems = extractJsonLdItems(html);
  const productItems = jsonLdItems.filter(
    (item) => item && isProductType(item['@type'])
  );

  for (const item of productItems) {
    if (!item || typeof item !== 'object') continue;
    // HTML title takes precedence; JSON-LD name only fills gaps
    if (!productInfo.title && item.name) productInfo.title = item.name;
    // Brand from Product item only
    if (!productInfo.brand && item.brand) {
      productInfo.brand = typeof item.brand === 'object' ? item.brand.name : item.brand;
    }
    // Price and currency from the SAME offer
    // Select the first offer with a valid price (including zero).
    // Price and currency always come from the SAME offer — never mixed.
    const offers = Array.isArray(item.offers) ? item.offers : [item.offers];
    let selectedOffer = null;
    for (const cand of offers) {
      if (cand && typeof cand === 'object' && isValidPriceValue(cand.price)) {
        selectedOffer = cand;
        break;
      }
    }
    if (selectedOffer) {
      productInfo.price = selectedOffer.price;
      // Currency from the same offer as the price; never overwrite JSON-LD currency
      if (productInfo.currency === null) {
        const mappedCurr = normalizeCurrency(selectedOffer.priceCurrency);
        if (mappedCurr !== null) productInfo.currency = mappedCurr;
      }
    }
    break; // First Product only — no mixing across products
  }

  // Slug fallback when no title, or title is Amazon-derived/too short
  if (!productInfo.title || productInfo.title.toLowerCase().includes('amazon') || productInfo.title.length < 5) {
    const slugTitle = parseProductSlugFromUrl(url);
    if (slugTitle) productInfo.title = slugTitle;
  }

  // OpenGraph / Twitter Meta Tags — only fill gaps, never overwrite JSON-LD
  if (!isValidPriceValue(productInfo.price)) {
    const metaPrice = [
      extractMetaContent(html, 'property', 'og:price:amount'),
      extractMetaContent(html, 'property', 'product:price:amount'),
      extractMetaContent(html, 'name', 'price')
    ].find(isValidPriceValue);
    if (metaPrice !== undefined) productInfo.price = metaPrice;
  }
  // Never overwrite JSON-LD currency with conflicting OG currency
  if (productInfo.currency === null) {
    const metaCurr = normalizeCurrency(
      extractMetaContent(html, 'property', 'og:price:currency')
        || extractMetaContent(html, 'property', 'product:price:currency')
    );
    if (metaCurr !== null) productInfo.currency = metaCurr;
  }

  // Regex Fallback (search stripped visible text, not script/style tags)
  if (!isValidPriceValue(productInfo.price) && html) {
    const visibleText = getBodyText(removeElements(html, ['script', 'style', 'noscript']));
    const priceRegex = /(?:₹|Rs\.?|INR|\$)\s?([\d,]{2,7})/i;
    const match = visibleText.match(priceRegex);
    if (match && match[1]) {
      productInfo.price = match[1].replace(/,/g, '');
    }
  }

  return productInfo;
}

module.exports = {
  MAX_HTML_SIZE,
  isValidPriceValue,
  extractTitle,
  extractFirstTag,
  extractMetaContent,
  extractJsonLd,
  extractAllJsonLd,
  parseJsonLdSafely,
  extractJsonLdItems,
  parseProductSlugFromUrl,
  extractProductMetadata,
  removeElements,
  getBodyText,
  stripTags,
  unescapeHtml,
  regExpEscape,
  extractAttr
};
