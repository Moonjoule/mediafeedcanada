import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fitWithin, isAcceptableImage, MAX_FILE_BYTES } from '../public/js/background.js';
import { parseFeed } from '../public/js/feed.js';
import { DEFAULTS, loadPrefs, parseCustomShortcut, sanitizePrefs, savePrefs, SCHEME_MIN_OPACITY } from '../public/js/prefs.js';
import { buildSections, filterItems, shortcutIds, shortcutSlots } from '../public/js/view.js';
import { formatTime, remainingSeconds } from '../public/js/widgets.js';

const sources = [
  { id: 'a', name: 'Alpha', tags: ['left'] },
  { id: 'b', name: 'Beta', tags: ['climate'] },
  { id: 'c', name: 'Gamma', tags: ['left', 'climate'] },
];
const sourceById = new Map(sources.map((s) => [s.id, s]));
const items = [
  { source: 'b', url: 'u1', published: '2026-12-21T10:00:00Z' },
  { source: 'a', url: 'u2', published: '2026-12-21T09:00:00Z' },
  { source: 'c', url: 'u3', published: '2026-12-21T08:00:00Z' },
  { source: 'a', url: 'u4', published: '2026-12-20T08:00:00Z' },
];
const prefs = (patch = {}) => ({ ...DEFAULTS, hidden: [], pinned: [], tags: [], ...patch });

test('sanitizePrefs repairs garbage and enforces enums', () => {
  assert.deepEqual(sanitizePrefs(null), { ...DEFAULTS, hidden: [], pinned: [], tags: [] });
  const out = sanitizePrefs({ group: 'evil', view: 7, hidden: ['a', 'a', 3, ''], pinned: ['a', 'b'], tags: 'nope' });
  assert.equal(out.group, 'none');
  assert.equal(out.view, 'cards');
  assert.equal(out.shortcuts, true, 'shortcuts default on');
  assert.equal(sanitizePrefs({ shortcuts: 'no' }).shortcuts, true);
  assert.equal(sanitizePrefs({ shortcuts: false }).shortcuts, false);
  assert.equal(sanitizePrefs({ density: 'compact' }).view, 'headlines', 'old compact density migrates');
  assert.equal(sanitizePrefs({ density: 'compact', view: 'cards' }).view, 'cards');
  assert.deepEqual(out.hidden, ['a']);
  assert.deepEqual(out.pinned, ['b'], 'hidden outlet cannot also be pinned');
  assert.deepEqual(out.tags, []);
});

test('storage that throws never breaks load or save', () => {
  const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  globalThis.localStorage = blocked;
  assert.equal(savePrefs(DEFAULTS), false);
  assert.deepEqual(loadPrefs().hidden, []);
  delete globalThis.localStorage;
  assert.equal(savePrefs(DEFAULTS), false, 'no localStorage at all');
  assert.equal(loadPrefs().group, 'none');
});

test('storage round-trips and tolerates corrupt JSON', () => {
  const store = {};
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  assert.equal(savePrefs(prefs({ group: 'outlet', hidden: ['a'] })), true);
  assert.equal(loadPrefs().group, 'outlet');
  store['feedPrefs.v1'] = '{not json';
  assert.equal(loadPrefs().group, 'none');
  delete globalThis.localStorage;
});

test('filterItems hides outlets and matches ANY selected tag', () => {
  assert.equal(filterItems(items, sourceById, prefs()).length, 4);
  assert.deepEqual(filterItems(items, sourceById, prefs({ hidden: ['a'] })).map((i) => i.url), ['u1', 'u3']);
  assert.deepEqual(filterItems(items, sourceById, prefs({ tags: ['climate'] })).map((i) => i.url), ['u1', 'u3']);
  assert.deepEqual(filterItems(items, sourceById, prefs({ tags: ['left', 'climate'] })).length, 4);
});

test('buildSections: flat, pinned split, and grouped views', () => {
  assert.deepEqual(buildSections([], sourceById, prefs()), []);
  assert.equal(buildSections(items, sourceById, prefs())[0].heading, null);

  const pinned = buildSections(items, sourceById, prefs({ pinned: ['c'] }));
  assert.deepEqual(pinned.map((s) => s.heading), ['Pinned', 'Latest']);
  assert.deepEqual(pinned[0].items.map((i) => i.url), ['u3']);

  const grouped = buildSections(items, sourceById, prefs({ group: 'outlet', pinned: ['c'] }));
  assert.deepEqual(grouped.map((s) => s.heading), ['Gamma (pinned)', 'Beta', 'Alpha']);
  assert.deepEqual(grouped[2].items.map((i) => i.url), ['u2', 'u4']);
});

test('widgets pref: defaults off, cleans bad values', async () => {
  assert.deepEqual(sanitizePrefs(null).widgets, []);
  assert.deepEqual(sanitizePrefs({ widgets: ['clock', 'clock', 4, ''] }).widgets, ['clock']);
  assert.deepEqual(sanitizePrefs({ widgets: 'clock' }).widgets, []);
});

