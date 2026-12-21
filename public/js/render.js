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

const timeEl = (iso, now) => el('time', { text: relativeTime(iso, now), attrs: { datetime: iso, title: fullDate(iso) } });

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

export const renderFooter = ({ generated, sources }, now) => {
  const generatedEl = document.getElementById('generated');
  if (generated) generatedEl.replaceChildren('Headlines updated ', timeEl(generated, now), '.');

  const failing = sources.filter((s) => !s.lastFetchOk);
  const failingEl = document.getElementById('failing');
  failingEl.hidden = failing.length === 0;
  failingEl.textContent = failing.length ? `Not updating right now: ${failing.map((s) => s.name).join(', ')}.` : '';

  const details = document.getElementById('sources');
  details.hidden = sources.length === 0;
  document.getElementById('sources-summary').textContent = `Sources (${sources.length})`;
  document.getElementById('source-list').replaceChildren(
    ...sources.map((s) => {
      const name = s.site ? el('a', { text: s.name, attrs: { href: s.site } }) : s.name;
      const state = s.lastFetched ? [' · last updated ', timeEl(s.lastFetched, now)] : [' · not fetched yet'];
      if (!s.lastFetchOk) state.unshift(' · not updating');
      return el('li', {}, [name, ...state]);
    }),
  );
};
