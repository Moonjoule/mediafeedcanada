// Fetches each outlet's icon ONCE, by hand, and stores a copy in public/icons/. Run: npm run icons
// Visitors' browsers never contact the outlets for icons; they load these copies from this site.
// Options: --only id,id   --dry-run (report only, write nothing)   --config path   --dir path
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { findCandidates, ICON_FILE, isPublicHttpUrl, isSafeSvg, MAX_RASTER_BYTES, MAX_SVG_BYTES, sniffType } from '../aggregator/icons.js';
import { validateConfig } from '../aggregator/config.js';

const TIMEOUT_MS = 10_000;
const MAX_PAGE_BYTES = 1_000_000;
const MAX_TRIES = 5;
const PAUSE_MS = 500;
const contactUrl = process.env.AGGREGATOR_CONTACT_URL ?? 'https://example.invalid/contact';
const USER_AGENT = `IndependentCanadianMediaStartPage/1.0 (+${contactUrl})`;

const get = async (url, maxBytes) => {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (!isPublicHttpUrl(res.url)) throw new Error(`redirected somewhere not public (${res.url})`);
  const declared = Number(res.headers.get('content-length'));
  if (declared > maxBytes) throw new Error(`too large (${declared} bytes)`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > maxBytes) throw new Error(`too large (${bytes.length} bytes)`);
  return bytes;
};

const checkIcon = (bytes) => {
  const type = sniffType(bytes);
  if (!type) throw new Error('not a PNG, WebP, ICO or SVG file');
  if (type === 'svg') {
    if (bytes.length > MAX_SVG_BYTES) throw new Error(`SVG over ${MAX_SVG_BYTES / 1024} KB`);
    if (!isSafeSvg(new TextDecoder().decode(bytes))) throw new Error('SVG contains scripts or external references');
  } else if (bytes.length > MAX_RASTER_BYTES) {
    throw new Error(`image over ${MAX_RASTER_BYTES / 1024} KB`);
  }
  return type;
};

const findIcon = async (feed) => {
  let candidates;
  if (typeof feed.icon === 'string') {
    if (!isPublicHttpUrl(feed.icon)) throw new Error('the "icon" override is not a public http(s) URL');
    candidates = [feed.icon];
  } else {
    const page = new TextDecoder().decode(await get(feed.site, MAX_PAGE_BYTES));
    candidates = findCandidates(page, feed.site);
  }
  const problems = [];
  for (const url of candidates.slice(0, MAX_TRIES)) {
    try {
      const bytes = await get(url, MAX_RASTER_BYTES);
      return { url, bytes, type: checkIcon(bytes) };
    } catch (err) {
      problems.push(`${url}: ${err.message}`);
    }
  }
  throw new Error(`no usable icon. Tried:\n      ${problems.join('\n      ') || '(none found)'}`);
};

const main = async () => {
  const { values } = parseArgs({
    options: {
      config: { type: 'string', default: 'feeds.config.json' },
      dir: { type: 'string', default: 'public/icons' },
      only: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
    },
  });
  const dry = values['dry-run'];
  const only = values.only ? new Set(values.only.split(',')) : null;
  const feeds = validateConfig(JSON.parse(await readFile(values.config, 'utf8')));
  const manifestPath = join(values.dir, 'icons.json');
  const manifest = await readFile(manifestPath, 'utf8').then(JSON.parse, () => ({}));
  if (!process.env.AGGREGATOR_CONTACT_URL) console.log('Note: AGGREGATOR_CONTACT_URL is not set, so outlets see a placeholder contact in the User-Agent.\n');
  await mkdir(values.dir, { recursive: true });

  const removeFiles = async (id) => {
    for (const name of await readdir(values.dir)) if (name.startsWith(`${id}.`) && ICON_FILE.test(name)) await rm(join(values.dir, name));
  };

  const report = { saved: [], failed: [], optedOut: [] };
  for (const feed of feeds) {
    if (only && !only.has(feed.id)) continue;
    if (feed.icon === false) {
      report.optedOut.push(feed.id);
      if (!dry) {
        await removeFiles(feed.id);
        delete manifest[feed.id];
      }
      console.log(`- ${feed.id}: opted out ("icon": false), any stored icon removed`);
      continue;
    }
    try {
      const { url, bytes, type } = await findIcon(feed);
      report.saved.push(feed.id);
      console.log(`+ ${feed.id}: ${type.toUpperCase()}, ${(bytes.length / 1024).toFixed(1)} KB  <-  ${url}`);
      if (!dry) {
        await removeFiles(feed.id); // a changed format must not leave the old file behind
        await writeFile(join(values.dir, `${feed.id}.${type}`), bytes);
        manifest[feed.id] = { file: `${feed.id}.${type}`, source: url, fetched: new Date().toISOString().slice(0, 10) };
      }
    } catch (err) {
      report.failed.push(feed.id);
      console.log(`! ${feed.id}: ${err.message}`);
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }

  if (!dry && !only) {
    // Outlets no longer enabled lose their stored icon too
    const active = new Set(feeds.map((f) => f.id));
    for (const id of Object.keys(manifest)) {
      if (!active.has(id)) {
        await removeFiles(id);
        delete manifest[id];
        console.log(`- ${id}: no longer enabled, stored icon removed`);
      }
    }
  }
  if (!dry) {
    const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
    await writeFile(manifestPath, `${JSON.stringify(sorted, null, 2)}\n`);
  }
  console.log(`\n${dry ? '(dry run, nothing written) ' : ''}${report.saved.length} found, ${report.failed.length} without a usable icon, ${report.optedOut.length} opted out.`);
  if (report.failed.length) console.log('Outlets without an icon show their letter tile. Set "icon" to a URL in feeds.config.json to point one at a better file.');
  console.log('Look at public/icons/ before committing. Each icon is the outlet\'s own logo: see "Outlet icons and rights" in the README.');
};

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