test('pomodoro helpers: formatTime and deadline-based remaining seconds', () => {
  assert.equal(formatTime(25 * 60), '25:00');
  assert.equal(formatTime(61), '01:01');
  assert.equal(formatTime(-5), '00:00');
  assert.equal(remainingSeconds(10_000, 8_500), 2, 'rounds up so 00:00 only shows at the deadline');
  assert.equal(remainingSeconds(10_000, 12_000), 0);
});

test('shortcuts: prefilled with the first three until chosen, then the saved list is used in order', () => {
  const linked = [
    { id: 'a', name: 'Alpha', site: 'https://a.example' },
    { id: 'b', name: 'Beta', site: 'javascript:alert(1)' },
    { id: 'c', name: 'Gamma', site: 'http://c.example' },
    { id: 'd', name: 'Delta' },
    { id: 'e', name: 'Epsilon', site: 'https://e.example' },
    { id: 'f', name: 'Zeta', site: 'https://f.example' },
  ];
  const slotIds = (p) => shortcutSlots(linked, p).map((s) => s?.id ?? null);
  // Prefill skips unsafe or missing sites and ignores pinning and hiding
  assert.deepEqual(shortcutIds(linked, prefs()), ['a', 'c', 'e']);
  assert.deepEqual(shortcutIds(linked, prefs({ pinned: ['f'], hidden: ['a'] })), ['a', 'c', 'e']);
  // Chosen list: order kept, hidden outlets allowed, unsafe and unknown ids dropped
  assert.deepEqual(shortcutIds(linked, prefs({ shortcutIds: ['f', 'b', 'zzz', 'a'], hidden: ['a'] })), ['f', 'a']);
  assert.deepEqual(shortcutIds(linked, prefs({ shortcutIds: [] })), [], 'an emptied list stays empty');
  // The row always has 6 places
  assert.deepEqual(slotIds(prefs()), ['a', 'c', 'e', null, null, null]);
  assert.equal(shortcutSlots([], prefs()).length, 6);
});

test('shortcutIds pref: null by default, array cleaned and capped at 6', () => {
  assert.equal(sanitizePrefs(null).shortcutIds, null);
  assert.equal(sanitizePrefs({ shortcutIds: 'a' }).shortcutIds, null);
  assert.deepEqual(sanitizePrefs({ shortcutIds: ['a', 'a', 3, 'b'] }).shortcutIds, ['a', 'b']);
  assert.equal(sanitizePrefs({ shortcutIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] }).shortcutIds.length, 6);
});

test('parseCustomShortcut: plain http(s) links only, trimmed and capped', () => {
  const ok = parseCustomShortcut('  My Site  ', ' https://example.org/path?q=1 ');
  assert.equal(ok.name, 'My Site');
  assert.equal(ok.url, 'https://example.org/path?q=1');
  assert.match(ok.id, /^custom:[a-z0-9]+$/);
  assert.equal(parseCustomShortcut('x', 'javascript:alert(1)'), null);
  assert.equal(parseCustomShortcut('x', 'data:text/html,hi'), null);
  assert.equal(parseCustomShortcut('x', 'ftp://example.org'), null);
  assert.equal(parseCustomShortcut('x', 'https://user:pw@example.org'), null, 'no embedded credentials');
  assert.equal(parseCustomShortcut('x', 'not a url'), null);
  assert.equal(parseCustomShortcut('   ', 'https://example.org'), null, 'name required');
  assert.equal(parseCustomShortcut('x', 'https://example.org/' + 'a'.repeat(2100)), null, 'address length capped');
  assert.equal([...parseCustomShortcut('n'.repeat(100), 'https://example.org').name].length, 40);
  assert.equal(parseCustomShortcut('a\u0000b', 'https://example.org').name, 'ab', 'control characters removed');
});

test('customShortcuts: repaired on read and shown in the shortcut slots', () => {
  const bad = [
    { id: 'custom:ok1', name: 'Good', url: 'https://good.example' },
    { id: 'custom:ok1', name: 'Dup', url: 'https://dup.example' },
    { id: 'nope', name: 'Bad id', url: 'https://x.example' },
    { id: 'custom:evil', name: 'Evil', url: 'javascript:alert(1)' },
    null,
    'str',
  ];
  assert.deepEqual(sanitizePrefs({ customShortcuts: bad }).customShortcuts, [{ id: 'custom:ok1', name: 'Good', url: 'https://good.example/' }]);
  assert.deepEqual(sanitizePrefs({ customShortcuts: 'x' }).customShortcuts, []);

  const outlets = [{ id: 'a', name: 'Alpha', site: 'https://a.example' }];
  const p = prefs({ customShortcuts: [{ id: 'custom:ok1', name: 'Good', url: 'https://good.example/' }], shortcutIds: ['custom:ok1', 'a'] });
  const slots = shortcutSlots(outlets, p);
  assert.deepEqual(slots.map((s) => s?.name ?? null), ['Good', 'Alpha', null, null, null, null]);
  assert.equal(slots[0].site, 'https://good.example/');
  // A custom id left in the list after its entry is gone is ignored
  assert.deepEqual(shortcutIds(outlets, prefs({ shortcutIds: ['custom:gone', 'a'] })), ['a']);
});

