// import CMS from 'https://unpkg.com/@sveltia/cms/dist/sveltia-cms.mjs';
// import config from './config.yml';

// CMS.init({ config });

export function registerPreviews(CMS) {
  const { createElement: h, useEffect, useState } = CMS.React;
  const field = (path) => ({ 'data-key-path': path, tabIndex: 0 });
  const value = (entry, ...path) => entry?.getIn(['data', ...path]);
  const array = (items) => items?.toArray ? items.toArray() : Array.isArray(items) ? items : [];
  const get = (object, key) => object?.get ? object.get(key) : object?.[key];

  const markdown = (text) => window.DOMPurify.sanitize(window.marked.parse(text || '', { breaks: false }));

  function Chrome({ title, part, rsslink }) {
    const [state, setState] = useState({ html: '', error: '' });
    useEffect(() => {
      let active = true;
      fetch('/admin/preview-chrome.html')
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.text();
        })
        .then((text) => {
          const parsed = new DOMParser().parseFromString(text, 'text/html');
          const template = parsed.getElementById(`preview-${part}`);
          if (!template) throw new Error(`Missing ${part} template`);
          if (active) setState({ html: template.innerHTML, error: '' });
        })
        .catch((error) => {
          if (active) setState({ html: '', error: `Preview chrome unavailable: ${error.message}` });
        });
      return () => { active = false; };
    }, [part]);
    if (state.error) return h('p', { role: 'alert' }, state.error);
    if (!state.html) return null;
    const parsed = new DOMParser().parseFromString(state.html, 'text/html');
    const pageTitle = parsed.querySelector('.page-title');
    if (pageTitle) pageTitle.textContent = title || '';
    const actionBar = parsed.querySelector('.action-bar');
    if (actionBar && rsslink) {
      const link = parsed.createElement('a');
      link.className = 'rss-link btn';
      link.setAttribute('data-tooltip', 'Subscribe to the RSS feed');
      link.setAttribute('href', rsslink);
      link.textContent = 'Feed';
      actionBar.querySelector('.share-button')?.after(link);
    }
    if (actionBar) {
      return h('div', { className: 'cms-preview-chrome', dangerouslySetInnerHTML: { __html: window.DOMPurify.sanitize(parsed.body.innerHTML) } });
    }
    return h('div', { className: 'cms-preview-chrome', dangerouslySetInnerHTML: { __html: parsed.body.innerHTML } });
  }

  function RichText({ text }) {
    try {
      return h('div', { className: 'cms-preview-richtext', dangerouslySetInnerHTML: { __html: markdown(text) } });
    } catch (problem) {
      return h('p', { role: 'alert' }, `Unable to render content: ${problem.message}`);
    }
  }

  function PageHeader({ entry, index }) {
    const heading = index && value(entry, 'heading');
    const title = heading || value(entry, 'title') || '';
    const tags = array(value(entry, 'tags'));
    const modified = value(entry, 'last_modified_at');
    const date = modified ? new Date(modified) : null;
    const dateLabel = date && !Number.isNaN(date.getTime())
      ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date)
      : '';
    let readTime = '';
    let readTimeError = '';
    if (!index && value(entry, 'showReadTime') !== false) {
      try {
        const text = markdown(value(entry, 'body')).replace(/<[^>]*>/g, '').trim();
        const words = text ? text.split(/\s+/).length : 0;
        const minutes = Math.ceil(words / 200);
        readTime = words < 100 ? `${words} words` : minutes === 1 ? 'Reading time: ~1 min read' : `Reading time: ~${minutes} mins`;
      } catch (problem) {
        readTimeError = `Unable to calculate reading time: ${problem.message}`;
      }
    }
    return h('header', null,
      h('h1', field(heading ? 'heading' : 'title'), title),
      h('div', { className: 'subtitle' },
        h('span', index ? field('subtitle') : null, index ? value(entry, 'subtitle') : ''),
        tags.length > 0 && h('ul', { className: 'tags', 'aria-label': (index && value(entry, 'tags_label')) || 'Specialisms' },
          tags.map((tag, i) => h('li', { key: i },
            h('a', { ...field(`tags.${i}`), href: `/tags/${String(tag).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}/` }, tag))))),
      h('div', { className: 'reading-time no-print' },
        dateLabel && h('span', null, `Updated: ${dateLabel}`),
        h(Chrome, { part: 'action-bar', rsslink: value(entry, 'rsslink') }),
        readTime && h('span', null, readTime),
        readTimeError && h('span', { role: 'alert' }, readTimeError)));
  }

  function Site({ entry, index, children }) {
    const title = (index && value(entry, 'heading')) || value(entry, 'title') || '';
    return h('div', { className: 'cms-preview-site' },
      h(Chrome, { part: 'site-header', title }),
      h('main', { id: 'main-content' }, h('article', null,
        h(PageHeader, { entry, index }), children)),
      h(Chrome, { part: 'site-footer' }));
  }

  function PostPreview({ entry, widgetFor }) {
    return h(Site, { entry }, h('section', null, widgetFor('body')));
  }

  function PageEntryPreview({ item, path, widgetFor }) {
    const date = get(item, 'date');
    const startDate = get(item, 'start_date');
    const endDate = get(item, 'end_date');
    const endDateLabel = get(item, 'end_date_label');
    const hasDates = date || startDate || endDate || endDateLabel;
    const context = get(item, 'context');
    const url = get(item, 'url');
    return h('article', null,
      h('h3', field(`${path}.title`),
        url ? h('a', { href: url }, get(item, 'title')) : get(item, 'title')),
      hasDates
        ? h('div', { className: 'item-details' },
          context && h('span', { className: 'item-primary', ...field(`${path}.context`) }, context),
          h('span', { className: 'item-secondary' },
            date
              ? h('time', { dateTime: date, ...field(`${path}.date_label`) }, get(item, 'date_label'))
              : [
                startDate && h('time', { dateTime: startDate, ...field(`${path}.start_date_label`) }, get(item, 'start_date_label')),
                startDate && endDateLabel && h('span', { 'aria-hidden': 'true' }, '–'),
                startDate && endDateLabel && h('span', { className: 'visually-hidden' }, 'to'),
                endDate
                  ? h('time', { dateTime: endDate, ...field(`${path}.end_date_label`) }, get(item, 'end_date_label'))
                  : endDateLabel,
              ]))
        : context && h('p', { className: 'item-context', ...field(`${path}.context`) }, context),
      get(item, 'content') && (get(item, 'hide_content_in_cv')
        ? h('div', { className: 'no-cv-mode' }, widgetFor(`${path}.content`))
        : widgetFor(`${path}.content`)));
  }

  function PageSectionsPreview({ entry, widgetFor }) {
    const blocks = array(value(entry, 'blocks'));
    return h(Site, { entry, index: true }, blocks.map((block, i) => {
      const path = `blocks.${i}`;
      const classes = [
        get(block, 'highlighted') && 'highlighted-items',
        get(block, 'hide_in_cv') && 'no-cv-mode',
      ].filter(Boolean).join(' ');
      const skills = array(get(block, 'skills'));
      const entries = array(get(block, 'entries'));
      return h('section', { key: i, className: classes || undefined },
        h('h2', field(`${path}.heading`), get(block, 'heading')),
        get(block, 'content') && widgetFor(`${path}.content`),
        skills.length > 0 && h('dl', null, skills.map((skill, j) => [
          h('dt', { key: `skill-label-${j}`, ...field(`${path}.skills.${j}.label`) }, get(skill, 'label')),
          h('dd', { key: `skill-content-${j}`, ...field(`${path}.skills.${j}.content`) }, get(skill, 'content')),
        ])),
        entries.map((item, j) => h(PageEntryPreview, {
          key: j,
          item,
          path: `${path}.entries.${j}`,
          widgetFor,
        })));
    }));
  }

  function WritingCollection({ getCollection }) {
    const [state, setState] = useState({ loading: true, entries: [], error: '' });
    useEffect(() => {
      let active = true;
      setState({ loading: true, entries: [], error: '' });
      Promise.resolve().then(() => getCollection('writing'))
        .then((entries) => {
          if (active) setState({ loading: false, entries: array(entries), error: '' });
        })
        .catch((error) => {
          if (active) setState({ loading: false, entries: [], error: `Unable to load writing: ${error.message || error}` });
        });
      return () => { active = false; };
    }, [getCollection]);
    if (state.loading) return h('p', { role: 'status' }, 'Loading writing...');
    if (state.error) return h('p', { role: 'alert' }, state.error);
    return state.entries.slice().sort((a, b) => {
      const date = (entry) => Date.parse(value(entry, 'date')) || 0;
      return date(b) - date(a);
    }).map((story, i) => {
      const date = value(story, 'date');
      const parsed = new Date(date);
      const valid = date && !Number.isNaN(parsed.getTime());
      const dateLabel = valid ? new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(parsed) : '';
      return h('article', { key: story.get?.('slug') || i },
        h('h3', null, value(story, 'title')),
        h('div', { className: 'item-details' },
          h('span', { className: 'item-primary' }, value(story, 'category')),
          h('span', { className: 'item-secondary' },
            h('time', { dateTime: valid ? parsed.toISOString().slice(0, 7) : '' }, dateLabel))),
        h(RichText, { text: value(story, 'body') }));
    });
  }

  function Details({ item, path, always }) {
    const category = get(item, 'category');
    const date = get(item, 'date');
    if (!always && !category && !date) return null;
    return h('div', { className: 'item-details' },
      (always || category) && h('span', { className: 'item-primary', ...field(`${path}.category`) }, category),
      (always || date) && h('span', { className: 'item-secondary' },
        h('time', { dateTime: date || '', ...field(`${path}.date_label`) }, get(item, 'date_label'))));
  }

  function WritingIndexPreview({ entry, widgetFor, getCollection }) {
    const blocks = array(value(entry, 'blocks'));
    return h(Site, { entry, index: true }, blocks.map((block, i) => {
      if (get(block, 'type') && get(block, 'type') !== 'section') return null;
      const path = `blocks.${i}`;
      const quote = get(block, 'quote');
      const featured = get(block, 'featured');
      const featuredPath = `${path}.featured`;
      return h('section', { key: i },
        h('h2', field(`${path}.heading`), get(block, 'heading')),
        h(Details, { item: block, path }),
        get(block, 'content') && widgetFor(`${path}.content`),
        get(block, 'showWriting') && h(WritingCollection, { getCollection }),
        quote && h('blockquote', null,
          h('div', field(`${path}.quote.content`), h(RichText, { text: get(quote, 'content') })),
          h('cite', null, get(quote, 'attribution_url')
            ? h('a', { href: get(quote, 'attribution_url'), ...field(`${path}.quote.attribution`) }, get(quote, 'attribution'))
            : h('span', field(`${path}.quote.attribution`), get(quote, 'attribution')))),
        featured && h('article', null,
          h('h3', field(`${featuredPath}.title`), get(featured, 'url')
            ? h('a', { href: get(featured, 'url') }, get(featured, 'title'))
            : get(featured, 'title')),
          h(Details, { item: featured, path: featuredPath, always: true }),
          get(featured, 'content') && widgetFor(`${featuredPath}.content`),
          get(featured, 'postscript') && h('aside', { className: 'postscript' }, widgetFor(`${featuredPath}.postscript`))));
    }));
  }

  CMS.registerPreviewStyle('/styles/styles.css');
  CMS.registerPreviewStyle('https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap');
  CMS.registerPreviewStyle('/admin/preview.css');
  CMS.registerPreviewTemplate('writing', PostPreview);
  CMS.registerPreviewTemplate('fifty-words', PostPreview);
  CMS.registerPreviewTemplate('writing-index', WritingIndexPreview);
  CMS.registerPreviewTemplate('home-page', PageSectionsPreview);
  CMS.registerPreviewTemplate('resume-page', PageSectionsPreview);
}

if (typeof CMS !== 'undefined') registerPreviews(CMS);
// CMS.registerEditorComponent(definition);
