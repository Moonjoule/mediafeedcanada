import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, loadPrefs, sanitizePrefs, savePrefs } from '../public/js/prefs.js';
import { buildSections, filterItems, shortcutSources } from '../public/js/view.js';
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

test('shortcutSources: pinned first, hidden and unsafe or missing sites dropped', () => {
  const linked = [
    { id: 'a', name: 'Alpha', site: 'https://a.example' },
    { id: 'b', name: 'Beta', site: 'javascript:alert(1)' },
    { id: 'c', name: 'Gamma', site: 'http://c.example' },
    { id: 'd', name: 'Delta' },
    { id: 'e', name: 'Epsilon', site: 'https://e.example' },
  ];
  assert.deepEqual(shortcutSources(linked, prefs()).map((s) => s.id), ['a', 'c', 'e']);
  assert.deepEqual(shortcutSources(linked, prefs({ pinned: ['e'], hidden: ['a'] })).map((s) => s.id), ['e', 'c']);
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
