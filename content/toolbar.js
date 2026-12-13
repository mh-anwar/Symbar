// The Symbar toolbar: a bar along the bottom of the page with the symbol sets,
// a search box, your recent and custom symbols. Clicking a symbol types it
// where your cursor was (content/insert.js), or copies it if there's no text
// box to type into.
//
// Injected on demand by the background (toolbar icon or keyboard shortcut,
// through activeTab), never on page load. Running it again is harmless: the
// second run finds globalThis.SymbarToolbar and stops. Everything is built
// with createElement/textContent inside a closed shadow root.
(() => {
  if (globalThis.SymbarToolbar) return;

  const api = globalThis.browser ?? globalThis.chrome;
  const SETS = globalThis.SymbarSymbols || [];
  const { search, nameOf } = globalThis.SymbarSearch;
  const { createFieldTracker, typeOrCopy } = globalThis.SymbarInsert;
  const RECENT_MAX = 20;
  const isMac = /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform || navigator.platform || '');
  const pasteKey = isMac ? 'Cmd+V' : 'Ctrl+V';

  let host = null;
  let root = null;
  let ui = null;
  let tracker = null;
  let state = {
    mode: 'dark',
    height: 25,
    recent: [],
    custom: [],
    tab: null,
    query: '',
    minimized: false,
    shortcut: '',
  };

  function alive() {
    try {
      return !!api?.runtime?.id;
    } catch {
      return false;
    }
  }

  async function getSync(keys) {
    if (!alive()) return {};
    try {
      return (await api.storage.sync.get(keys)) || {};
    } catch {
      return {};
    }
  }

  function setSync(values) {
    if (!alive()) return;
    try {
      api.storage.sync.set(values).catch?.(() => undefined);
    } catch {
      // extension was updated or removed; nothing to save to
    }
  }

  /** Tell the background to bump a usage count (just the kind, never the symbol). */
  function count(what) {
    if (!alive()) return;
    try {
      api.runtime.sendMessage({ type: 'symbar:count', what }).catch?.(() => undefined);
    } catch {
      // ignore
    }
  }

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('aria-') || key === 'role' || key.startsWith('data-'))
        node.setAttribute(key, value);
      else node[key] = value;
    }
    for (const child of children) node.append(child);
    return node;
  }

  // ---------------------------------------------------------------------------
  // Building

  function build() {
    host = document.createElement('symbar-toolbar');
    // Inline so page CSS can't move or hide it. CSSOM, so a strict page CSP is fine.
    for (const [prop, value] of [
      ['all', 'initial'],
      ['position', 'fixed'],
      ['left', '0'],
      ['right', '0'],
      ['bottom', '0'],
      ['z-index', '2147483647'],
      ['display', 'block'],
    ]) {
      host.style.setProperty(prop, value, 'important');
    }
    root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = globalThis.SymbarStyle || '';
    root.append(style);

    const tabs = el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Symbol sets' });
    const searchBox = el('input', {
      class: 'search',
      type: 'search',
      placeholder: 'Search: e acute, arrow, euro…',
      autocomplete: 'off',
      spellcheck: false,
      'aria-label': 'Search symbols by name',
    });
    const settingsBtn = el('button', { class: 'act', type: 'button', text: 'Settings' });
    const themeBtn = el('button', { class: 'act', type: 'button' });
    const hideBtn = el('button', {
      class: 'act',
      type: 'button',
      text: 'Hide',
      title: 'Shrink to a small button',
    });
    const closeBtn = el('button', {
      class: 'act x',
      type: 'button',
      text: '×',
      title: 'Close (Esc)',
      'aria-label': 'Close Symbar',
    });
    const grid = el('div', { class: 'grid', role: 'group', 'aria-label': 'Symbols' });
    const status = el('span', { class: 'status', role: 'status' });
    const hint = el('span', { class: 'hint' });
    const bar = el('div', { class: 'bar', role: 'region', 'aria-label': 'Symbar' }, [
      el('div', { class: 'top' }, [
        tabs,
        searchBox,
        el('div', { class: 'actions' }, [settingsBtn, themeBtn, hideBtn, closeBtn]),
      ]),
      grid,
      el('div', { class: 'foot' }, [status, hint]),
    ]);
    const miniOpen = el('button', { type: 'button', text: 'Symbar', title: 'Open Symbar' });
    const miniClose = el('button', {
      type: 'button',
      text: '×',
      title: 'Close',
      'aria-label': 'Close Symbar',
    });
    const mini = el('div', { class: 'mini', hidden: true }, [miniOpen, miniClose]);
    const wrap = el('div', { class: 'wrap' }, [bar, mini]);
    root.append(wrap);

    ui = { wrap, bar, tabs, searchBox, grid, status, hint, themeBtn, mini, miniOpen };

    // Keep focus (and the caret) in the page's text box when clicking our
    // buttons. The search box still takes focus normally.
    wrap.addEventListener('mousedown', (e) => {
      const target = e.composedPath()[0];
      if (target !== searchBox) e.preventDefault();
    });

    settingsBtn.addEventListener('click', () => {
      if (!alive()) return;
      api.runtime.sendMessage({ type: 'symbar:open-settings' }).catch?.(() => undefined);
    });
    themeBtn.addEventListener('click', () => {
      state.mode = state.mode === 'dark' ? 'light' : 'dark';
      applyTheme();
      setSync({ mode: state.mode });
    });
    hideBtn.addEventListener('click', () => setMinimized(true));
    closeBtn.addEventListener('click', () => close());
    miniOpen.addEventListener('click', () => setMinimized(false));
    miniClose.addEventListener('click', () => close());

    tabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab');
      if (!btn) return;
      selectTab(btn.dataset.tab, true);
    });
    tabs.addEventListener('keydown', onTabsKey);

    searchBox.addEventListener('input', () => {
      state.query = searchBox.value;
      render();
    });
    searchBox.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const first = grid.querySelector('.sym');
        if (first) choose(first.dataset.value, first);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        grid.querySelector('.sym')?.focus();
      } else if (e.key === 'Escape' && searchBox.value) {
        e.preventDefault();
        e.stopPropagation();
        searchBox.value = '';
        state.query = '';
        render();
      }
    });

    grid.addEventListener('click', (e) => {
      const btn = e.target.closest('.sym');
      if (btn) choose(btn.dataset.value, btn);
      const settingsLink = e.target.closest('[data-open-settings]');
      if (settingsLink) settingsBtn.click();
    });
    grid.addEventListener('keydown', onGridKey);
    grid.addEventListener('mouseover', (e) => describe(e.target.closest('.sym')));
    grid.addEventListener('focusin', (e) => describe(e.target.closest('.sym')));
    grid.addEventListener('mouseleave', () => describe(null));

    wrap.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(true);
      }
    });

    // Our own keys shouldn't trigger the page's shortcuts (e.g. "/" or "j").
    for (const type of ['keydown', 'keyup', 'keypress']) {
      wrap.addEventListener(type, (e) => e.stopPropagation());
    }

    tracker = createFieldTracker((node) => node === host);
    tracker.captureNow();
    document.documentElement.append(host);
  }

  function applyTheme() {
    ui.wrap.classList.toggle('dark', state.mode === 'dark');
    ui.themeBtn.textContent = state.mode === 'dark' ? 'Light' : 'Dark';
    ui.themeBtn.title = state.mode === 'dark' ? 'Switch to light colours' : 'Switch to dark colours';
  }

  function applyHeight() {
    const h = Math.min(60, Math.max(10, Number(state.height) || 25));
    ui.grid.style.setProperty('--grid-max', `${h}vh`);
  }

  function updateHint() {
    ui.hint.textContent = state.shortcut
      ? `${state.shortcut} opens and closes · Esc closes`
      : 'Esc closes';
  }

  // ---------------------------------------------------------------------------
  // Tabs and symbols

  function tabList() {
    return [
      { id: 'recent', label: 'Recent' },
      { id: 'custom', label: 'Custom' },
      ...SETS.map((s) => ({ id: s.id, label: s.label })),
    ];
  }

  function renderTabs() {
    const frag = document.createDocumentFragment();
    for (const t of tabList()) {
      const selected = !state.query && state.tab === t.id;
      frag.append(
        el('button', {
          class: 'tab',
          type: 'button',
          role: 'tab',
          text: t.label,
          tabIndex: selected ? 0 : -1,
          'aria-selected': String(selected),
          'data-tab': t.id,
        }),
      );
    }
    ui.tabs.replaceChildren(frag);
    if (![...ui.tabs.children].some((b) => b.tabIndex === 0)) ui.tabs.firstChild.tabIndex = 0;
  }

  function selectTab(id, remember) {
    state.tab = id;
    if (state.query) {
      state.query = '';
      ui.searchBox.value = '';
    }
    if (remember) setSync({ last_category: id });
    render();
    ui.grid.scrollTop = 0;
  }

  function onTabsKey(e) {
    const tabs = [...ui.tabs.querySelectorAll('.tab')];
    const i = tabs.indexOf(e.target);
    if (i < 0) return;
    let next = null;
    if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
    else if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
    else if (e.key === 'Home') next = tabs[0];
    else if (e.key === 'End') next = tabs[tabs.length - 1];
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      ui.grid.querySelector('.sym')?.focus();
      return;
    }
    if (!next) return;
    e.preventDefault();
    selectTab(next.dataset.tab, true);
    ui.tabs.querySelector(`[data-tab="${next.dataset.tab}"]`)?.focus();
  }

  function symButton(value, name) {
    const btn = el('button', {
      class: value.length > 2 ? 'sym text' : 'sym',
      type: 'button',
      text: value,
      title: name ? `${value}  ${name}` : value,
      tabIndex: -1,
      'aria-label': name || value,
      'data-value': value,
      'data-name': name || '',
    });
    return btn;
  }

  function emptyNote(text, withSettingsLink) {
    const note = el('p', { class: 'empty', text });
    if (withSettingsLink) {
      note.append(' ');
      note.append(el('button', { type: 'button', text: 'Open Settings', 'data-open-settings': '1' }));
    }
    return note;
  }

  function currentItems() {
    if (state.query.trim()) {
      return search(state.query, SETS).map((r) => [r.symbol, r.name]);
    }
    if (state.tab === 'recent') return state.recent.map((s) => [s, nameOf(s, SETS)]);
    if (state.tab === 'custom') return state.custom.map((s) => [s, nameOf(s, SETS)]);
    const set = SETS.find((s) => s.id === state.tab) || SETS[0];
    return set ? set.items.map((it) => [it[0], it[1]]) : [];
  }

  function render() {
    renderTabs();
    const items = currentItems();
    const frag = document.createDocumentFragment();
    if (items.length === 0) {
      if (state.query.trim()) {
        frag.append(emptyNote(`Nothing matches "${state.query.trim()}". Try one word, like "arrow" or "acute".`));
      } else if (state.tab === 'recent') {
        frag.append(emptyNote('Nothing yet. The symbols you use will collect here.'));
      } else if (state.tab === 'custom') {
        frag.append(emptyNote('You can add your own symbols, letters or bits of text in Settings.', true));
      }
    }
    for (const [value, name] of items) frag.append(symButton(value, name));
    ui.grid.replaceChildren(frag);
    const first = ui.grid.querySelector('.sym');
    if (first) first.tabIndex = 0;
  }

  function onGridKey(e) {
    const buttons = [...ui.grid.querySelectorAll('.sym')];
    const i = buttons.indexOf(e.target);
    if (i < 0) return;
    let next = null;
    if (e.key === 'ArrowRight') next = buttons[i + 1];
    else if (e.key === 'ArrowLeft') next = buttons[i - 1];
    else if (e.key === 'Home') next = buttons[0];
    else if (e.key === 'End') next = buttons[buttons.length - 1];
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      // Nearest button in the next/previous row.
      const here = e.target.getBoundingClientRect();
      const down = e.key === 'ArrowDown';
      let best = null;
      let bestScore = Infinity;
      for (const b of buttons) {
        const r = b.getBoundingClientRect();
        const dy = down ? r.top - here.bottom : here.top - r.bottom;
        if (dy < -2) continue;
        const score = dy * 1000 + Math.abs(r.left - here.left);
        if (score < bestScore) {
          best = b;
          bestScore = score;
        }
      }
      if (!best && !down) {
        e.preventDefault();
        ui.searchBox.focus();
        return;
      }
      next = best;
    }
    if (!next) return;
    e.preventDefault();
    e.target.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  }

  function describe(btn) {
    if (!ui) return;
    // Let "Typed é" stay up for a moment even if the pointer moves.
    if (Date.now() < flashUntil) return;
    if (!btn) {
      ui.status.replaceChildren(document.createTextNode(defaultStatus()));
      return;
    }
    const b = el('b', { text: btn.dataset.value.length > 12 ? 'Custom text' : btn.dataset.value });
    ui.status.replaceChildren(b, document.createTextNode(btn.dataset.name || ''));
  }

  function defaultStatus() {
    return 'Click a symbol to type it where your cursor is.';
  }

  let flashUntil = 0;
  function flash(text) {
    ui.status.replaceChildren(document.createTextNode(text));
    flashUntil = Date.now() + 1500;
    clearTimeout(flash.timer);
    flash.timer = setTimeout(() => {
      flashUntil = 0;
      describe(null);
    }, 3500);
  }

  async function choose(value, btn) {
    if (!value) return;
    const result = await typeOrCopy(value, tracker);
    const shown = value.length > 12 ? 'it' : value;
    if (result === 'inserted') {
      flash(`Typed ${shown}.`);
      count('insert');
    } else if (result === 'copied') {
      flash(`Copied ${shown}. Click into a text box and press ${pasteKey} to paste it.`);
      count('copy');
    } else {
      flash(`Couldn't type or copy ${shown} here.`);
    }
    if (btn) {
      btn.classList.add('done');
      setTimeout(() => btn.classList.remove('done'), 400);
    }
    if (result !== 'failed') addRecent(value);
  }

  function addRecent(value) {
    // Stored oldest first, like earlier versions; shown newest first.
    getSync('recently_used').then((data) => {
      const list = Array.isArray(data.recently_used) ? data.recently_used : [];
      const next = list.filter((v) => v !== value);
      next.push(value);
      while (next.length > RECENT_MAX) next.shift();
      setSync({ recently_used: next });
    });
  }

  // ---------------------------------------------------------------------------
  // Open, close, minimize

  function setMinimized(on) {
    state.minimized = on;
    ui.bar.hidden = on;
    ui.mini.hidden = !on;
    if (on) ui.miniOpen.focus({ preventScroll: true });
  }

  function onStorage(changes, area) {
    if (area !== 'sync' || !ui) return;
    if (changes.mode) {
      state.mode = changes.mode.newValue === 'light' ? 'light' : 'dark';
      applyTheme();
    }
    if (changes.toolbar_height) {
      state.height = changes.toolbar_height.newValue;
      applyHeight();
    }
    if (changes.recently_used || changes.cust_btns) {
      if (changes.recently_used) state.recent = recentList(changes.recently_used.newValue);
      if (changes.cust_btns) state.custom = customList(changes.cust_btns.newValue);
      // Only redraw when it shows on screen, and don't reshuffle Recent
      // under the pointer while it's being clicked.
      const shown = !state.query && (state.tab === 'recent' || state.tab === 'custom');
      if (shown && !(state.tab === 'recent' && ui.wrap.matches(':hover'))) render();
    }
  }

  function recentList(raw) {
    return (Array.isArray(raw) ? raw : []).filter((v) => typeof v === 'string' && v).reverse();
  }

  function customList(raw) {
    return (Array.isArray(raw) ? raw : []).filter((v) => typeof v === 'string' && v.trim());
  }

  async function open(opts = {}) {
    if (host) {
      setMinimized(false);
      if (opts.focusSearch) ui.searchBox.focus({ preventScroll: true });
      return;
    }
    const data = await getSync([
      'mode',
      'toolbar_height',
      'recently_used',
      'cust_btns',
      'last_category',
    ]);
    if (host) return; // opened twice at once
    state.mode = data.mode === 'light' ? 'light' : 'dark';
    state.height = data.toolbar_height || 25;
    state.recent = recentList(data.recently_used);
    state.custom = customList(data.cust_btns);
    state.shortcut = typeof opts.shortcut === 'string' ? opts.shortcut : '';
    state.query = '';
    state.minimized = false;
    const known = tabList().some((t) => t.id === data.last_category);
    state.tab = known ? data.last_category : state.recent.length ? 'recent' : SETS[0]?.id;
    build();
    applyTheme();
    applyHeight();
    updateHint();
    render();
    describe(null);
    if (alive()) api.storage.onChanged.addListener(onStorage);
    if (opts.focusSearch) ui.searchBox.focus({ preventScroll: true });
    // The welcome page's practice bar isn't a real use.
    if (opts.via !== 'welcome') count(opts.via === 'shortcut' ? 'shortcut_open' : 'open');
  }

  /** Close; with `refocus`, put the caret back in the box the user was typing in. */
  function close(refocus) {
    if (!host) return;
    const t = tracker;
    host.remove();
    try {
      api.storage.onChanged.removeListener(onStorage);
    } catch {
      // ignore
    }
    if (refocus) t?.restore();
    t?.stop();
    host = null;
    root = null;
    ui = null;
    tracker = null;
  }

  function toggle(opts = {}) {
    if (host && !state.minimized) close(true);
    else open(opts);
  }

  globalThis.SymbarToolbar = {
    open,
    close,
    toggle,
    isOpen: () => !!host,
  };
})();
