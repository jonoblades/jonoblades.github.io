import { beforeEach, describe, expect, it, vi } from 'vitest';
import MarkdownIt from 'markdown-it';
import { registerPreviews } from '../../src/admin/admin.js';

const immutable = (data) => ({
  get: (key) => wrap(data?.[key]),
  getIn: (path) => wrap(path.reduce((item, key) => item?.[key], data)),
});
const wrap = (value) => Array.isArray(value)
  ? { toArray: () => value.map(wrap) }
  : value && typeof value === 'object' ? immutable(value) : value;

describe('CMS previews', () => {
  let templates, styles, effects, updates, state, cms;
  const h = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity).filter(Boolean) });
  const expand = (node) => {
    if (!node || typeof node !== 'object') return node;
    if (typeof node.type === 'function') return expand(node.type({ ...node.props, children: node.children }));
    return { ...node, children: node.children.map(expand).flat().filter(Boolean) };
  };
  const find = (node, predicate) => {
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.flatMap((child) => find(child, predicate));
    return [...(predicate(node) ? [node] : []), ...(node.children || []).flatMap((child) => find(child, predicate))];
  };

  beforeEach(() => {
    templates = {};
    styles = [];
    effects = [];
    updates = [];
    state = undefined;
    window.marked = {
      parse: vi.fn((text, options) => new MarkdownIt({ html: true, breaks: options.breaks }).render(text)),
    };
    window.DOMPurify = {
      sanitize: vi.fn((html) => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        doc.querySelectorAll('script').forEach((element) => element.remove());
        doc.querySelectorAll('*').forEach((element) => {
          for (const attr of Array.from(element.attributes)) {
            if (attr.name.startsWith('on') || (attr.name === 'href' && /^\s*javascript:/i.test(attr.value))) {
              element.removeAttribute(attr.name);
            }
          }
        });
        return doc.body.innerHTML;
      }),
    };
    cms = {
      React: {
        createElement: h,
        useEffect: (effect) => effects.push(effect),
        useRef: () => ({ current: null }),
        useState: (initial) => [state ?? initial, (next) => updates.push(next)],
      },
      registerPreviewStyle: (style) => styles.push(style),
      registerPreviewTemplate: (name, component) => { templates[name] = component; },
    };
    registerPreviews(cms);
  });

  it('registers page and writing targets with the site styles', () => {
    expect(Object.keys(templates)).toEqual([
      'writing', 'fifty-words', 'writing-index', 'home-page', 'resume-page',
    ]);
    expect(styles).toContain('/styles/styles.css');
    expect(styles).toContain('/admin/preview.css');
    expect(styles.some((url) => url.includes('family=Inter'))).toBe(true);
  });

  it.each(['home-page', 'resume-page'])('%s previews editable page sections', (name) => {
    const widgetFor = vi.fn((path) => h('p', { 'data-widget': path }, path));
    const entry = immutable({ data: {
      title: 'Page title',
      heading: 'Unsaved heading',
      subtitle: 'Page subtitle',
      tags_label: 'Topics',
      tags: ['Accessibility'],
      blocks: [
        {
          heading: 'Profile',
          content: 'Unsaved section content',
          skills: [{ label: 'Front-end', content: 'Angular and TypeScript' }],
          entries: [{
            title: 'Project',
            url: 'https://example.com',
            context: 'Professional project',
            date: '2026-06-26',
            date_label: '26 June 2026',
            content: 'Project details',
            hide_content_in_cv: true,
          }],
          highlighted: true,
          hide_in_cv: true,
        },
      ],
    } });
    const preview = templates[name]({ entry, widgetFor });
    const site = preview.type({ ...preview.props, children: preview.children });
    const chrome = site.children[0];
    const tree = expand(site);
    const heading = find(tree, (node) => node.type === 'h1')[0];
    const section = find(tree, (node) => node.type === 'section')[0];

    expect(tree.props.className).toBe('cms-preview-site');
    expect(chrome.props.title).toBe('Unsaved heading');
    expect(heading.children).toEqual(['Unsaved heading']);
    expect(find(tree, (node) => node.props['data-key-path'] === 'tags.0')).toHaveLength(1);
    expect(section.props.className).toBe('highlighted-items no-cv-mode');
    expect(find(tree, (node) => node.props['data-key-path'] === 'blocks.0.heading')).toHaveLength(1);
    expect(find(tree, (node) => node.props['data-key-path'] === 'blocks.0.skills.0.content')).toHaveLength(1);
    expect(find(tree, (node) => node.props['data-key-path'] === 'blocks.0.entries.0.date_label')).toHaveLength(1);
    expect(widgetFor.mock.calls.map(([path]) => path)).toEqual([
      'blocks.0.content',
      'blocks.0.entries.0.content',
    ]);
    expect(find(tree, (node) => node.props.className === 'no-cv-mode')).toHaveLength(1);
  });

  it.each(['writing', 'fifty-words'])('%s uses the live title, tags and body widget', (name) => {
    const widgetFor = vi.fn(() => h('p', {}, 'Live body'));
    const entry = immutable({ data: { title: 'Unsaved', tags: ['Science Fiction'] } });
    const tree = expand(templates[name]({ entry, widgetFor }));
    expect(widgetFor).toHaveBeenCalledWith('body');
    expect(find(tree, (n) => n.type === 'h1')[0].children).toEqual(['Unsaved']);
    expect(find(tree, (n) => n.props['data-key-path'] === 'tags.0')[0].props.href).toBe('/tags/science-fiction/');
    expect(find(tree, (n) => n.type === 'section')).toHaveLength(1);
  });

  it.each([
    [0, '0 words'],
    [99, '99 words'],
    [100, 'Reading time: ~1 min read'],
    [200, 'Reading time: ~1 min read'],
    [201, 'Reading time: ~2 mins'],
  ])('renders post metadata in published order for %i words', (count, label) => {
    const entry = immutable({ data: { last_modified_at: '2026-09-05', body: Array(count).fill('word').join(' ') } });
    const tree = templates.writing({ entry, widgetFor: () => null });
    const site = tree.type({ ...tree.props, children: tree.children });
    const header = site.children[1].children[0].children[0];
    const rendered = header.type(header.props);
    const reading = rendered.children[2];
    expect(reading.props.className).toBe('reading-time no-print');
    expect(reading.children.map((child) => typeof child.type === 'function' ? child.props.part : child.children[0]))
      .toEqual(['Updated: 05 September 2026', 'action-bar', label]);
  });

  it('updates post metadata with the live entry and omits invalid dates', () => {
    const renderHeader = (data) => {
      const tree = templates.writing({ entry: immutable({ data }), widgetFor: () => null });
      const site = tree.type({ ...tree.props, children: tree.children });
      const header = site.children[1].children[0].children[0];
      return header.type(header.props).children[2];
    };
    expect(renderHeader({ last_modified_at: 'bad date', body: '**one** two' }).children.map((child) => child.children[0]))
      .toEqual([undefined, '2 words']);
    expect(renderHeader({ last_modified_at: '2026-12-01', body: 'one' }).children.map((child) => child.children[0]))
      .toEqual(['Updated: 01 December 2026', undefined, '1 words']);
    expect(renderHeader({ showReadTime: false }).children).toHaveLength(1);
  });

  it('uses the live index feed in the shared action bar and omits read time', () => {
    const getAction = (rsslink) => {
      const tree = templates['writing-index']({ entry: immutable({ data: { rsslink } }), widgetFor: vi.fn(), getCollection: vi.fn() });
      const site = tree.type({ ...tree.props, children: tree.children });
      const header = site.children[1].children[0].children[0];
      const reading = header.type(header.props).children[2];
      expect(reading.children).toHaveLength(1);
      return reading.children[0];
    };
    state = { html: '<div class="action-bar"><button class="share-button">Share</button><button class="settings-button">Settings</button></div>', error: '' };
    const render = (rsslink) => {
      const action = getAction(rsslink);
      const doc = new DOMParser().parseFromString(action.type(action.props).props.dangerouslySetInnerHTML.__html, 'text/html');
      return doc.querySelector('.action-bar');
    };
    expect(Array.from(render('/new.xml').children).map((child) => child.className))
      .toEqual(['share-button', 'rss-link btn', 'settings-button']);
    expect(render('/new.xml').querySelector('.rss-link').getAttribute('href')).toBe('/new.xml');
    expect(render('/changed.xml').querySelector('.rss-link').getAttribute('href')).toBe('/changed.xml');
    expect(render('').querySelector('.rss-link')).toBeNull();
    expect(render('javascript:alert(1)').querySelector('.rss-link').hasAttribute('href')).toBe(false);
  });

  it('renders index blocks, nested widgets and optional content from unsaved data', () => {
    const widgetFor = vi.fn((path) => h('p', { 'data-widget': path }, path));
    const entry = immutable({ data: {
      title: 'Writing', heading: 'New heading', tags: ['Fiction'],
      blocks: [{ type: 'section', heading: 'Draft', content: 'text', category: 'Fiction',
        quote: { content: 'First\n\nSecond', attribution: 'Author' },
        featured: { title: 'Feature', content: 'content', postscript: 'after' } }],
    } });
    const tree = expand(templates['writing-index']({ entry, widgetFor, getCollection: vi.fn() }));
    expect(widgetFor.mock.calls.map(([path]) => path)).toEqual([
      'blocks.0.content', 'blocks.0.featured.content', 'blocks.0.featured.postscript',
    ]);
    expect(find(tree, (n) => n.props['data-key-path'] === 'heading')[0].children).toEqual(['New heading']);
    expect(find(tree, (n) => n.props['data-key-path'] === 'blocks.0.quote.content')).toHaveLength(1);
    expect(find(tree, (n) => n.type === 'aside')).toHaveLength(1);
    expect(find(tree, (n) => n.type === 'blockquote')).toHaveLength(1);
  });

  it('parses multiline quotes and fetched content without soft breaks and sanitizes every update', () => {
    const renderQuote = (content) => {
      const entry = immutable({ data: { blocks: [{ type: 'section', quote: { content } }] } });
      const tree = expand(templates['writing-index']({ entry, widgetFor: vi.fn(), getCollection: vi.fn() }));
      return find(tree, (n) => n.props.className === 'cms-preview-richtext')[0].props.dangerouslySetInnerHTML.__html;
    };
    const first = renderQuote('First line\nsecond line\n\nAnother paragraph\n<script>alert(1)</script>');
    expect(first).toContain('<p>First line\nsecond line</p>');
    expect(first).toContain('<p>Another paragraph');
    expect(first).not.toMatch(/<br|<script/);
    const updated = renderQuote('Updated\ntext <img src=x onerror="alert(1)">');
    expect(updated).toContain('Updated\ntext');
    expect(updated).not.toContain('onerror');
    expect(window.marked.parse).toHaveBeenLastCalledWith('Updated\ntext <img src=x onerror="alert(1)">', { breaks: false });
    expect(window.DOMPurify.sanitize).toHaveBeenCalled();

    const entry = immutable({ data: { blocks: [{ type: 'section', showWriting: true }] } });
    const tree = templates['writing-index']({ entry, widgetFor: vi.fn(), getCollection: vi.fn() });
    const collection = tree.children[0].children.find((child) => child.props.getCollection);
    state = { loading: false, error: '', entries: [immutable({ data: { body: 'Fetched\ntext' } })] };
    const rendered = expand(collection.type(collection.props)[0]);
    const html = find(rendered, (n) => n.props.className === 'cms-preview-richtext')[0].props.dangerouslySetInnerHTML.__html;
    expect(html).toContain('<p>Fetched\ntext</p>');
    expect(html).not.toContain('<br');
  });

  it('loads collection data, surfaces failures and ignores updates after unmount', async () => {
    const entry = immutable({ data: { blocks: [{ type: 'section', showWriting: true }] } });
    const getCollection = vi.fn().mockRejectedValue(new Error('offline'));
    const tree = templates['writing-index']({ entry, widgetFor: vi.fn(), getCollection });
    const block = tree.children[0];
    const collection = block.children.find((child) => typeof child.type === 'function' && child.props.getCollection);
    collection.type(collection.props);
    const cleanup = effects.pop()();
    await vi.waitFor(() => expect(updates.some((next) => next.error?.includes('offline'))).toBe(true));
    expect(getCollection).toHaveBeenCalledWith('writing');

    updates.length = 0;
    effects.length = 0;
    collection.type(collection.props);
    const cancel = effects.pop()();
    cancel();
    await Promise.resolve();
    await Promise.resolve();
    expect(updates.filter((next) => next.error)).toHaveLength(0);
    cleanup();
  });

  it('sorts fetched writing by date and renders collection body', () => {
    const entry = immutable({ data: { blocks: [{ type: 'section', showWriting: true }] } });
    const tree = templates['writing-index']({ entry, widgetFor: vi.fn(), getCollection: vi.fn() });
    const collection = tree.children[0].children.find((child) => child.props.getCollection);
    state = { loading: false, error: '', entries: [
      immutable({ slug: 'old', data: { title: 'Old', date: '2025-01-01', body: 'Old body' } }),
      immutable({ slug: 'new', data: { title: 'New', date: '2026-07-01', body: 'New body' } }),
    ] };
    const rendered = collection.type(collection.props);
    expect(rendered.map((item) => item.children[0].children[0])).toEqual(['New', 'Old']);
    expect(rendered[0].children.at(-1).props.text).toBe('New body');
    expect(rendered[0].children[1].children[1].children[0].children).toEqual(['July 2026']);
  });

  it('uses shared chrome and safely updates its title without refetching on edits', async () => {
    const entry = immutable({ data: { title: 'First' } });
    const site = templates.writing({ entry, widgetFor: () => null });
    const chrome = site.type({ ...site.props, children: site.children }).children[0];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true, text: async () => '<template id="preview-site-header"><header><span class="page-title"></span></header></template>',
    });
    try {
      chrome.type(chrome.props);
      const cleanup = effects.pop()();
      await vi.waitFor(() => expect(updates.some((next) => next.html)).toBe(true));
      state = updates.at(-1);
      const rendered = chrome.type({ ...chrome.props, title: '<em>Unsaved</em>' });
      expect(rendered.props.dangerouslySetInnerHTML.__html).toContain('&lt;em&gt;Unsaved&lt;/em&gt;');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      cleanup();
    } finally {
      fetchMock.mockRestore();
    }
  });
});
