import { initBackground } from './background.js';
import { initCustomize } from './customize.js';
import { loadFeed } from './feed.js';
import { clearPrefs, DEFAULTS, loadPrefs, MAX_SHORTCUTS, parseCustomShortcut, sanitizePrefs, savePrefs, SCHEME_MIN_OPACITY, OPACITY } from './prefs.js';
import { collectTags, el, refreshTimes, renderCustomList, renderFooter, renderOutletList, renderSections, renderShortcuts, renderTags, tagLabel } from './render.js';
import { buildSections, filterItems, isLinkable, shortcutIds, shortcutSlots, visibleSources } from './view.js';
import { createWidgetHost, WIDGET_IDS, WIDGETS } from './widgets.js';

// Tag filtering is switched off until we can tag individual articles by topic (outlet-level tags are too blunt).
// Set to true to bring the section back.
const TAG_FILTER_ENABLED = false;

const $ = (id) => document.getElementById(id);
const tagContainer = $('tag-filters');
const clearButton = $('clear-filters');
const statusEl = $('status');
const listEl = $('headlines');
const outletList = $('outlet-list');
const prefsNote = $('prefs-note');
const shortcutsNav = $('shortcuts');
const shortcutList = $('shortcut-list');
const customList = $('custom-list');
const customForm = $('custom-form');
const customNote = $('custom-note');
const mountWidgets = createWidgetHost($('widget-slot'));
const addWidgetsLink = $('add-widgets');
// With no widgets on, offer a subtle way in
const syncWidgets = (ids) => {
  mountWidgets(ids);
  addWidgetsLink.hidden = ids.length > 0;
};

// Popovers and focus scrolling need to know how tall the pinned header and footer are
const trackBarSize = (selector, property) => {
  const bar = document.querySelector(selector);
  new ResizeObserver(() => document.documentElement.style.setProperty(property, `${bar.offsetHeight}px`)).observe(bar);
};
trackBarSize('.site-header', '--bar-top-size');
trackBarSize('.site-footer', '--bar-bottom-size');

// Widgets do not depend on the feed, so they appear immediately. Unknown ids in storage are ignored.
const knownWidgets = (ids) => ids.filter((id) => WIDGET_IDS.includes(id));
$('widget-options').replaceChildren(
  ...WIDGETS.map((w) =>
    el('label', { className: 'toggle' }, [el('input', { attrs: { type: 'checkbox', 'data-widget': w.id } }), el('span', { text: w.label })]),
  ),
);
const syncWidgetControls = () => {
  for (const input of document.querySelectorAll('input[data-widget]')) input.checked = prefs.widgets.includes(input.dataset.widget);
};

let prefs = loadPrefs();
$('filters').hidden = !TAG_FILTER_ENABLED;
// A tag filter saved earlier must not keep silently applying while its controls are hidden
if (!TAG_FILTER_ENABLED) prefs.tags = [];

const applyView = () => {
  const root = document.documentElement;
  root.dataset.view = prefs.view;
  if (prefs.scheme === DEFAULTS.scheme) delete root.dataset.scheme;
  else root.dataset.scheme = prefs.scheme;
  // The closed drop-down shows the current choice
  $('scheme-swatch').className = `swatch swatch--${prefs.scheme}`;
  $('scheme-name').textContent = document.querySelector(`input[name=scheme][value="${prefs.scheme}"]`).closest('label').textContent.trim();
};
applyView(); // before the feed arrives, so there is no layout jump
initCustomize();
// Keeps the Sources button's chevron and screen-reader state in step with its popover
$('sources').addEventListener('toggle', (event) => $('sources-button').setAttribute('aria-expanded', String(event.newState === 'open')));
const background = initBackground({
  getOpacity: () => prefs.bgOpacity,
  getMinOpacity: () => SCHEME_MIN_OPACITY[prefs.scheme] ?? OPACITY.min,
  setOpacity: (percent) => {
    prefs = sanitizePrefs({ ...prefs, bgOpacity: percent });
    persist();
  },
});
syncWidgetControls();
syncWidgets(knownWidgets(prefs.widgets));

