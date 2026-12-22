import { readFile } from 'node:fs/promises';

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const isHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

// Throws one Error listing every problem, so a bad config fails the whole run
// loudly (unlike a single bad feed, which is tolerated).
export const validateConfig = (config) => {
  const problems = [];
  if (!config || !Array.isArray(config.feeds)) {
    throw new Error('Config must be an object with a "feeds" array');
  }
  const ids = new Set();
  config.feeds.forEach((feed, index) => {
    const label = feed?.id ? `feed "${feed.id}"` : `feed #${index}`;
    if (!ID_PATTERN.test(feed?.id ?? '')) problems.push(`${label}: id must be lowercase-kebab-case`);
    if (ids.has(feed?.id)) problems.push(`${label}: duplicate id`);
    ids.add(feed?.id);
    if (!feed?.name) problems.push(`${label}: missing name`);
    if (!isHttpUrl(feed?.site)) problems.push(`${label}: site must be an http(s) URL`);
    if (feed?.type !== 'article') problems.push(`${label}: type must be "article" in v1`);
    if (feed?.language !== undefined && !/^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(feed.language)) {
      problems.push(`${label}: language must be a BCP 47 tag like "en" or "fr"`);
    }
    if (!Array.isArray(feed?.tags)) problems.push(`${label}: tags must be an array`);
    if (!Number.isInteger(feed?.maxItems) || feed.maxItems < 1 || feed.maxItems > 50) {
      problems.push(`${label}: maxItems must be an integer 1-50`);
    }
    // Optional: `false` = this outlet asked us not to show its icon; a URL = use this file instead of looking one up
    if (feed?.icon !== undefined && feed.icon !== false && !(typeof feed.icon === 'string' && isHttpUrl(feed.icon))) {
      problems.push(`${label}: icon must be false or an http(s) URL`);
    }
    // Optional: the outlet's own donate/subscribe page. null = not found yet. https only, since people pay there
    if (feed?.support != null && !(typeof feed.support === 'string' && isHttpUrl(feed.support) && new URL(feed.support).protocol === 'https:')) {
      problems.push(`${label}: support must be null or an https URL`);
    }
    if (typeof feed?.enabled !== 'boolean') problems.push(`${label}: enabled must be true or false`);
    // Only enabled feeds need a real URL; disabled seeds may still hold a placeholder
    if (feed?.enabled && !isHttpUrl(feed?.feed)) problems.push(`${label}: feed must be an http(s) URL when enabled`);
  });
  if (problems.length) throw new Error(`Invalid config:\n - ${problems.join('\n - ')}`);
  return config.feeds.filter((feed) => feed.enabled);
};

export const loadConfig = async (path) => validateConfig(JSON.parse(await readFile(path, 'utf8')));
