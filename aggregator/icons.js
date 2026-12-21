// Pure helpers for outlet icons: no network, no filesystem. Used by scripts/fetch-icons.js and the aggregator.

export const MAX_RASTER_BYTES = 200 * 1024;
export const MAX_SVG_BYTES = 50 * 1024;
export const ICON_FILE = /^[a-z0-9]+(-[a-z0-9]+)*\.(png|webp|ico|svg)$/;

const startsWith = (bytes, signature, offset = 0) => signature.every((byte, i) => bytes[offset + i] === byte);

// Decides the type from the file's own bytes, never from the URL or the Content-Type the outlet sent
export const sniffType = (bytes) => {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'webp';
  if (startsWith(bytes, [0x00, 0x00, 0x01, 0x00])) return 'ico';
  const head = new TextDecoder().decode(bytes.slice(0, 512)).replace(/^\uFEFF/, '').trimStart();
  if (/^(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) return 'svg';
  return null;
};

// An SVG shown through <img> cannot run script, but we still refuse anything that could
// reach out, embed, or run, so the file stays inert if it is ever opened on its own.
export const isSafeSvg = (text) =>
  !/<script|<foreignObject|<iframe|<object|<embed|<!ENTITY|<!DOCTYPE[^>]*\[|@import|javascript:|\son[a-z]+\s*=|url\(\s*["']?\s*(https?:|data:|\/\/)|\b(xlink:)?href\s*=\s*["']\s*(?!#)/i.test(text);

// Only public web addresses: a page that points its icon at localhost or a private network is refused
export const isPublicHttpUrl = (value) => {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (host.includes(':')) return !/^(::1?$|f[cd]|fe[89ab])/.test(host); // IPv6: loopback, unique-local, link-local
  const v4 = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return !(a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168));
  }
  return true;
};

// HTML writes & inside attribute values as &amp; or &#038;; a URL must be read with them decoded
const decodeAttr = (value) => value.replace(/&(amp|#38|#038|#x26);/gi, '&');

const attrsOf = (tag) => {
  const out = {};
  for (const [, name, dq, sq] of tag.matchAll(/([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) out[name.toLowerCase()] = decodeAttr(dq ?? sq);
  return out;
};

const sizeOf = (sizes = '') => Math.max(0, ...[...sizes.matchAll(/(\d+)x\d+/gi)].map((m) => Number(m[1])));

// Looks through a homepage's <link> tags and ranks icon candidates: big touch icons first (they stay sharp
// at tile size), then SVG, then sized PNGs, then anything else, and /favicon.ico last.
export const findCandidates = (html, baseUrl) => {
  const found = new Map();
  const add = (href, score) => {
    let url;
    try {
      url = new URL(href, baseUrl).href;
    } catch {
      return;
    }
    if (isPublicHttpUrl(url) && !(found.get(url) >= score)) found.set(url, score);
  };
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const { rel = '', href, sizes, type = '' } = attrsOf(tag);
    if (!href) continue;
    const tokens = rel.toLowerCase().split(/\s+/);
    const size = sizeOf(sizes);
    if (tokens.includes('apple-touch-icon') || tokens.includes('apple-touch-icon-precomposed')) add(href, 1000 + size);
    else if (tokens.includes('icon')) add(href, type.includes('svg') || /\.svg(\?|$)/i.test(href) ? 900 : 100 + size);
  }
  add('/favicon.ico', 1);
  return [...found].sort((a, b) => b[1] - a[1]).map(([url]) => url);
};

// What the aggregator puts in feed.json: "icons/<file>" if the manifest lists a well-formed file, else nothing.
// `icon: false` in the config is an opt-out and wins over any file on disk.
export const iconPathFor = (feed, manifest) => {
  if (feed.icon === false) return null;
  const file = manifest?.[feed.id]?.file;
  return typeof file === 'string' && ICON_FILE.test(file) ? `icons/${file}` : null;
};
