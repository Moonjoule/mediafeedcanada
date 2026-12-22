import { appendFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import Parser from 'rss-parser';
import { loadConfig } from './config.js';
import { iconPathFor } from './icons.js';
import { mergeItems, normalizeItem, toIsoDate } from './normalize.js';
import { loadState, saveState, writeJsonAtomic } from './state.js';

const TIMEOUT_MS = 10_000;
const MAX_BODY_CHARS = 5_000_000;
const BACKOFF_BASE_MS = 30 * 60 * 1000;
const BACKOFF_MAX_MS = 24 * 3600 * 1000;

const contactUrl = process.env.AGGREGATOR_CONTACT_URL ?? 'https://example.invalid/contact';
const USER_AGENT = `IndependentCanadianMediaStartPage/1.0 (+${contactUrl})`;

const backoffMs = (failures, retryAfterSec) => {
  if (retryAfterSec > 0) return Math.min(retryAfterSec * 1000, BACKOFF_MAX_MS);
  return Math.min(BACKOFF_BASE_MS * 2 ** (failures - 1), BACKOFF_MAX_MS);
};

class FetchError extends Error {
  constructor(message, { retryAfterSec = 0 } = {}) {
    super(message);
    this.retryAfterSec = retryAfterSec;
  }
}

// One polite, conditional GET. Returns { notModified } or { text, etag, lastModified }.
const fetchFeed = async (feed, prev, fetchImpl) => {
  const headers = {
    'User-Agent': USER_AGENT,
    Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5',
  };
  if (prev.etag) headers['If-None-Match'] = prev.etag;
  if (prev.lastModified) headers['If-Modified-Since'] = prev.lastModified;

  let res;
  try {
    res = await fetchImpl(feed.feed, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    throw new FetchError(err?.name === 'TimeoutError' ? `timeout after ${TIMEOUT_MS}ms` : `network error: ${err?.message}`);
  }
  if (res.status === 304) return { notModified: true };
  if (!res.ok) {
    throw new FetchError(`HTTP ${res.status}`, { retryAfterSec: res.status === 429 ? Number(res.headers.get('retry-after')) || 0 : 0 });
  }
  const text = await res.text();
  if (text.length > MAX_BODY_CHARS) throw new FetchError('response too large');
  return { text, etag: res.headers.get('etag'), lastModified: res.headers.get('last-modified') };
};

const refreshSource = async (feed, prev, now, fetchImpl, parser) => {
  const next = { ...prev };
  // Still backing off from earlier failures: do not touch the outlet
  if (prev.nextTry && now < new Date(prev.nextTry).getTime()) {
    return { state: next, log: `${feed.id}: backing off until ${prev.nextTry}` };
  }
  try {
    const result = await fetchFeed(feed, prev, fetchImpl);
    if (!result.notModified) {
      const parsed = await parser.parseString(result.text);
      const raw = parsed.items ?? [];
      const items = mergeItems(raw.map((item) => normalizeItem(feed.id, item, now)).filter(Boolean)).slice(0, feed.maxItems);
      if (raw.length > 0 && items.length === 0) throw new FetchError('feed had items but none were usable');
      next.items = items;
      next.etag = result.etag ?? null;
      next.lastModified = result.lastModified ?? null;
    }
    Object.assign(next, { lastFetchOk: true, failures: 0, nextTry: null, lastFetched: toIsoDate(now) });
    return { state: next, log: `${feed.id}: ${result.notModified ? 'not modified' : `ok (${next.items.length} items)`}` };
  } catch (err) {
    const failures = (prev.failures ?? 0) + 1;
    Object.assign(next, {
      lastFetchOk: false,
      failures,
      nextTry: toIsoDate(now + backoffMs(failures, err.retryAfterSec)),
    });
    return { state: next, failed: true, log: `${feed.id}: FAILED (${err.message}), failure #${failures}, next try ${next.nextTry}` };
  }
};

// Which outlets have a stored icon (written by scripts/fetch-icons.js). Missing or broken means no icons, never a failed run.
const loadIconManifest = async (path) => {
  if (!path) return {};
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return {};
  }
};

export const run = async ({ configPath, outPath, statePath, iconsPath, now = Date.now(), fetchImpl = fetch }) => {
  const feeds = await loadConfig(configPath);
  const icons = await loadIconManifest(iconsPath);
  const previous = await loadState(statePath);
  const parser = new Parser();
  const sources = {};
  const log = [];

  // Sequential on purpose: polite, and one run is only a handful of requests
  for (const feed of feeds) {
    const { state, log: line } = await refreshSource(feed, previous.sources[feed.id] ?? {}, now, fetchImpl, parser);
    sources[feed.id] = state;
    log.push(line);
  }

  const output = {
    generated: toIsoDate(now),
    sources: feeds.map((feed) => ({
      id: feed.id,
      name: feed.name,
      site: feed.site,
      ...(feed.support && { support: feed.support }),
      tags: feed.tags,
      language: feed.language ?? 'en',
      ...(iconPathFor(feed, icons) && { icon: iconPathFor(feed, icons) }),
      lastFetchOk: sources[feed.id].lastFetchOk ?? false,
      lastFetched: sources[feed.id].lastFetched ?? null,
    })),
    items: mergeItems(feeds.flatMap((feed) => sources[feed.id].items ?? [])),
  };

  await writeJsonAtomic(outPath, output);
  // Sources no longer enabled are dropped from state, so stale items cannot linger
  await saveState(statePath, { sources });
  return { output, log };
};

const main = async () => {
  // In CI a real contact URL is mandatory: outlets must be able to reach whoever is fetching their feed
  if (process.env.GITHUB_ACTIONS && !/^https?:\/\//.test(process.env.AGGREGATOR_CONTACT_URL ?? '')) {
    throw new Error('Set the AGGREGATOR_CONTACT_URL repository variable to an http(s) contact page before running in CI.');
  }
  const { values } = parseArgs({
    options: {
      config: { type: 'string', default: 'feeds.config.json' },
      out: { type: 'string', default: 'public/feed.json' },
      state: { type: 'string', default: '.state/state.json' },
      icons: { type: 'string', default: 'public/icons/icons.json' },
    },
  });
  const { output, log } = await run({ configPath: values.config, outPath: values.out, statePath: values.state, iconsPath: values.icons });
  const failing = output.sources.filter((s) => !s.lastFetchOk);
  const summary = [
    `Generated ${output.generated}: ${output.items.length} items from ${output.sources.length} sources, ${failing.length} failing.`,
    ...log,
  ].join('\n');
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `\`\`\`\n${summary}\n\`\`\`\n`);
  }
  // Safety gate: never deploy an empty page over a good one
  if (output.sources.length > 0 && output.items.length === 0) {
    throw new Error('Every source failed and no items are available; refusing to publish an empty feed.');
  }
};

// Only run when executed directly, not when imported by tests
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    // A broken config or unwritable output fails the run; a single bad feed never reaches here
    console.error(err.message);
    process.exit(1);
  });
}
