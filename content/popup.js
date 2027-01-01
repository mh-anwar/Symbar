// The quick popup: when you click into a text box, a small row of your recent
// (or custom) symbols shows up above it; clicking one types it there. Opt-in
// (Settings), because it has to run on every page: it is registered by
// lib/quick-popup.js only after the browser granted access to all sites.
//
// Light on purpose: one focusin listener; storage is read only when a text
// box gets focus. Never reads what's in the box.
(() => {
  if (globalThis.SymbarPopup) return;
  globalThis.SymbarPopup = true;

  const api = globalThis.browser ?? globalThis.chrome;
  const { isEditable, insertText } = globalThis.SymbarInsert;

  let host = null;
  let row = null;
  let wrap = null;
  let field = null;
  let showTimer = null;
  let hideTimer = null;
  let requestId = 0;

  function alive() {
    try {
      return !!api?.runtime?.id;
    } catch {
      return false;
    }
  }

  function ensureHost() {
    if (host) return;
    host = document.createElement('symbar-popup');
    for (const [prop, value] of [
      ['all', 'initial'],
      ['position', 'fixed'],
      ['z-index', '2147483647'],
      ['display', 'none'],
    ]) {
      host.style.setProperty(prop, value, 'important');
    }
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = globalThis.SymbarStyle || '';
    wrap = document.createElement('div');
    wrap.className = 'wrap';
    row = document.createElement('div');
    row.className = 'pop';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Symbar quick symbols');
    wrap.append(row);
    root.append(style, wrap);
    // Keep focus and the caret in the text box.
    row.addEventListener('mousedown', (e) => e.preventDefault());
    row.addEventListener('click', (e) => {
      const btn = e.target.closest('.sym');
      if (!btn || !field) return;
      if (insertText(field, btn.dataset.value)) {
        try {
          api.runtime.sendMessage({ type: 'symbar:count', what: 'popup_insert' }).catch?.(() => undefined);
        } catch {
          // ignore
        }
        addRecent(btn.dataset.value);
      }
    });
    document.documentElement.append(host);
  }

  function addRecent(value) {
    if (!alive()) return;
    api.storage.sync
      .get('recently_used')
      .then((data) => {
        const list = Array.isArray(data.recently_used) ? data.recently_used : [];
        const next = list.filter((v) => v !== value);
        next.push(value);
        while (next.length > 20) next.shift();
        return api.storage.sync.set({ recently_used: next });
      })
      .catch(() => undefined);
  }

  function hide() {
    clearTimeout(showTimer);
    requestId++;
    field = null;
    if (host) host.style.setProperty('display', 'none', 'important');
  }

  async function show(target) {
    if (!alive()) return;
    const id = requestId;
    let data;
    try {
      data = await api.storage.sync.get([
        'popup_enabled',
        'popup_source',
        'popup_count',
        'recently_used',
        'cust_btns',
        'mode',
      ]);
    } catch {
      return;
    }
    // Escape, scrolling or another focus change can cancel a read already in flight.
    if (id !== requestId || data.popup_enabled !== true || document.activeElement !== target) return;
    const count = Math.min(20, Math.max(3, Number(data.popup_count) || 10));
    const list =
      data.popup_source === 'custom'
        ? (Array.isArray(data.cust_btns) ? data.cust_btns : []).slice(0, count)
        : (Array.isArray(data.recently_used) ? data.recently_used : []).slice(-count).reverse();
    const items = list.filter((v) => typeof v === 'string' && v);
    if (items.length === 0) return;

    ensureHost();
    const dark = data.mode === 'dark' || (data.mode !== 'light' && !!globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches);
    wrap.classList.toggle('dark', dark);
    row.replaceChildren(
      ...items.map((value) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = value.length > 2 ? 'sym text' : 'sym';
        btn.tabIndex = -1;
        btn.textContent = value;
        btn.dataset.value = value;
        return btn;
      }),
    );
    field = target;
    host.style.setProperty('display', 'block', 'important');
    const rect = target.getBoundingClientRect();
    const height = host.getBoundingClientRect().height || 40;
    const width = host.getBoundingClientRect().width || 200;
    // Beside the box if there's room (so it doesn't cover the field above),
    // otherwise above it, otherwise below.
    let top;
    let left;
    if (rect.right + 8 + width < window.innerWidth - 8) {
      left = rect.right + 8;
      top = Math.max(4, rect.top + rect.height / 2 - height / 2);
    } else {
      top = rect.top - height - 6;
      if (top < 4) top = rect.bottom + 6;
      left = Math.max(4, Math.min(rect.left, window.innerWidth - width - 8));
    }
    host.style.setProperty('top', `${Math.round(top)}px`, 'important');
    host.style.setProperty('left', `${Math.round(left)}px`, 'important');
  }

  document.addEventListener(
    'focusin',
    (e) => {
      const target = e.composedPath ? e.composedPath()[0] : e.target;
      if (target === host) return;
      clearTimeout(hideTimer);
      hide();
      // Not into password boxes: nobody needs a symbol strip over a login form.
      if (!isEditable(target) || target.type === 'password') return;
      showTimer = setTimeout(() => show(target), 250);
    },
    true,
  );

  document.addEventListener(
    'focusout',
    () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      hideTimer = setTimeout(hide, 150);
    },
    true,
  );

  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') hide();
    },
    true,
  );
  window.addEventListener('scroll', hide, { capture: true, passive: true });
  window.addEventListener('resize', hide, { passive: true });
})();
