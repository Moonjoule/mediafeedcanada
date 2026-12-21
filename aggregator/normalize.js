// Pure helpers: no network, no filesystem. Easy to test.

const SNIPPET_MAX = 200;

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
};

const decodeEntities = (text) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] === '#') {
      const num = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(num) && num > 0 && num <= 0x10ffff ? String.fromCodePoint(num) : '';
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });

// HTML -> plain text. Strips tags first, then decodes entities,
// so "&lt;script&gt;" ends up as literal text, never as markup.
export const toPlainText = (html = '') =>
  decodeEntities(
    String(html)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();

// WordPress appends "The post X appeared first on Y." to feed descriptions
const FOOTER = /\s*(The post\b.+?appeared first on\b.+|L[’']article\b.+?est apparu en premier sur\b.+)$/i;

// Some feeds cut the footer short ("... The post Title…"); only match after sentence punctuation
const CUT_FOOTER = /(?<=[.…!?”"’)])\s+The post\b.+$/i;

export const makeSnippet = (html, max = SNIPPET_MAX) => {
  const text = toPlainText(html).replace(FOOTER, '').replace(CUT_FOOTER, '');
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  // Prefer a word boundary unless it would throw away too much
  const trimmed = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${trimmed.replace(/[\s.,;:!?-]+$/, '')}…`;
};

// Returns a canonical http(s) URL string, or null if unusable.
// Rejects javascript:, data:, etc. so they can never reach an href.
export const canonicalUrl = (raw) => {
  let url;
  try {
    url = new URL(String(raw).trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$)/i.test(key)) url.searchParams.delete(key);
  }
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString();
};

// Returns an ISO string (UTC, no ms) or null.
export const toIsoDate = (raw) => {
  if (!raw) return null;
  const time = new Date(raw).getTime();
  if (!Number.isFinite(time)) return null;
  return new Date(time).toISOString().replace(/\.\d{3}Z$/, 'Z');
};

// Turns one rss-parser item into our item shape, or null if unusable.
export const normalizeItem = (sourceId, item, now = Date.now()) => {
  const url = canonicalUrl(item.link ?? item.guid ?? '');
  const title = toPlainText(item.title ?? '');
  const published = toIsoDate(item.isoDate ?? item.pubDate);
  if (!url || !title || !published) return null;
  // Ignore dates more than a day in the future (broken feeds)
  if (new Date(published).getTime() > now + 24 * 3600 * 1000) return null;
  const body = item.contentSnippet || item.summary || item.content || item['content:encoded'] || '';
  return { source: sourceId, title, url, published, snippet: makeSnippet(body) };
};

// Dedupe by canonical URL (first occurrence wins), sort newest first.
export const mergeItems = (items) => {
  const seen = new Set();
  const unique = [];
  for (const item of items) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    unique.push(item);
  }
  return unique.sort((a, b) => (a.published < b.published ? 1 : a.published > b.published ? -1 : 0));
};
