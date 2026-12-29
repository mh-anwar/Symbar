// The Symbar panel: a small floating character picker, docked bottom-right,
// with a search box, sets of symbols, and your recent and custom ones.
// Clicking a symbol types it where your cursor was (content/insert.js), or
// copies it if there's no text box to type into. Drag it by any empty part to
// move it; the spot is remembered.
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
  const POS_KEY = 'symbar_panel_pos';
  const SHORTCUT_USED_KEY = 'symbar_shortcut_used';
  const MARGIN = 16;
  const isMac = /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform || navigator.platform || '');
  const pasteKey = isMac ? 'Cmd+V' : 'Ctrl+V';
  // Short names for the category row.
  const SHORT = { more: 'More', scripts: 'Super/sub', currency: 'Money', common: 'Other' };
  const darkQuery = globalThis.matchMedia?.('(prefers-color-scheme: dark)');

  let host = null;
  let ui = null;
  let tracker = null;
  const state = {
    mode: 'system',
    recent: [],
    custom: [],
    tab: null,
    query: '',
    minimized: false,
    shortcut: '',
    shortcutUsed: false,
    searched: false, // search_used is reported once per open
    pos: null, // { right, bottom } in px from the window's corner; null = docked
  };

  function alive() {
    try {
      return !!api?.runtime?.id;
    } catch {
      return false;
    }
  }

  async function get(area, keys) {
    if (!alive()) return {};
    try {
      return (await api.storage[area].get(keys)) || {};
    } catch {
      return {};
    }
  }

  function set(area, values) {
    if (!alive()) return;
    try {
      api.storage[area].set(values).catch?.(() => undefined);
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

  /** Tell the background a panel action was used (lib/telemetry.js; just the action, never a symbol). */
  function feature(action, option) {
    if (!alive()) return;
    try {
      api.runtime.sendMessage({ type: 'symbar:feature', action, option }).catch?.(() => undefined);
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

  /** A small line icon. `d` is an SVG path in a 16x16 box. */
  function icon(d) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.5');
    path.setAttribute('stroke-linecap', 'round');
    svg.append(path);
    return svg;
  }
  const ICON_CLOSE = 'M4 4l8 8M12 4l-8 8';
  const ICON_MENU = 'M3.5 8h.01M8 8h.01M12.5 8h.01';

  // ---------------------------------------------------------------------------
  // Building

  function build() {
    host = document.createElement('symbar-toolbar');
    // Inline so page CSS can't move or hide it. CSSOM, so a strict page CSP is fine.
    for (const [prop, value] of [
      ['all', 'initial'],
      ['position', 'fixed'],
      ['z-index', '2147483647'],
      ['display', 'block'],
    ]) {
      host.style.setProperty(prop, value, 'important');
    }
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = globalThis.SymbarStyle || '';
    root.append(style);

    const searchBox = el('input', {
      class: 'search',
      type: 'search',
      placeholder: 'Search: e acute, arrow, euro',
      autocomplete: 'off',
      spellcheck: false,
      'aria-label': 'Search symbols by name',
    });
    const menuBtn = el('button', {
      class: 'icon',
      type: 'button',
      title: 'Menu',
      'aria-label': 'Menu',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
    });
    menuBtn.append(icon(ICON_MENU));
    menuBtn.querySelector('path').setAttribute('stroke-width', '2.4');
    const closeBtn = el('button', {
      class: 'icon',
      type: 'button',
      title: 'Close (Esc)',
      'aria-label': 'Close Symbar',
    });
    closeBtn.append(icon(ICON_CLOSE));

    const menu = el('div', { class: 'menu', role: 'menu', 'aria-label': 'Symbar menu', hidden: true });
    const item = (text, action, role = 'menuitem') => {
      const b = el('button', { type: 'button', role, tabIndex: -1, 'data-action': action });
      b.append(el('span', { class: 'tick', 'aria-hidden': 'true' }), el('span', { text }));
      return b;
    };
    menu.append(
      item('Settings', 'settings'),
      el('hr'),
      el('div', { class: 'label', text: 'Theme', 'aria-hidden': 'true' }),
      item('Match system', 'theme:system', 'menuitemradio'),
      item('Light', 'theme:light', 'menuitemradio'),
      item('Dark', 'theme:dark', 'menuitemradio'),
      el('hr'),
      item('Minimise', 'minimise'),
      item('Move back to the corner', 'dock'),
    );

    const head = el('div', { class: 'head' }, [searchBox, menuBtn, closeBtn]);
    const cats = el('div', { class: 'cats', role: 'tablist', 'aria-label': 'Symbol sets' });
    const grid = el('div', { class: 'grid', role: 'group', 'aria-label': 'Symbols' });
    const foot = el('div', { class: 'foot', role: 'status' });
    // The rating ask (lib/rate-ask.js); the background says when to show it.
    const later = el('button', {
      class: 'icon',
      type: 'button',
      title: 'Not now',
      'aria-label': 'Not now',
      'data-answer': 'later',
    });
    later.append(icon(ICON_CLOSE));
    const ask = el('div', { class: 'ask', hidden: true }, [
      el('span', { text: 'Is Symbar helping?' }),
      el('button', { class: 'answer', type: 'button', text: 'Yes', 'data-answer': 'yes' }),
      el('button', { class: 'answer', type: 'button', text: 'Not really', 'data-answer': 'no' }),
      later,
    ]);
    const panel = el('div', { class: 'panel', role: 'dialog', 'aria-label': 'Symbar' }, [
      head,
      cats,
      grid,
      ask,
      foot,
      menu,
    ]);
    const mini = el('button', { class: 'mini', type: 'button', title: 'Open Symbar', hidden: true }, [
      el('span', { text: 'é', 'aria-hidden': 'true' }),
      document.createTextNode('Symbar'),
    ]);
    const wrap = el('div', { class: 'wrap' }, [panel, mini]);
    root.append(wrap);

    ui = { wrap, panel, searchBox, menuBtn, menu, cats, grid, ask, foot, mini };

    // Keep focus (and the caret) in the page's text box when clicking our
    // buttons. The search box still takes focus normally.
    wrap.addEventListener('mousedown', (e) => {
      if (e.composedPath()[0] !== searchBox) e.preventDefault();
    });
    panel.addEventListener('pointerdown', startDrag);

    menuBtn.addEventListener('click', () => toggleMenu());
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-action]');
      if (b) runMenu(b.dataset.action);
    });
    menu.addEventListener('keydown', onMenuKey);
    closeBtn.addEventListener('click', () => close(true));
    mini.addEventListener('click', () => setMinimized(false));
    ask.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-answer]');
      if (!b) return;
      ask.hidden = true;
      if (alive()) {
        api.runtime.sendMessage({ type: 'symbar:rate', answer: b.dataset.answer }).catch?.(() => undefined);
      }
    });

    cats.addEventListener('click', (e) => {
      const btn = e.target.closest('.cat');
      if (btn) selectTab(btn.dataset.tab, true);
    });
    cats.addEventListener('keydown', onCatsKey);
    // A mouse wheel scrolls the category row sideways.
    cats.addEventListener(
      'wheel',
      (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          cats.scrollLeft += e.deltaY;
          e.preventDefault();
        }
      },
      { passive: false },
    );

    searchBox.addEventListener('input', () => {
      state.query = searchBox.value;
      if (!state.searched && state.query.trim()) {
        state.searched = true;
        feature('search_used');
      }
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
      if (e.target.closest('[data-open-settings]')) runMenu('settings');
    });
    grid.addEventListener('keydown', onGridKey);
    grid.addEventListener('mouseover', (e) => describe(e.target.closest('.sym')));
    grid.addEventListener('focusin', (e) => describe(e.target.closest('.sym')));
    grid.addEventListener('mouseleave', () => describe(null));

    wrap.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (!ui.menu.hidden) closeMenu(true);
      else close(true);
    });
    // Clicks elsewhere in the panel close the menu.
    panel.addEventListener('click', (e) => {
      // The Close button's click still bubbles after it tears down this panel.
      if (ui?.panel !== panel) return;
      if (!menu.hidden && !e.target.closest('.menu') && e.target !== menuBtn && !menuBtn.contains(e.target)) {
        closeMenu(false);
      }
    });

    // Our own keys shouldn't trigger the page's shortcuts (e.g. "/" or "j").
    for (const type of ['keydown', 'keyup', 'keypress']) {
      wrap.addEventListener(type, (e) => e.stopPropagation());
    }

    tracker = createFieldTracker((node) => node === host || node === searchBox);
    tracker.captureNow();
    document.documentElement.append(host);
    darkQuery?.addEventListener?.('change', applyTheme);
    window.addEventListener('resize', placeHost);
  }

  // ---------------------------------------------------------------------------
  // Theme, position

  function isDark() {
    if (state.mode === 'dark') return true;
    if (state.mode === 'light') return false;
    return !!darkQuery?.matches;
  }

  function applyTheme() {
    if (!ui) return;
    ui.wrap.classList.toggle('dark', isDark());
    for (const b of ui.menu.querySelectorAll('[data-action^="theme:"]')) {
      const on = b.dataset.action === `theme:${state.mode}`;
      b.setAttribute('aria-checked', String(on));
      b.querySelector('.tick').textContent = on ? '✓' : '';
    }
  }

  /** Keep the panel inside the window; docked = bottom-right corner. */
  function placeHost() {
    if (!host) return;
    const box = host.getBoundingClientRect();
    const w = box.width || 374;
    const h = box.height || 342;
    let right = state.pos?.right ?? MARGIN;
    let bottom = state.pos?.bottom ?? MARGIN;
    right = Math.min(Math.max(0, right), Math.max(0, window.innerWidth - w));
    bottom = Math.min(Math.max(0, bottom), Math.max(0, window.innerHeight - h));
    host.style.setProperty('right', `${Math.round(right)}px`, 'important');
    host.style.setProperty('bottom', `${Math.round(bottom)}px`, 'important');
    const dockItem = ui?.menu.querySelector('[data-action="dock"]');
    if (dockItem) dockItem.hidden = !state.pos;
  }

  function startDrag(e) {
    if (e.button !== 0 || state.minimized) return;
    const target = e.composedPath()[0];
    if (target.closest?.('button, input, .menu, .grid, .cats')) return;
    e.preventDefault();
    const box = host.getBoundingClientRect();
    const start = {
      x: e.clientX,
      y: e.clientY,
      right: window.innerWidth - box.right,
      bottom: window.innerHeight - box.bottom,
    };
    ui.panel.classList.add('dragging');
    ui.panel.setPointerCapture?.(e.pointerId);
    let moved = false;
    const move = (ev) => {
      moved = true;
      state.pos = {
        right: start.right - (ev.clientX - start.x),
        bottom: start.bottom - (ev.clientY - start.y),
      };
      placeHost();
    };
    const up = () => {
      ui?.panel.classList.remove('dragging');
      ui?.panel.removeEventListener('pointermove', move);
      ui?.panel.removeEventListener('pointerup', up);
      ui?.panel.removeEventListener('pointercancel', up);
      if (state.pos && Math.abs(state.pos.right - MARGIN) < 6 && Math.abs(state.pos.bottom - MARGIN) < 6) {
        state.pos = null;
      }
      placeHost();
      set('local', { [POS_KEY]: state.pos });
      if (moved) feature('toolbar_moved');
    };
    ui.panel.addEventListener('pointermove', move);
    ui.panel.addEventListener('pointerup', up);
    ui.panel.addEventListener('pointercancel', up);
  }

  // ---------------------------------------------------------------------------
  // Menu

  function toggleMenu() {
    if (ui.menu.hidden) openMenu();
    else closeMenu(true);
  }

  function openMenu() {
    ui.menu.hidden = false;
    ui.menuBtn.setAttribute('aria-expanded', 'true');
    ui.menu.querySelector('button:not([hidden])')?.focus();
  }

  function closeMenu(refocus) {
    ui.menu.hidden = true;
    ui.menuBtn.setAttribute('aria-expanded', 'false');
    if (refocus) ui.menuBtn.focus();
  }

  function onMenuKey(e) {
    const items = [...ui.menu.querySelectorAll('button:not([hidden])')];
    const i = items.indexOf(e.target);
    let next = null;
    if (e.key === 'ArrowDown') next = items[(i + 1) % items.length];
    else if (e.key === 'ArrowUp') next = items[(i - 1 + items.length) % items.length];
    else if (e.key === 'Home') next = items[0];
    else if (e.key === 'End') next = items[items.length - 1];
    else if (e.key === 'Tab') closeMenu(false);
    if (next) {
      e.preventDefault();
      next.focus();
    }
  }

  function runMenu(action) {
    closeMenu(false);
    if (action === 'settings') {
      if (alive()) api.runtime.sendMessage({ type: 'symbar:open-settings' }).catch?.(() => undefined);
    } else if (action.startsWith('theme:')) {
      state.mode = action.slice(6);
      applyTheme();
      set('sync', { mode: state.mode });
      feature('theme_changed', state.mode);
    } else if (action === 'minimise') {
      setMinimized(true);
      feature('toolbar_minimised');
    } else if (action === 'dock') {
      state.pos = null;
      placeHost();
      set('local', { [POS_KEY]: null });
      feature('toolbar_docked');
    }
  }

  // ---------------------------------------------------------------------------
  // Categories and symbols

  function tabList() {
    return [
      { id: 'recent', label: 'Recent' },
      { id: 'custom', label: 'Mine' },
      ...SETS.map((s) => ({ id: s.id, label: SHORT[s.id] || s.label, title: s.label })),
    ];
  }

  function renderCats() {
    const frag = document.createDocumentFragment();
    for (const t of tabList()) {
      const selected = !state.query.trim() && state.tab === t.id;
      frag.append(
        el('button', {
          class: 'cat',
          type: 'button',
          role: 'tab',
          text: t.label,
          title: t.title || t.label,
          tabIndex: selected ? 0 : -1,
          'aria-selected': String(selected),
          'data-tab': t.id,
        }),
      );
    }
    ui.cats.replaceChildren(frag);
    if (![...ui.cats.children].some((b) => b.tabIndex === 0)) ui.cats.firstChild.tabIndex = 0;
  }

  function showSelectedCat() {
    const b = ui.cats.querySelector('[aria-selected="true"]');
    if (!b) return;
    const first = ui.cats.firstElementChild;
    const left = b.offsetLeft - first.offsetLeft;
    if (left < ui.cats.scrollLeft || left + b.offsetWidth > ui.cats.scrollLeft + ui.cats.clientWidth) {
      // Line up the set before it with the start of the row, so neither is cut off.
      const prev = b.previousElementSibling ?? b;
      ui.cats.scrollLeft = prev.offsetLeft - first.offsetLeft;
    }
  }

  function selectTab(id, remember) {
    state.tab = id;
    if (state.query) {
      state.query = '';
      ui.searchBox.value = '';
    }
    if (remember) set('sync', { last_category: id });
    render();
    showSelectedCat();
    ui.grid.scrollTop = 0;
  }

  function onCatsKey(e) {
    const tabs = [...ui.cats.querySelectorAll('.cat')];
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
    ui.cats.querySelector(`[data-tab="${next.dataset.tab}"]`)?.focus();
  }

  function symButton(value, name) {
    return el('button', {
      class: [...value].length > 7 ? 'sym text long' : [...value].length > 2 ? 'sym text' : 'sym',
      type: 'button',
      text: value,
      title: name ? `${value}  ${name}` : value,
      tabIndex: -1,
      'aria-label': name || value,
      'data-value': value,
      'data-name': name || '',
    });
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
    if (state.query.trim()) return search(state.query, SETS).map((r) => [r.symbol, r.name]);
    if (state.tab === 'recent') return state.recent.map((s) => [s, nameOf(s, SETS)]);
    if (state.tab === 'custom') return state.custom.map((s) => [s, nameOf(s, SETS)]);
    const set = SETS.find((s) => s.id === state.tab) || SETS[0];
    return set ? set.items.map((it) => [it[0], it[1]]) : [];
  }

  function render() {
    renderCats();
    const items = currentItems();
    const frag = document.createDocumentFragment();
    if (items.length === 0) {
      if (state.query.trim()) {
        frag.append(emptyNote(`Nothing called "${state.query.trim()}". Try one word, like "arrow" or "acute".`));
      } else if (state.tab === 'recent') {
        frag.append(emptyNote('Nothing here yet. Symbols you use will show up here.'));
      } else if (state.tab === 'custom') {
        frag.append(emptyNote('Add your own symbols or bits of text in Settings.', true));
      }
    }
    for (const [value, name] of items) frag.append(symButton(value, name));
    ui.grid.replaceChildren(frag);
    const first = ui.grid.querySelector('.sym');
    if (first) first.tabIndex = 0;
    describe(null);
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
      // Nearest key in the next/previous row.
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

  // ---------------------------------------------------------------------------
  // The footer line

  let noteUntil = 0;

  function idleText() {
    if (state.shortcut && !state.shortcutUsed) return `Tip: ${state.shortcut} opens this from anywhere`;
    return 'Pick a symbol to type it';
  }

  function describe(btn) {
    if (!ui || Date.now() < noteUntil) return;
    if (!btn) {
      const first = state.query.trim() ? ui.grid.querySelector('.sym') : null;
      if (first) {
        // While searching: say what Enter will type.
        ui.foot.replaceChildren(
          document.createTextNode('Enter types '),
          el('b', { text: first.dataset.value }),
          document.createTextNode(first.dataset.name || ''),
        );
      } else {
        ui.foot.replaceChildren(document.createTextNode(idleText()));
      }
      return;
    }
    const value = btn.dataset.value;
    const shown = [...value].length > 12 ? '' : value;
    const parts = [];
    if (shown) parts.push(el('b', { text: shown }));
    parts.push(document.createTextNode(btn.dataset.name || (shown ? '' : 'Your text')));
    ui.foot.replaceChildren(...parts);
  }

  function note(text) {
    ui.foot.replaceChildren(document.createTextNode(text));
    noteUntil = Date.now() + 2500;
    clearTimeout(note.timer);
    note.timer = setTimeout(() => {
      noteUntil = 0;
      describe(null);
    }, 4000);
  }

  async function choose(value, btn) {
    if (!value) return;
    const result = await typeOrCopy(value, tracker);
    if (!ui) return;
    const shown = [...value].length > 12 ? 'it' : value;
    if (result === 'inserted') {
      count('insert');
    } else if (result === 'copied') {
      note(`Copied ${shown}. Paste it with ${pasteKey}.`);
      count('copy');
    } else {
      note(`Couldn't type or copy ${shown} here.`);
    }
    if (btn && result !== 'failed') {
      btn.classList.add('typed');
      setTimeout(() => btn.classList.remove('typed'), 450);
    }
    if (result !== 'failed') addRecent(value);
  }

  function addRecent(value) {
    // Stored oldest first, like earlier versions; shown newest first.
    get('sync', 'recently_used').then((data) => {
      const list = Array.isArray(data.recently_used) ? data.recently_used : [];
      const next = list.filter((v) => v !== value);
      next.push(value);
      while (next.length > RECENT_MAX) next.shift();
      set('sync', { recently_used: next });
    });
  }

  // ---------------------------------------------------------------------------
  // Open, close, minimise

  function setMinimized(on) {
    state.minimized = on;
    ui.panel.hidden = on;
    ui.mini.hidden = !on;
    placeHost();
    if (on) ui.mini.focus({ preventScroll: true });
  }

  function onStorage(changes, area) {
    if (!ui) return;
    if (area === 'sync' && changes.mode) {
      state.mode = normalizeMode(changes.mode.newValue);
      applyTheme();
    }
    if (area === 'sync' && (changes.recently_used || changes.cust_btns)) {
      if (changes.recently_used) state.recent = recentList(changes.recently_used.newValue);
      if (changes.cust_btns) state.custom = customList(changes.cust_btns.newValue);
      // Only redraw when it's on screen, and don't reshuffle Recent under the
      // pointer while it's being clicked.
      const shown = !state.query && (state.tab === 'recent' || state.tab === 'custom');
      if (shown && !(state.tab === 'recent' && ui.wrap.matches(':hover'))) render();
    }
  }

  function normalizeMode(mode) {
    return mode === 'light' || mode === 'dark' ? mode : 'system';
  }

  function recentList(raw) {
    return (Array.isArray(raw) ? raw : []).filter((v) => typeof v === 'string' && v).reverse();
  }

  function customList(raw) {
    return (Array.isArray(raw) ? raw : []).filter((v) => typeof v === 'string' && v.trim());
  }

  function validPos(raw) {
    return raw && Number.isFinite(raw.right) && Number.isFinite(raw.bottom)
      ? { right: raw.right, bottom: raw.bottom }
      : null;
  }

  async function open(opts = {}) {
    if (opts.via === 'shortcut' && !state.shortcutUsed) {
      state.shortcutUsed = true;
      set('local', { [SHORTCUT_USED_KEY]: true });
    }
    if (host) {
      setMinimized(false);
      if (opts.focusSearch) ui.searchBox.focus({ preventScroll: true });
      return;
    }
    const [data, local] = await Promise.all([
      get('sync', ['mode', 'recently_used', 'cust_btns', 'last_category']),
      get('local', [POS_KEY, SHORTCUT_USED_KEY]),
    ]);
    if (host) return; // opened twice at once
    state.mode = normalizeMode(data.mode);
    state.recent = recentList(data.recently_used);
    state.custom = customList(data.cust_btns);
    state.shortcut = typeof opts.shortcut === 'string' ? opts.shortcut : '';
    state.shortcutUsed = state.shortcutUsed || local[SHORTCUT_USED_KEY] === true;
    state.pos = validPos(local[POS_KEY]);
    state.query = '';
    state.searched = false;
    state.minimized = false;
    const known = tabList().some((t) => t.id === data.last_category);
    state.tab = known ? data.last_category : state.recent.length ? 'recent' : SETS[0]?.id;
    build();
    applyTheme();
    render();
    placeHost();
    showSelectedCat();
    describe(null);
    if (alive()) api.storage.onChanged.addListener(onStorage);
    if (opts.focusSearch) ui.searchBox.focus({ preventScroll: true });
    // The welcome page's practice panel isn't a real use.
    if (opts.via !== 'welcome') {
      count(opts.via === 'shortcut' ? 'shortcut_open' : 'open');
      showRateAsk();
    }
  }

  async function showRateAsk() {
    if (!alive()) return;
    const panel = ui;
    try {
      const due = await api.runtime.sendMessage({ type: 'symbar:rate-check' });
      if (due === true && ui === panel) panel.ask.hidden = false;
    } catch {
      // background not reachable; ask another time
    }
  }

  /** Close; with `refocus`, put the caret back in the box the user was typing in. */
  function close(refocus) {
    if (!host) return;
    const t = tracker;
    clearTimeout(note.timer);
    noteUntil = 0;
    host.remove();
    try {
      api.storage.onChanged.removeListener(onStorage);
    } catch {
      // ignore
    }
    darkQuery?.removeEventListener?.('change', applyTheme);
    window.removeEventListener('resize', placeHost);
    if (refocus) t?.restore();
    t?.stop();
    host = null;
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
