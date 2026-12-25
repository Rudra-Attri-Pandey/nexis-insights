'use strict';

// Lightweight HTML metadata extraction — dependency-free replacement for cheerio.
// Uses regex/string operations only. Avoids css-what, domutils, parse5,
// htmlparser2, cheerio-select and all their transitive CVEs.
//
// Functions are intentionally narrow: title, h1, meta tags, JSON-LD,
// body text, and element removal. This covers the metadata extraction
// used by the /api/analyze scraping path without a full DOM parser.

// Escape a string for safe use in a regex character class / literal.
function regExpEscape(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Extract the text content of the first <title> element.
function extractTitle(html) {
  if (typeof html !== 'string') return null;
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? m[1].replace(/<[^>]*>/g, '').trim() : null;
}

// Extract the text content of the first occurrence of a given tag (e.g. 'h1').
function extractFirstTag(html, tagName) {
  if (typeof html !== 'string') return null;
  const tag = regExpEscape(tagName);
  const m = html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return m ? m[1].replace(/<[^>]*>/g, '').trim() : null;
}

// Extract the `content` attribute of a <meta> element matched by property or name.
function extractMetaContent(html, attr, value) {
  if (typeof html !== 'string') return null;
  const escaped = regExpEscape(value);
  // Match: <meta ... property="value" ... content="..."> (any attribute order)
  const m = html.match(
    new RegExp(
      `<meta[^>]+(?:${regExpEscape(attr)})\\s*=\\s*['"]${escaped}['"][^>]+content\\s*=\\s*['"]([^'"]*)['"]`,
      'i'
    )
  );
  return m ? m[1] : null;
}

// Extract the inner HTML of the first <script type="application/ld+json"> element.
function extractJsonLd(html) {
  if (typeof html !== 'string') return null;
  const m = html.match(/<script[^>]+type\s*=\s*['"]application\/ld\+json['"][^>]*>([\s\S]*?)<\/script>/i);
  return m ? m[1] : null;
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

// Extract the text content of the <body> element (tags stripped, whitespace collapsed).
function getBodyText(html) {
  if (typeof html !== 'string') return '';
  const m = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const inner = m ? m[1] : html;
  return stripTags(inner).replace(/\s+/g, ' ').trim();
}

// Strip all HTML tags from a string.
function stripTags(html) {
  if (typeof html !== 'string') return '';
  return html.replace(/<[^>]*>/g, ' ');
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
    .replace(/&nbsp;/g, ' ');
}

module.exports = {
  extractTitle,
  extractFirstTag,
  extractMetaContent,
  extractJsonLd,
  removeElements,
  getBodyText,
  stripTags,
  unescapeHtml
};
