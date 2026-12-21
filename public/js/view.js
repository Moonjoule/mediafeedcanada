// Pure view logic: items + prefs in, sections out. No DOM, easy to test.

export const visibleSources = (sources, prefs) => sources.filter((s) => !prefs.hidden.includes(s.id));

// Tiles for the shortcut row: visible outlets with a safe http(s) site, pinned ones first (order otherwise kept).
export const shortcutSources = (sources, prefs) => {
  const linkable = visibleSources(sources, prefs).filter((s) => /^https?:\/\//i.test(s.site ?? ''));
  return [...linkable.filter((s) => prefs.pinned.includes(s.id)), ...linkable.filter((s) => !prefs.pinned.includes(s.id))];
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
