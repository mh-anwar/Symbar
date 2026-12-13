// Settings page. Same storage.sync keys as always (lib/settings.js); changes
// save as you make them.
import { DEFAULTS } from '../lib/settings.js';
import { ALL_SITES, hasAllSitesAccess } from '../lib/quick-popup.js';
import { wireUsageStatsSwitch } from '../lib/usage-stats-switch.js';
import { mountBugReportForm } from '../lib/bug-report-form.js';
import { currentShortcut, openShortcutSettings, wirePageToolbar } from '../lib/page-toolbar.js';

const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);
const SETS = globalThis.SymbarSymbols || [];
const CUSTOM_MAX = 60;

let custom = [];

// ---------------------------------------------------------------------------
// Tabs (#settings, #help, #questions, #bug)

const TABS = ['settings', 'help', 'questions', 'bug'];
let bugForm = null;

function showTab(name) {
  if (!TABS.includes(name)) name = 'settings';
  for (const t of TABS) $(t).hidden = t !== name;
  for (const a of document.querySelectorAll('.site nav a')) {
    if (a.dataset.tab === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (name === 'bug') {
    bugForm ??= mountBugReportForm($('bug_form'), 'options');
  }
}

document.addEventListener('click', (e) => {
  const link = e.target.closest('a[data-tab]');
  if (!link) return;
  e.preventDefault();
  history.replaceState(null, '', `#${link.dataset.tab}`);
  showTab(link.dataset.tab);
  if (link.dataset.tab === 'bug') bugForm?.focus();
});
window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));

// ---------------------------------------------------------------------------
// Toolbar

function applyTheme(mode) {
  document.body.classList.toggle('dark', mode === 'dark');
}

$('mode').addEventListener('change', () => {
  api.storage.sync.set({ mode: $('mode').value });
  applyTheme($('mode').value);
});

$('toolbar_height').addEventListener('input', () => {
  const value = Number($('toolbar_height').value);
  $('toolbar_height_value').textContent = `${value}%`;
  api.storage.sync.set({ toolbar_height: value });
});

async function showShortcut() {
  const key = await currentShortcut();
  $('shortcut').textContent = key || 'Not set';
  for (const el of document.querySelectorAll('.shortcut-text')) el.textContent = key || 'your shortcut';
}

$('change_shortcut').addEventListener('click', async () => {
  const opened = await openShortcutSettings().catch(() => false);
  $('shortcut_note').hidden = opened;
});

function showRecentCount(list) {
  const n = Array.isArray(list) ? list.length : 0;
  $('recent_count').textContent = n === 1 ? '1 symbol' : `${n} symbols`;
  $('clear_recent').disabled = n === 0;
}

$('clear_recent').addEventListener('click', () => {
  api.storage.sync.set({ recently_used: [] });
});

// ---------------------------------------------------------------------------
// Your own symbols (cust_btns)

function renderCustom() {
  const list = $('custom_list');
  if (custom.length === 0) {
    const li = document.createElement('li');
    li.className = 'none';
    li.textContent = 'None yet.';
    list.replaceChildren(li);
    return;
  }
  list.replaceChildren(
    ...custom.map((value, i) => {
      const li = document.createElement('li');
      const val = document.createElement('span');
      val.className = 'val';
      val.textContent = value;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = 'Remove';
      remove.setAttribute('aria-label', `Remove ${value}`);
      remove.addEventListener('click', () => {
        custom.splice(i, 1);
        saveCustom();
      });
      li.append(val, remove);
      return li;
    }),
  );
}

function saveCustom() {
  renderCustom();
  api.storage.sync.set({ cust_btns: custom });
}

function addCustom(value) {
  const v = String(value).trim();
  if (!v || custom.includes(v) || custom.length >= CUSTOM_MAX) return false;
  custom.push(v);
  saveCustom();
  return true;
}

