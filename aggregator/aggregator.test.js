import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { validateConfig } from './config.js';
import { run } from './index.js';
import { canonicalUrl, makeSnippet, mergeItems, toPlainText } from './normalize.js';

const NOW = Date.parse('2026-12-21T16:00:00Z');

const rss = (items) => `<?xml version="1.0"?><rss version="2.0"><channel><title>Made Up</title>${items
  .map((i) => `<item><title>${i.title}</title><link>${i.link}</link><pubDate>${i.date}</pubDate><description>${i.desc ?? ''}</description></item>`)
  .join('')}</channel></rss>`;

const response = (status, body = '', headers = {}) => new Response(status === 304 ? null : body, { status, headers });

const feedCfg = (id, extra = {}) => ({
  id, name: id, language: 'en', site: `https://${id}.example.invalid`, feed: `https://${id}.example.invalid/rss`,
  tags: [], type: 'article', maxItems: 2, enabled: true, ...extra,
});

const setup = async (feeds) => {
  const dir = await mkdtemp(join(tmpdir(), 'agg-'));
  const configPath = join(dir, 'config.json');
  await writeFile(configPath, JSON.stringify({ feeds }));
  return { configPath, outPath: join(dir, 'feed.json'), statePath: join(dir, 'state.json') };
};

test('toPlainText strips markup and never decodes entities into tags', () => {
  assert.equal(toPlainText('<p>Hi &amp; <b>bye</b></p><script>x()</script>'), 'Hi & bye');
  assert.equal(toPlainText('&lt;script&gt;alert(1)&lt;/script&gt;'), '<script>alert(1)</script>');
});

test('makeSnippet truncates to 200 chars max', () => {
  const out = makeSnippet('word '.repeat(100));
  assert.ok(out.length <= 200);
  assert.ok(out.endsWith('…'));
});

test('makeSnippet removes WordPress "appeared first on" footers', () => {
  assert.equal(makeSnippet('<p>Body text.</p><p>The post A Title appeared first on Site.</p>'), 'Body text.');
  assert.equal(makeSnippet('Gathered for the rally of the... The post Nail salon workers…'), 'Gathered for the rally of the...');
  assert.equal(makeSnippet('Critics said the post office was closed.'), 'Critics said the post office was closed.');
  assert.equal(makeSnippet('Corps. L’article Un titre est apparu en premier sur Site.'), 'Corps.');
});

test('canonicalUrl drops tracking, fragments, trailing slash; rejects non-http', () => {
  assert.equal(canonicalUrl('https://a.example/x/?utm_source=z&id=1#top'), 'https://a.example/x?id=1');
  assert.equal(canonicalUrl('javascript:alert(1)'), null);
  assert.equal(canonicalUrl('not a url'), null);
});

test('mergeItems dedupes by url and sorts newest first', () => {
  const merged = mergeItems([
    { url: 'https://a/1', published: '2026-01-01T00:00:00Z' },
    { url: 'https://a/2', published: '2026-03-01T00:00:00Z' },
    { url: 'https://a/1', published: '2026-02-01T00:00:00Z' },
  ]);
  assert.deepEqual(merged.map((i) => i.url), ['https://a/2', 'https://a/1']);
});

test('validateConfig reports problems and ignores placeholder URLs on disabled feeds', () => {
  assert.throws(() => validateConfig({ feeds: [feedCfg('Bad Id')] }), /kebab/);
  assert.throws(() => validateConfig({ feeds: [feedCfg('a', { language: 'English!' })] }), /BCP 47/);
  const ok = validateConfig({ feeds: [feedCfg('a'), feedCfg('b', { enabled: false, feed: 'TODO' })] });
  assert.equal(ok.length, 1);
});

test('support link: optional, https only, published only when set', async () => {
  for (const support of ['http://a.example.invalid/give', 'javascript:alert(1)', 'TODO', 7]) {
    assert.throws(() => validateConfig({ feeds: [feedCfg('a', { support })] }), /support must be/);
  }
  const support = 'https://a.example.invalid/give';
  const paths = await setup([feedCfg('a', { support }), feedCfg('b', { support: null }), feedCfg('c')]);
  const { output } = await run({ ...paths, now: NOW, fetchImpl: async () => response(200, rss([])) });
  assert.equal(output.sources[0].support, support);
  assert.ok(!('support' in output.sources[1]) && !('support' in output.sources[2]));
});

test('one failing feed does not break the run; its last good items are kept', async () => {
  const paths = await setup([feedCfg('good'), feedCfg('flaky')]);
  const body = (host) => rss([
    { title: 'One', link: `https://${host}/1?utm_medium=a`, date: 'Mon, 21 Dec 2026 12:00:00 GMT', desc: '<p>Hello</p>' },
    { title: 'Two', link: `https://${host}/2`, date: 'Sun, 20 Dec 2026 12:00:00 GMT' },
    { title: 'Three', link: `https://${host}/3`, date: 'Sat, 19 Dec 2026 12:00:00 GMT' },
  ]);

  const first = await run({ ...paths, now: NOW, fetchImpl: async (url) => response(200, body(new URL(url).host), { etag: '"v1"' }) });
  assert.equal(first.output.items.length, 4, 'maxItems 2 per source x 2 sources');

  // Second run, well past any backoff: flaky now 500s, good sends 304 for its etag
  const later = NOW + 3600_000;
  const second = await run({
    ...paths,
    now: later,
    fetchImpl: async (url, opts) => {
      if (url.includes('flaky')) return response(500);
      assert.equal(opts.headers['If-None-Match'], '"v1"');
      assert.match(opts.headers['User-Agent'], /\+https?:/);
      return response(304);
    },
  });
  const flaky = second.output.sources.find((s) => s.id === 'flaky');
  assert.equal(flaky.lastFetchOk, false);
  assert.equal(flaky.language, 'en');
  assert.equal(second.output.items.filter((i) => i.source === 'flaky').length, 2, 'last good items kept');
  assert.equal(second.output.sources.find((s) => s.id === 'good').lastFetchOk, true);

  const written = JSON.parse(await readFile(paths.outPath, 'utf8'));
  assert.equal(written.generated, '2026-12-21T17:00:00Z');
  assert.match(written.items[0].url, /^https:\/\/(good|flaky)\.example\.invalid\/1$/);
  assert.equal(written.items[0].snippet, 'Hello');
});

test('a failed feed is not retried while backing off', async () => {
  const paths = await setup([feedCfg('flaky')]);
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return response(429, '', { 'retry-after': '7200' }); };
  await run({ ...paths, now: NOW, fetchImpl });
  await run({ ...paths, now: NOW + 3600_000, fetchImpl });
  assert.equal(calls, 1);
  await run({ ...paths, now: NOW + 7300_000, fetchImpl });
  assert.equal(calls, 2);
});

test('network errors and garbage XML are contained', async () => {
  const paths = await setup([feedCfg('down'), feedCfg('junk')]);
  const { output } = await run({
    ...paths,
    now: NOW,
    fetchImpl: async (url) => {
      if (url.includes('down')) throw new TypeError('fetch failed');
      return response(200, '<html>not a feed');
    },
  });
  assert.deepEqual(output.sources.map((s) => s.lastFetchOk), [false, false]);
  assert.equal(output.items.length, 0);
});
