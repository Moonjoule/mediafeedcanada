// Visitor preferences, stored only in this browser (localStorage).
// Every storage touch is wrapped in try/catch: the page must work with storage blocked.

const KEY = 'feedPrefs.v1';
const MAX_LIST = 200;
export const MAX_SHORTCUTS = 6;
export const OPACITY = Object.freeze({ min: 40, max: 100, default: 90 }); // percent; the slider in index.html uses the same range
// Panel colour schemes (colours live in _schemes.scss). The number is the lowest panel opacity, in percent,
// at which every text colour stays 7:1 over any background image.
export const SCHEME_MIN_OPACITY = Object.freeze({
  'golden-twilight': 82,
  'ocean-sunset': 84,
  'dark-sunset': 87,
  'purple-dream': 92,
  'olive-garden': 96,
  'coastal-blues': 94,
  'golden-summer': 91,
  'peachy-delight': 91,
  'ocean-breeze': 90,
  'soft-lavender': 90,
  'earthy-tones': 96,
  'light-steel': 92,
});
const MAX_NAME = 40;
const MAX_URL = 2048;
const CUSTOM_ID = /^custom:[a-z0-9]{1,16}$/;

export const DEFAULTS = Object.freeze({
  sort: 'date',
  group: 'none',
  hidden: [],
  pinned: [],
  tags: [],
  view: 'cards',
  scheme: 'default',
  shortcuts: true,
  // Outlet icons are opt-in, one switch per place they can appear
  iconsShortcuts: false,
  iconsHeadlines: false,
  // null = never customized, so the first few outlets are prefilled; otherwise the chosen outlet ids, in order
  shortcutIds: null,
  bgOpacity: OPACITY.default,
  // The visitor's own links: [{ id: 'custom:abc123', name, url }]. They share the shortcut slots.
  customShortcuts: [],
  widgets: [],
});

const GROUPS = ['none', 'outlet'];
const VIEWS = ['cards', 'headlines'];

const cleanList = (value) =>
  Array.isArray(value) ? [...new Set(value.filter((v) => typeof v === 'string' && v !== ''))].slice(0, MAX_LIST) : [];

// A visitor-supplied shortcut. Returns { id, name, url } or null. The address must be a plain http(s) link:
// no other schemes (javascript:, data:), no embedded username or password. Nothing is ever fetched from it.
export const parseCustomShortcut = (name, url, id) => {
  const cleanName = typeof name === 'string' ? [...name.replace(/[\u0000-\u001f\u007f]/g, '').trim()].slice(0, MAX_NAME).join('') : '';
  if (!cleanName || typeof url !== 'string' || url.length > MAX_URL) return null;
  let parsed;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
  return { id: id ?? `custom:${Math.random().toString(36).slice(2, 10)}`, name: cleanName, url: parsed.href };
};

const cleanCustoms = (value) => {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const item of value) {
    if (!item || typeof item.id !== 'string' || !CUSTOM_ID.test(item.id) || seen.has(item.id)) continue;
    const entry = parseCustomShortcut(item.name, item.url, item.id);
    if (entry) {
      seen.add(entry.id);
      out.push(entry);
    }
  }
  return out.slice(0, MAX_SHORTCUTS);
};

// Accepts anything (corrupt JSON, old versions, hand-edited values) and returns a valid prefs object.
export const sanitizePrefs = (raw) => {
  const input = raw && typeof raw === 'object' ? raw : {};
  const hidden = cleanList(input.hidden);
  // An outlet can't be both: hidden wins if storage says otherwise
  const pinned = cleanList(input.pinned).filter((id) => !hidden.includes(id));
  return {
    sort: 'date',
    group: GROUPS.includes(input.group) ? input.group : DEFAULTS.group,
    hidden,
    pinned,
    scheme: Object.hasOwn(SCHEME_MIN_OPACITY, input.scheme) ? input.scheme : DEFAULTS.scheme,
    tags: cleanList(input.tags),
    widgets: cleanList(input.widgets),
    shortcuts: typeof input.shortcuts === 'boolean' ? input.shortcuts : DEFAULTS.shortcuts,
    iconsShortcuts: input.iconsShortcuts === true,
    iconsHeadlines: input.iconsHeadlines === true,
    bgOpacity: Number.isFinite(input.bgOpacity) ? Math.min(OPACITY.max, Math.max(OPACITY.min, Math.round(input.bgOpacity))) : OPACITY.default,
    customShortcuts: cleanCustoms(input.customShortcuts),
    shortcutIds: Array.isArray(input.shortcutIds) ? cleanList(input.shortcutIds).slice(0, MAX_SHORTCUTS) : null,
    // Older saved prefs used density: 'compact', which is now the "headlines" view
    view: VIEWS.includes(input.view) ? input.view : input.density === 'compact' ? 'headlines' : DEFAULTS.view,
  };
};

export const loadPrefs = () => {
  try {
    return sanitizePrefs(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return sanitizePrefs(null);
  }
};

// Returns true if saved, false if storage is unavailable
export const savePrefs = (prefs) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
};

export const clearPrefs = () => {
  try {
    localStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
};
