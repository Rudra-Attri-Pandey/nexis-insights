'use strict';

// Lightweight HTML metadata extraction — dependency-free replacement for cheerio.
// Uses regex/string operations only. Avoids css-what, domutils, parse5,
// htmlparser2, cheerio-select and all their transitive CVEs.
//
// Functions are intentionally narrow: title, h1, meta tags, JSON-LD,
// body text, and element removal. This covers the metadata extraction
// used by the /api/analyze scraping path without a full DOM parser.

// Escape a string for safe use in a regex literal.
function regExpEscape(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Unescape common HTML entities in text.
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
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

// Strip all HTML tags from a string.
function stripTags(html) {
  if (typeof html !== 'string') return '';
  return html.replace(/<[^>]*>/g, ' ');
}

// Extract the text content of the first <title> element.
function extractTitle(html) {
  if (typeof html !== 'string') return null;
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? unescapeHtml(m[1].replace(/<[^>]*>/g, '').trim()) : null;
}

// Extract the text content of the first occurrence of a given tag (e.g. 'h1').
function extractFirstTag(html, tagName) {
  if (typeof html !== 'string') return null;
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
    new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*(['"])([^\\1]*?)\\1`, 'i')
  );
  if (m) return unescapeHtml(m[2]);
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
  if (typeof html !== 'string') return null;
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
function extractAllJsonLd(html) {
  if (typeof html !== 'string') return [];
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
  if (typeof html !== 'string') return '';
  const m = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const inner = m ? m[1] : html;
  return stripTags(inner).replace(/\s+/g, ' ').trim();
}

// Remove all elements matching the given tag names and return the remaining HTML.
function removeElements(html, tagNames) {
  if (typeof html !== 'string') return html;
  let result = html;
  for (const tag of tagNames) {
    const tagEscaped = regExpEscape(tag);
    result = result.replace(new RegExp(`<${tagEscaped}[\\s\\S]*?<\\/${tagEscaped}>`, 'gi'), '');
  }
  return result;
}

module.exports = {
  extractTitle,
  extractFirstTag,
  extractMetaContent,
  extractJsonLd,
  extractAllJsonLd,
  parseJsonLdSafely,
  extractJsonLdItems,
  removeElements,
  getBodyText,
  stripTags,
  unescapeHtml,
  regExpEscape,
  extractAttr
};