const persist = () => {
  prefsNote.hidden = savePrefs(prefs);
};

const init = async () => {
  let feed;
  try {
    feed = await loadFeed();
  } catch (err) {
    statusEl.textContent = 'Sorry, the headlines could not be loaded. Try again in a few minutes.';
    console.error(err);
    const message = document.createElement('p');
    message.className = 'empty';
    message.textContent = 'Headlines are unavailable right now.';
    listEl.replaceChildren(message);
    return;
  }

  const now = Date.now();
  const knownIds = new Set(feed.sources.map((s) => s.id));
  // Forget outlets that no longer exist in the feed
  prefs = sanitizePrefs({ ...prefs, hidden: prefs.hidden.filter((id) => knownIds.has(id)), pinned: prefs.pinned.filter((id) => knownIds.has(id)) });

  let renderedTagKey = null;

  const syncControls = () => {
    for (const input of document.querySelectorAll('input[type=radio]')) input.checked = prefs[input.name] === input.value;
    const shortcuts = shortcutIds(feed.sources, prefs);
    const full = shortcuts.length >= MAX_SHORTCUTS;
    const linkable = new Set(feed.sources.filter(isLinkable).map((s) => s.id));
    for (const input of outletList.querySelectorAll('input[type=checkbox]')) {
      const { action, id } = input.dataset;
      input.checked = action === 'pin' ? prefs.pinned.includes(id) : action === 'hide' ? prefs.hidden.includes(id) : shortcuts.includes(id);
      // When all slots are taken, the unchecked Shortcut boxes wait until one is freed
      if (action === 'shortcut') input.disabled = !input.checked && (full || !linkable.has(id));
    }
    $('shortcut-note').hidden = !full;
    renderCustomList(customList, prefs.customShortcuts);
    for (const input of $('customize').querySelectorAll('input[data-pref]')) input.checked = prefs[input.dataset.pref];
  };

  const update = () => {
    const sources = visibleSources(feed.sources, prefs);
    const tags = collectTags(sources);
    prefs.tags = prefs.tags.filter((t) => tags.includes(t));

    // Rebuild chips only when the tag list changes, so keyboard focus survives a click on a chip
    const key = tags.join('|');
    if (key !== renderedTagKey) {
      renderTags(tagContainer, tags, new Set(prefs.tags));
      renderedTagKey = key;
    }
    for (const chip of tagContainer.querySelectorAll('button[data-tag]')) {
      chip.setAttribute('aria-pressed', String(prefs.tags.includes(chip.dataset.tag)));
    }
    clearButton.hidden = prefs.tags.length === 0;

    const items = filterItems(feed.items, feed.sourceById, prefs);
    const empty = sources.length === 0 ? 'All outlets are hidden. Open Customize to show some.' : 'No headlines match these tags.';
    renderSections(listEl, buildSections(items, feed.sourceById, prefs), feed.sourceById, now, empty, { icons: prefs.iconsHeadlines });

    const hiddenCount = feed.sources.length - sources.length;
    const parts = [`Showing ${items.length} headlines`];
    if (prefs.tags.length) parts.push(`for ${prefs.tags.map(tagLabel).join(', ')}`);
    if (hiddenCount) parts.push(`(${hiddenCount} ${hiddenCount === 1 ? 'outlet' : 'outlets'} hidden)`);
    statusEl.textContent = `${parts.join(' ')}.`;
    const tiles = prefs.shortcuts ? shortcutSlots(feed.sources, prefs) : [];
    renderShortcuts(shortcutList, tiles, { icons: prefs.iconsShortcuts });
    shortcutsNav.hidden = tiles.length === 0;
    applyView();
  };

  const change = () => {
    persist();
    update();
  };

  tagContainer.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-tag]');
    if (!button) return;
    const tag = button.dataset.tag;
    prefs.tags = prefs.tags.includes(tag) ? prefs.tags.filter((t) => t !== tag) : [...prefs.tags, tag];
    change();
  });

  clearButton.addEventListener('click', () => {
    prefs.tags = [];
    change();
    tagContainer.querySelector('button')?.focus();
  });

  // Radios (view, layout) and checkboxes (pin, hide, shortcut)
  document.addEventListener('change', (event) => {
    const input = event.target;
    if (input.type === 'radio') {
      prefs = sanitizePrefs({ ...prefs, [input.name]: input.value });
      change();
      if (input.name === 'scheme') background.refresh();
    } else if (input.dataset.widget) {
      const enabled = input.checked ? [...prefs.widgets, input.dataset.widget] : prefs.widgets.filter((id) => id !== input.dataset.widget);
      prefs = sanitizePrefs({ ...prefs, widgets: knownWidgets(enabled) });
      syncWidgets(prefs.widgets);
      change();
    } else if (input.dataset.pref in DEFAULTS) {
      // On/off switches: shortcuts, and outlet icons for shortcuts and for headlines
      prefs = sanitizePrefs({ ...prefs, [input.dataset.pref]: input.checked });
      change();
    } else if (input.type === 'checkbox') {
      const { action, id } = input.dataset;
      const without = (list) => list.filter((x) => x !== id);
      if (action === 'shortcut') {
        // On the first change this also saves the prefilled outlets, so they stay checked
        const current = shortcutIds(feed.sources, prefs);
        prefs = sanitizePrefs({ ...prefs, shortcutIds: input.checked ? [...current, id] : without(current) });
      } else if (action === 'pin') {
        prefs = sanitizePrefs({ ...prefs, pinned: input.checked ? [...prefs.pinned, id] : without(prefs.pinned), hidden: without(prefs.hidden) });
      } else {
        prefs = sanitizePrefs({ ...prefs, hidden: input.checked ? [...prefs.hidden, id] : without(prefs.hidden), pinned: without(prefs.pinned) });
      }
      syncControls(); // pinning a hidden outlet unhides it, and vice versa; also refreshes the Shortcut limit
      change();
    }
  });

  $('reset-prefs').addEventListener('click', () => {
    prefs = sanitizePrefs(null);
    clearPrefs();
    background.reset();
    syncWidgetControls();
    syncWidgets([]);
    syncControls();
    update();
  });

  // Visitor's own shortcuts: they take slots like outlets do, and are saved only in this browser
  customForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const current = shortcutIds(feed.sources, prefs);
    if (current.length >= MAX_SHORTCUTS) {
      customNote.textContent = 'All six shortcut slots are in use. Uncheck or remove one first.';
      return;
    }
    const entry = parseCustomShortcut($('custom-name').value, $('custom-url').value);
    if (!entry) {
      customNote.textContent = 'Enter a name and a web address that starts with http:// or https://.';
      return;
    }
    // Saving the current ids too means the prefilled outlets stay as they are
    prefs = sanitizePrefs({ ...prefs, customShortcuts: [...prefs.customShortcuts, entry], shortcutIds: [...current, entry.id] });
    customForm.reset();
    customNote.textContent = `Added ${entry.name}.`;
    $('custom-name').focus();
    syncControls();
    change();
  });

  customList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-remove-custom]');
    if (!button) return;
    const id = button.dataset.removeCustom;
    const current = shortcutIds(feed.sources, prefs);
    prefs = sanitizePrefs({ ...prefs, customShortcuts: prefs.customShortcuts.filter((c) => c.id !== id), shortcutIds: current.filter((x) => x !== id) });
    customNote.textContent = '';
    $('custom-name').focus(); // the Remove button is gone, so keep focus inside the panel
    syncControls();
    change();
  });

  renderOutletList(outletList, feed.sources);
  renderFooter(feed, now);
  syncControls();
  update();

  // The page may stay open as a homepage tab, so keep relative times current
  setInterval(refreshTimes, 60000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshTimes();
  });
};

init();
