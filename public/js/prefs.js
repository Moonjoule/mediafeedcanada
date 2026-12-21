// Visitor preferences, stored only in this browser (localStorage).
// Every storage touch is wrapped in try/catch: the page must work with storage blocked.

const KEY = 'feedPrefs.v1';
const MAX_LIST = 200;

export const DEFAULTS = Object.freeze({
  sort: 'date',
  group: 'none',
  hidden: [],
  pinned: [],
  tags: [],
  view: 'cards',
  shortcuts: true,
  widgets: [],
});

const GROUPS = ['none', 'outlet'];
const VIEWS = ['cards', 'headlines'];

const cleanList = (value) =>
  Array.isArray(value) ? [...new Set(value.filter((v) => typeof v === 'string' && v !== ''))].slice(0, MAX_LIST) : [];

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
    tags: cleanList(input.tags),
    widgets: cleanList(input.widgets),
    shortcuts: typeof input.shortcuts === 'boolean' ? input.shortcuts : DEFAULTS.shortcuts,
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