test('background image: only PNG, JPEG, WebP within the size cap; scaled down, never up', () => {
  const file = (type, size = 1000) => ({ type, size });
  for (const type of ['image/png', 'image/jpeg', 'image/webp']) assert.equal(isAcceptableImage(file(type)), true, type);
  for (const type of ['image/svg+xml', 'image/gif', 'text/html', '', undefined]) assert.equal(isAcceptableImage(file(type)), false, String(type));
  assert.equal(isAcceptableImage(file('image/png', 0)), false, 'empty file');
  assert.equal(isAcceptableImage(file('image/png', MAX_FILE_BYTES + 1)), false, 'too big');
  assert.equal(isAcceptableImage(null), false);

  assert.deepEqual(fitWithin(5120, 2880), { width: 2560, height: 1440 });
  assert.deepEqual(fitWithin(1000, 600), { width: 1000, height: 600 }, 'small images are not enlarged');
  assert.deepEqual(fitWithin(1000, 8000), { width: 320, height: 2560 });
  assert.deepEqual(fitWithin(1, 10000), { width: 1, height: 2560 }, 'never collapses to zero');
});

test('bgOpacity pref: defaults to 90, clamped to 40-100', () => {
  assert.equal(sanitizePrefs(null).bgOpacity, 90);
  assert.equal(sanitizePrefs({ bgOpacity: 75 }).bgOpacity, 75);
  assert.equal(sanitizePrefs({ bgOpacity: 5 }).bgOpacity, 40, 'text must stay readable');
  assert.equal(sanitizePrefs({ bgOpacity: 500 }).bgOpacity, 100);
  assert.equal(sanitizePrefs({ bgOpacity: '80' }).bgOpacity, 90, 'non-numbers fall back');
  assert.equal(sanitizePrefs({ bgOpacity: NaN }).bgOpacity, 90);
});

test('outlet icons: off by default, strict booleans, and only a local icons/ path survives parseFeed', () => {
  assert.equal(sanitizePrefs(null).iconsShortcuts, false);
  assert.equal(sanitizePrefs(null).iconsHeadlines, false);
  assert.equal(sanitizePrefs({ iconsShortcuts: true, iconsHeadlines: true }).iconsHeadlines, true);
  assert.equal(sanitizePrefs({ iconsShortcuts: 'yes' }).iconsShortcuts, false, 'only a real true turns it on');
  assert.equal(sanitizePrefs({ iconsHeadlines: 1 }).iconsHeadlines, false);

  const source = (id, icon) => ({ id, name: id, site: 'https://x.example', tags: [], language: 'en', lastFetchOk: true, lastFetched: '2026-12-21T16:00:00Z', icon });
  const feed = parseFeed({
    sources: [source('a', 'icons/a.png'), source('b', 'https://tracker.example/b.png'), source('c', 'icons/../c.png'), source('d', 'icons/d.exe'), source('e', '//tracker.example/e.png'), source('f', undefined)],
    items: [],
  });
  assert.deepEqual(feed.sources.map((s) => s.icon), ['icons/a.png', null, null, null, null, null]);
});

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (colour) => {
  const [r, g, b] = colour.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const schemes = [...read('../src/scss/_schemes.scss').matchAll(/'([a-z-]+)': \((dark|light), (.+)\),/g)].map(([, id, mode, list]) => ({
  id,
  mode,
  colours: list.split(', ').map(rgb),
}));

test('there are six dark and six light schemes, each known to prefs and offered in Settings', () => {
  assert.equal(schemes.filter((s) => s.mode === 'dark').length, 6);
  assert.equal(schemes.filter((s) => s.mode === 'light').length, 6);
  assert.deepEqual(schemes.map((s) => s.id).sort(), Object.keys(SCHEME_MIN_OPACITY).sort());
  const html = read('../public/index.html');
  for (const { id } of schemes) assert.ok(html.includes(`value="${id}"`), id);
});

test('every scheme is WCAG AAA down to its lowest panel opacity, over any image', () => {
  for (const { id, mode, colours } of schemes) {
    const [bg, ...texts] = colours;
    const opacity = SCHEME_MIN_OPACITY[id] / 100;
    // The worst image behind a dark panel is white, behind a light panel black
    const behind = mode === 'dark' ? 255 : 0;
    const seen = bg.map((v) => opacity * v + (1 - opacity) * behind);
    for (const text of texts) assert.ok(contrast(seen, text) >= 7, `${id}: ${contrast(seen, text).toFixed(2)}`);
  }
});

test('sanitizePrefs keeps a known colour scheme and rejects anything else', () => {
  assert.equal(sanitizePrefs({ scheme: 'earthy-tones' }).scheme, 'earthy-tones');
  for (const bad of ['nope', 'toString', 5, null]) assert.equal(sanitizePrefs({ scheme: bad }).scheme, 'default');
});

