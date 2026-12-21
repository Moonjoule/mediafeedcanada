import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { validateConfig } from './config.js';
import { findCandidates, iconPathFor, isPublicHttpUrl, isSafeSvg, sniffType } from './icons.js';
import { run } from './index.js';

const bytes = (...values) => Uint8Array.from(values);
const text = (s) => new TextEncoder().encode(s);

test('sniffType trusts the file bytes, not names or headers', () => {
  assert.equal(sniffType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0)), 'png');
  assert.equal(sniffType(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50)), 'webp');
  assert.equal(sniffType(bytes(0, 0, 1, 0, 1, 0)), 'ico');
  assert.equal(sniffType(text('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), 'svg');
  assert.equal(sniffType(text('<?xml version="1.0"?>\n<svg viewBox="0 0 1 1"/>')), 'svg');
  assert.equal(sniffType(text('<!doctype html><html><svg></svg>')), null, 'an HTML page is not an icon');
  assert.equal(sniffType(text('GIF89a')), null);
  assert.equal(sniffType(bytes()), null);
});

test('isSafeSvg refuses scripts and anything that reaches out', () => {
  assert.equal(isSafeSvg('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><use href="#a"/><path d="M0 0"/></svg>'), true);
  for (const bad of [
    '<svg><script>alert(1)</script></svg>',
    '<svg onload="alert(1)"></svg>',
    '<svg><foreignObject></foreignObject></svg>',
    '<svg><image href="https://tracker.example/x.png"/></svg>',
    '<svg><image xlink:href="data:image/png;base64,AAAA"/></svg>',
    '<svg><rect style="fill:url(https://x.example/a)"/></svg>',
    '<svg><style>@import "https://x.example/a.css"</style></svg>',
    '<!DOCTYPE svg [<!ENTITY a "b">]><svg/>',
    '<svg><a href="javascript:alert(1)"/></svg>',
  ]) {
    assert.equal(isSafeSvg(bad), false, bad);
  }
});

test('isPublicHttpUrl refuses local and private addresses', () => {
  for (const ok of ['https://example.org/a.png', 'http://example.org/', 'https://8.8.8.8/x']) assert.equal(isPublicHttpUrl(ok), true, ok);
  for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'https://localhost/a', 'http://127.0.0.1/', 'http://10.0.0.5/', 'http://192.168.1.1/', 'http://172.16.0.1/', 'http://169.254.169.254/', 'http://[::1]/', 'https://printer.local/', 'https://user:pw@example.org/', 'not a url']) {
    assert.equal(isPublicHttpUrl(bad), false, bad);
  }
});

test('findCandidates ranks touch icons, then SVG, then sized PNGs, and ends with /favicon.ico', () => {
  const html = `<head>
    <link rel="icon" href="/small.png" sizes="16x16">
    <link rel="shortcut icon" href="/old.ico">
    <link rel="icon" type="image/svg+xml" href="/logo.svg">
    <link rel="apple-touch-icon" sizes="180x180" href="/touch-180.png">
    <link rel="apple-touch-icon" href="https://cdn.example.org/touch.png">
    <link rel="mask-icon" href="/mask.svg">
    <link rel="icon" href="http://127.0.0.1/evil.png">
    <link rel='icon' href='/single-quoted.png' sizes='64x64'>
  </head>`;
  assert.deepEqual(findCandidates(html, 'https://outlet.example/section/'), [
    'https://outlet.example/touch-180.png',
    'https://cdn.example.org/touch.png',
    'https://outlet.example/logo.svg',
    'https://outlet.example/single-quoted.png',
    'https://outlet.example/small.png',
    'https://outlet.example/old.ico',
    'https://outlet.example/favicon.ico',
  ]);
  assert.deepEqual(findCandidates('<link rel="icon" href="/i.png?fit=180%2C180&#038;ssl=1&amp;x=2">', 'https://o.example'), ['https://o.example/i.png?fit=180%2C180&ssl=1&x=2', 'https://o.example/favicon.ico'], 'HTML entities in hrefs are decoded');
  assert.deepEqual(findCandidates('<html></html>', 'https://outlet.example'), ['https://outlet.example/favicon.ico']);
});

test('iconPathFor: manifest file only if well-formed, and "icon: false" always wins', () => {
  const manifest = { a: { file: 'a.png' }, b: { file: '../b.png' }, c: { file: 'c.exe' } };
  assert.equal(iconPathFor({ id: 'a' }, manifest), 'icons/a.png');
  assert.equal(iconPathFor({ id: 'a', icon: false }, manifest), null, 'opted out');
  assert.equal(iconPathFor({ id: 'a', icon: 'https://x.example/i.png' }, manifest), 'icons/a.png', 'a URL override only changes what the script fetches');
  assert.equal(iconPathFor({ id: 'b' }, manifest), null, 'path tricks refused');
  assert.equal(iconPathFor({ id: 'c' }, manifest), null);
  assert.equal(iconPathFor({ id: 'd' }, manifest), null);
  assert.equal(iconPathFor({ id: 'a' }, undefined), null);
});

test('config: icon must be false or an http(s) URL', () => {
  const base = { id: 'x', name: 'X', site: 'https://x.example', feed: 'https://x.example/rss', language: 'en', tags: [], type: 'article', maxItems: 2, enabled: true };
  assert.doesNotThrow(() => validateConfig({ feeds: [base] }));
  assert.doesNotThrow(() => validateConfig({ feeds: [{ ...base, icon: false }] }));
  assert.doesNotThrow(() => validateConfig({ feeds: [{ ...base, icon: 'https://x.example/i.png' }] }));
  for (const icon of [true, 'icons/x.png', 'javascript:alert(1)', 5]) assert.throws(() => validateConfig({ feeds: [{ ...base, icon }] }), /icon must be/, String(icon));
});

test('aggregator writes icon paths into feed.json only for outlets with a stored, allowed icon', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'agg-icons-'));
  const mk = (id, extra = {}) => ({ id, name: id, language: 'en', site: `https://${id}.example.invalid`, feed: `https://${id}.example.invalid/rss`, tags: [], type: 'article', maxItems: 2, enabled: true, ...extra });
  const configPath = join(dir, 'config.json');
  await writeFile(configPath, JSON.stringify({ feeds: [mk('with-icon'), mk('opted-out', { icon: false }), mk('no-icon')] }));
  const iconsPath = join(dir, 'icons.json');
  await writeFile(iconsPath, JSON.stringify({ 'with-icon': { file: 'with-icon.png' }, 'opted-out': { file: 'opted-out.png' } }));
  const feedXml = '<?xml version="1.0"?><rss version="2.0"><channel><title>T</title><item><title>A story</title><link>https://x.example.invalid/a</link><pubDate>Mon, 21 Dec 2026 15:00:00 GMT</pubDate></item></channel></rss>';
  const fetchImpl = async () => new Response(feedXml, { status: 200 });
  const { output } = await run({ configPath, outPath: join(dir, 'feed.json'), statePath: join(dir, 'state.json'), iconsPath, now: Date.parse('2026-12-21T16:00:00Z'), fetchImpl });
  const byId = Object.fromEntries(output.sources.map((s) => [s.id, s]));
  assert.equal(byId['with-icon'].icon, 'icons/with-icon.png');
  assert.equal('icon' in byId['opted-out'], false);
  assert.equal('icon' in byId['no-icon'], false);
});
