/* Host the panorama of the reference implementation on static, fictional data.
   The page is read-only: nothing is written back, and layout changes last for the visit. */
(async () => {
  'use strict';
  // Where the facts of a topic link to. Relative links work on a local server; on
  // GitHub Pages they point to the repository's own copy of the example library.
  const REPO = document.querySelector('meta[name="demo-repo"]')?.content || '';
  const $ = id => document.getElementById(id);
  const toast = $('toast');
  let toastTimer = 0;
  function notify(message) {
    toast.textContent = message; toast.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
  }

  let state;
  try {
    const response = await fetch('data/panorama.json', {cache: 'no-cache'});
    if (!response.ok) throw Error('HTTP ' + response.status);
    state = await response.json();
  } catch (e) {
    $('loading').textContent = '读取示例数据失败：' + e.message;
    return;
  }

  // The example library is frozen on one day. Run the page clock from that day,
  // so "this week", "stale" and the time lens read as they did when it was built.
  const anchor = Date.parse(state.generated_at);
  if (Number.isFinite(anchor)) {
    const Real = Date, offset = anchor - Real.now();
    class DemoDate extends Real {
      constructor(...args) { super(...(args.length ? args : [Real.now() + offset])); }
      static now() { return Real.now() + offset; }
    }
    window.Date = DemoDate;
  }
  // Sources point into the example library. With a repository configured they open on
  // GitHub at the cited line; otherwise they resolve beside the demo folder.
  const base = REPO ? REPO.replace(/\/$/, '') + '/blob/main/' : '../';
  const link = url => typeof url === 'string' && url.startsWith('examples/') ? base + url : url;
  for (const n of state.panorama.nodes) {
    for (const k of ['original', 'gallery', 'history']) if (n.links?.[k]) n.links[k] = link(n.links[k]);
    for (const refs of Object.values(n.facts || {})) for (const r of refs) r.url = link(r.url);
  }
  for (const e of state.panorama.edges) if (e.evidence) e.evidence = {...e.evidence, url: link(e.evidence.url)};

  // Preferences of this visitor only.
  const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem('demo.' + k); localStorage.setItem('demo.' + k, v); } catch {} };
  const root = document.documentElement;
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = pref('theme') || (dark ? 'dark' : 'light');

  const view = $('view');
  const area = document.createElement('section'); area.className = 'atlas';
  // One quiet line above the plate says what this is; it never covers the map's own controls.
  const note = document.createElement('p'); note.className = 'notice demo-notice';
  note.append(Object.assign(document.createElement('strong'), {textContent: '在线演示'}),
    ' · 课题、人物与单位全部虚构 · All topics and people are fictional · ',
    Object.assign(document.createElement('a'), {href: REPO || '../', textContent: '规范与源码', rel: 'noopener'}));
  view.replaceChildren(note, area);
  const atlas = new ResearchPanorama(area, state, {
    writable: false, drawer: () => notify('演示版只含科研全景'), notify,
    clearSearch: () => { search.value = ''; }, covered: () => false,
    layoutChanged: () => {}, changed: () => {}
  }, {});

  // Search and the light/dark switch sit in the panorama's own toolbars.
  const label = document.createElement('label'); label.className = 'searchbox';
  const search = document.createElement('input');
  search.type = 'search'; search.placeholder = '搜索课题或名称'; search.setAttribute('aria-label', search.placeholder); search.autocomplete = 'off';
  label.append(search); atlas.toolbar.prepend(label);
  search.addEventListener('input', () => atlas.search(search.value.trim()));
  addEventListener('keydown', e => {
    if (e.key === '/' && document.activeElement !== search && !e.target.closest?.('input,textarea,select')) { e.preventDefault(); search.focus(); }
  });
  const theme = document.createElement('button');
  theme.type = 'button'; theme.className = 'atlas-theme';
  const paint = () => { const d = root.dataset.theme === 'dark'; theme.textContent = d ? '浅色' : '深色'; theme.setAttribute('aria-label', d ? '切换浅色模式' : '切换深色模式'); };
  theme.addEventListener('click', () => { root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; pref('theme', root.dataset.theme); paint(); });
  paint(); atlas.utilities.prepend(theme);
  window.demoAtlas = atlas;
})();
