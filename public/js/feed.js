// Loads feed.json and validates its shape. Anything malformed is dropped,
// so one bad record can never break the page or reach the DOM.

const isHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

// A copy stored on this site, e.g. icons/the-tyee.png. Never a URL, so an icon can't make the browser contact anyone else.
const ICON_PATH = /^icons\/[a-z0-9]+(-[a-z0-9]+)*\.(png|webp|ico|svg)$/;
const LANG = /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/;
const isDate = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const isText = (value) => typeof value === 'string' && value.trim() !== '';

export const parseFeed = (data) => {
  if (!data || !Array.isArray(data.sources) || !Array.isArray(data.items)) {
    throw new Error('feed.json has an unexpected shape');
  }

  const sources = data.sources
    .filter((s) => isText(s?.id) && isText(s?.name))
    .map((s) => ({
      id: s.id,
      name: s.name,
      site: isHttpUrl(s.site) ? s.site : null,
      tags: Array.isArray(s.tags) ? s.tags.filter(isText) : [],
      language: LANG.test(s.language ?? '') ? s.language : null,
      icon: ICON_PATH.test(s.icon ?? '') ? s.icon : null,
      lastFetchOk: s.lastFetchOk === true,
      lastFetched: isDate(s.lastFetched) ? s.lastFetched : null,
    }));
  const sourceById = new Map(sources.map((s) => [s.id, s]));

  const items = data.items
    .filter((i) => sourceById.has(i?.source) && isText(i?.title) && isHttpUrl(i?.url) && isDate(i?.published))
    .map((i) => ({
      source: i.source,
      title: i.title,
      url: i.url,
      published: i.published,
      snippet: typeof i.snippet === 'string' ? i.snippet : '',
    }))
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published));

  return { generated: isDate(data.generated) ? data.generated : null, sources, sourceById, items };
};

export const loadFeed = async (url = 'feed.json') => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load headlines (HTTP ${res.status})`);
  return parseFeed(await res.json());
};
