const MINUTE = 60;
const HOUR = 3600;
const DAY = 86400;

// Intl formatters are slow to construct, so build each once and reuse it for every headline
let formatters;
const get = () => {
  if (!formatters) {
    const lang = document.documentElement.lang || 'en';
    formatters = {
      relative: new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }),
      short: new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }),
      long: new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeStyle: 'short' }),
    };
  }
  return formatters;
};

// "5 minutes ago", "yesterday", then a plain date after a week
export const relativeTime = (iso, now = Date.now()) => {
  const { relative, short } = get();
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < MINUTE) return relative.format(0, 'second');
  if (abs < HOUR) return relative.format(Math.round(seconds / MINUTE), 'minute');
  if (abs < DAY) return relative.format(Math.round(seconds / HOUR), 'hour');
  if (abs < 7 * DAY) return relative.format(Math.round(seconds / DAY), 'day');
  return short.format(new Date(iso));
};

export const fullDate = (iso) => get().long.format(new Date(iso));
