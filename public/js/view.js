// Pure view logic: items + prefs in, sections out. No DOM, easy to test.

import { MAX_SHORTCUTS } from './prefs.js';

export const visibleSources = (sources, prefs) => sources.filter((s) => !prefs.hidden.includes(s.id));

// A shortcut needs a safe http(s) link
export const isLinkable = (source) => /^https?:\/\//i.test(source.site ?? '');

const SHORTCUT_DEFAULTS = 3;

// The visitor's own links look like outlets to the renderer: { id, name, site }
const customSources = (prefs) => prefs.customShortcuts.map((c) => ({ id: c.id, name: c.name, site: c.url }));

// Ids shown as shortcuts. Until the visitor chooses, the first few outlets in feed order are prefilled
// (pinning or hiding does not move them). Once chosen, the saved list is used as is, in order.
export const shortcutIds = (sources, prefs) => {
  if (!prefs.shortcutIds) return sources.filter(isLinkable).slice(0, SHORTCUT_DEFAULTS).map((s) => s.id);
  const ok = new Set([...sources, ...customSources(prefs)].filter(isLinkable).map((s) => s.id));
  return prefs.shortcutIds.filter((id) => ok.has(id)).slice(0, MAX_SHORTCUTS);
};

// The shortcut row always has MAX_SHORTCUTS places; unused ones are null and shown as "+" tiles.
export const shortcutSlots = (sources, prefs) => {
  const byId = new Map([...sources, ...customSources(prefs)].map((s) => [s.id, s]));
  const filled = shortcutIds(sources, prefs).map((id) => byId.get(id));
  return Array.from({ length: MAX_SHORTCUTS }, (_, i) => filled[i] ?? null);
};

// Hidden outlets are dropped. With tags selected, a source passes if it has ANY selected tag.
export const filterItems = (items, sourceById, prefs) =>
  items.filter((item) => {
    if (prefs.hidden.includes(item.source)) return false;
    if (prefs.tags.length === 0) return true;
    return sourceById.get(item.source).tags.some((t) => prefs.tags.includes(t));
  });

// Returns [{ heading: string|null, items }]. Items arrive sorted newest first.
// - group "outlet": one section per outlet; pinned outlets first, then by most recent item
// - otherwise: if any outlet is pinned, "Pinned" then "Latest"; else a single headless section
export const buildSections = (items, sourceById, prefs) => {
  if (items.length === 0) return [];
  const pinned = new Set(prefs.pinned);

  if (prefs.group === 'outlet') {
    const bySource = new Map();
    for (const item of items) {
      if (!bySource.has(item.source)) bySource.set(item.source, []);
      bySource.get(item.source).push(item);
    }
    return [...bySource.entries()]
      .map(([id, list]) => ({
        id,
        heading: pinned.has(id) ? `${sourceById.get(id).name} (pinned)` : sourceById.get(id).name,
        pinned: pinned.has(id),
        items: list,
      }))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || Date.parse(b.items[0].published) - Date.parse(a.items[0].published));
  }

  if (pinned.size === 0) return [{ heading: null, items }];
  const pinnedItems = items.filter((i) => pinned.has(i.source));
  const rest = items.filter((i) => !pinned.has(i.source));
  return [
    pinnedItems.length && { heading: 'Pinned', items: pinnedItems },
    rest.length && { heading: 'Latest', items: rest },
  ].filter(Boolean);
};