$('add_custom').addEventListener('submit', (e) => {
  e.preventDefault();
  if (addCustom($('custom_input').value)) $('custom_input').value = '';
  $('custom_input').focus();
});

$('finder').addEventListener('input', () => {
  const box = $('finder_results');
  const query = $('finder').value.trim();
  if (!query) {
    box.replaceChildren();
    return;
  }
  const results = globalThis.SymbarSearch.search(query, SETS, 60);
  if (results.length === 0) {
    const p = document.createElement('p');
    p.className = 'none';
    p.textContent = 'Nothing by that name.';
    box.replaceChildren(p);
    return;
  }
  box.replaceChildren(
    ...results.map((r) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = r.symbol;
      b.title = `${r.name} (${r.set}). Click to add.`;
      b.setAttribute('aria-label', `Add ${r.name}`);
      b.addEventListener('click', () => addCustom(r.symbol));
      return b;
    }),
  );
});

// ---------------------------------------------------------------------------
// Quick popup

async function showPopupState(enabled) {
  const access = await hasAllSitesAccess();
  $('popup_enabled').checked = enabled && access;
  const note = $('popup_access_note');
  note.hidden = !(enabled && !access);
  note.textContent = 'It was on, but the browser no longer lets Symbar run on all sites. Tick it again to allow that.';
}

$('popup_enabled').addEventListener('change', () => {
  const box = $('popup_enabled');
  if (box.checked) {
    // Straight from the click: the browser only shows its prompt then.
    api.permissions
      .request(ALL_SITES)
      .then((granted) => {
        box.checked = granted;
        api.storage.sync.set({ popup_enabled: granted });
        $('popup_access_note').hidden = true;
      })
      .catch(() => {
        box.checked = false;
      });
  } else {
    api.storage.sync.set({ popup_enabled: false });
    // Give the access back too; nothing else needs it.
    api.permissions.remove(ALL_SITES).catch(() => undefined);
  }
});

$('popup_source').addEventListener('change', () => {
  api.storage.sync.set({ popup_source: $('popup_source').value });
});

$('popup_count').addEventListener('input', () => {
  const value = Number($('popup_count').value);
  $('popup_count_value').textContent = String(value);
  api.storage.sync.set({ popup_count: value });
});

// ---------------------------------------------------------------------------
// Load

async function load() {
  const data = { ...DEFAULTS, ...(await api.storage.sync.get(null)) };
  const mode = data.mode === 'light' ? 'light' : 'dark';
  $('mode').value = mode;
  applyTheme(mode);
  const height = Number(data.toolbar_height) || DEFAULTS.toolbar_height;
  $('toolbar_height').value = height;
  $('toolbar_height_value').textContent = `${height}%`;
  showRecentCount(data.recently_used);
  custom = (Array.isArray(data.cust_btns) ? data.cust_btns : []).filter(
    (v) => typeof v === 'string' && v.trim(),
  );
  renderCustom();
  $('popup_source').value = data.popup_source === 'custom' ? 'custom' : 'recent';
  const count = Number(data.popup_count) || DEFAULTS.popup_count;
  $('popup_count').value = count;
  $('popup_count_value').textContent = String(count);
  await showPopupState(data.popup_enabled === true);
}

api.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  if (changes.recently_used) showRecentCount(changes.recently_used.newValue);
  if (changes.cust_btns) {
    custom = (Array.isArray(changes.cust_btns.newValue) ? changes.cust_btns.newValue : []).filter(
      (v) => typeof v === 'string' && v.trim(),
    );
    renderCustom();
  }
  if (changes.mode) {
    $('mode').value = changes.mode.newValue === 'light' ? 'light' : 'dark';
    applyTheme($('mode').value);
  }
});

$('version').textContent = `v${api.runtime.getManifest().version}`;
$('shortcut_note').hidden = true;
showTab(location.hash.slice(1));
load();
showShortcut();
wireUsageStatsSwitch($('usage_switch'));
wirePageToolbar();
