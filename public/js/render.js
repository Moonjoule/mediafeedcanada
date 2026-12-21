import { fullDate, relativeTime } from './time.js';

// Build DOM with createElement/textContent only. Feed text is never parsed as HTML.
export const el = (tag, { text, className, attrs } = {}, children = []) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  for (const [name, value] of Object.entries(attrs ?? {})) node.setAttribute(name, value);
  node.append(...children);
  return node;
};

// Only mark text whose language differs from the page's, so screen readers switch voice for French outlets
const langAttr = (source) => {
  const pageLang = (document.documentElement.lang || 'en').split('-')[0];
  return source.language && source.language.split('-')[0] !== pageLang ? { lang: source.language } : {};
};

const timeEl = (iso, now) =>
  el('time', { text: relativeTime(iso, now), className: 'relative-time', attrs: { datetime: iso, title: fullDate(iso) } });

// Keeps "2 minutes ago" honest in a tab that stays open. Only text changes, so focus and open popovers are untouched.
export const refreshTimes = (now = Date.now()) => {
  for (const node of document.querySelectorAll('time.relative-time')) node.textContent = relativeTime(node.getAttribute('datetime'), now);
};

export const tagLabel = (tag) => tag.replaceAll('-', ' ');

export const collectTags = (sources) =>
  [...new Set(sources.flatMap((s) => s.tags))].sort((a, b) => a.localeCompare(b));

export const renderTags = (container, tags, selected) => {
  container.replaceChildren(
    ...tags.map((tag) =>
      el('li', {}, [
        el('button', {
          text: tagLabel(tag),
          className: 'chip',
          attrs: { type: 'button', 'data-tag': tag, 'aria-pressed': String(selected.has(tag)) },
        }),
      ]),
    ),
  );
};

// One tile per outlet: a letter in a square (no favicons, so no third-party requests) plus the name.
export const renderShortcuts = (list, sources) => {
  list.replaceChildren(
    ...sources.map((s) =>
      el('li', {}, [
        el('a', { className: 'shortcut', attrs: { href: s.site, ...langAttr(s) } }, [
          el('span', { text: [...s.name][0].toUpperCase(), className: 'shortcut-tile', attrs: { 'aria-hidden': 'true' } }),
          el('span', { text: s.name, className: 'shortcut-name' }),
        ]),
      ]),
    ),
  );
};

const renderItem = (item, source, now, titleTag) => {
  const li = el('li', {}, [
    el('p', { className: 'meta' }, [el('span', { text: source.name, className: 'outlet', attrs: langAttr(source) }), ' · ', timeEl(item.published, now)]),
    el(titleTag, { className: 'title', attrs: langAttr(source) }, [el('a', { text: item.title, attrs: { href: item.url } })]),
  ]);
  if (item.snippet) li.append(el('p', { text: item.snippet, className: 'snippet', attrs: langAttr(source) }));
  return li;
};

// sections: [{ heading: string|null, items }]. Item titles drop to h4 when sections have h3 headings.
export const renderSections = (container, sections, sourceById, now, emptyMessage) => {
  if (sections.length === 0) {
    container.replaceChildren(el('p', { text: emptyMessage, className: 'empty' }));
    return;
  }
  const titleTag = sections.some((s) => s.heading) ? 'h4' : 'h3';
  container.replaceChildren(
    ...sections.map((section) =>
      el('section', { className: 'group' }, [
        ...(section.heading ? [el('h3', { text: section.heading, className: 'group-heading' })] : []),
        el('ul', { className: 'headline-list' }, section.items.map((item) => renderItem(item, sourceById.get(item.source), now, titleTag))),
      ]),
    ),
  );
};

// One row per outlet with Pin and Hide checkboxes. The outlet name is visually hidden inside each label
// so screen readers hear "Pin The Breach" rather than a bare "Pin".
const toggle = (action, id, name, label) =>
  el('label', { className: 'toggle' }, [
    el('input', { attrs: { type: 'checkbox', 'data-action': action, 'data-id': id } }),
    el('span', {}, [label, el('span', { text: ` ${name}`, className: 'visually-hidden' })]),
  ]);

export const renderOutletList = (list, sources) => {
  list.replaceChildren(
    ...sources.map((s) =>
      el('li', {}, [el('span', { text: s.name, className: 'outlet-name' }), toggle('pin', s.id, s.name, 'Pin'), toggle('hide', s.id, s.name, 'Hide')]),
    ),
  );
};

// More than this many failing outlets and the footer shows a count; the names stay in the Sources list
const FAILING_NAMES_MAX = 2;

export const renderFooter = ({ generated, sources }, now) => {
  const generatedEl = document.getElementById('generated');
  if (generated) generatedEl.replaceChildren('Last updated ', timeEl(generated, now));

  const failing = sources.filter((s) => !s.lastFetchOk);
  const failingEl = document.getElementById('failing');
  failingEl.hidden = failing.length === 0;
  const summary =
    failing.length > FAILING_NAMES_MAX ? `${failing.length} sources not updating` : `Not updated: ${failing.map((s) => s.name).join(', ')}`;
  failingEl.replaceChildren(...(failing.length ? [el('span', { text: ' • ', attrs: { 'aria-hidden': 'true' } }), summary] : []));

  const button = document.getElementById('sources-button');
  button.hidden = sources.length === 0;
  button.textContent = `Sources (${sources.length})`;
  document.getElementById('source-list').replaceChildren(
    ...sources.map((s) => {
      const name = s.site ? el('a', { text: s.name, attrs: { href: s.site } }) : s.name;
      const state = s.lastFetched ? [' · last updated ', timeEl(s.lastFetched, now)] : [' · not fetched yet'];
      if (!s.lastFetchOk) state.unshift(' · not updating');
      return el('li', {}, [name, ...state]);
    }),
  );
};
