// Settings page. Same storage.sync keys as always (lib/settings.js); changes
// save as you make them.
import { DEFAULTS } from '../lib/settings.js';
import { ALL_SITES, hasAllSitesAccess } from '../lib/quick-popup.js';
import { wireUsageStatsSwitch } from '../lib/usage-stats-switch.js';
import { mountBugReportForm } from '../lib/bug-report-form.js';
import { REVIEW_URL, otherExtensions } from '../lib/rate-ask.js';
import { installErrorCapture, isFirefox, reportError, trackFeature, trackPageOpened } from '../lib/telemetry.js';
import { currentShortcut, openShortcutSettings, wirePageToolbar } from '../lib/page-toolbar.js';

installErrorCapture('settings');

const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);
const SETS = globalThis.SymbarSymbols || [];
const CUSTOM_MAX = 60;

let custom = [];

// ---------------------------------------------------------------------------
// Tabs (#settings, #help, #questions, #bug)

const TABS = ['settings', 'help', 'questions', 'bug'];
let bugForm = null;
let shownTab = null;

function showTab(name) {
  if (!TABS.includes(name)) name = 'settings';
  if (name !== shownTab) trackPageOpened('settings', name);
  shownTab = name;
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

/** 'system' leaves it to prefers-color-scheme (page.css). */
function applyTheme(mode) {
  document.body.classList.toggle('dark', mode === 'dark');
  document.body.classList.toggle('light', mode === 'light');
}

const normalizeMode = (m) => (m === 'light' || m === 'dark' ? m : 'system');

$('mode').addEventListener('change', () => {
  api.storage.sync.set({ mode: $('mode').value });
  applyTheme($('mode').value);
  trackFeature('theme_changed', { option: $('mode').value, source: 'options' });
});

async function showShortcut() {
  const key = await currentShortcut();
  trackFeature('shortcut_status', { value_bool: key !== '', source: 'options' });
  $('shortcut').textContent = key || 'Not set';
  for (const el of document.querySelectorAll('.shortcut-text')) el.textContent = key || 'your shortcut';
}

$('change_shortcut').addEventListener('click', async () => {
  const opened = await openShortcutSettings().catch(() => false);
  $('shortcut_note').hidden = opened;
  trackFeature('shortcut_change_clicked', { value_bool: opened });
});

function showRecentCount(list) {
  const n = Array.isArray(list) ? list.length : 0;
  $('recent_count').textContent = n === 0 ? 'Empty right now.' : n === 1 ? '1 symbol saved.' : `${n} symbols saved.`;
  $('clear_recent').disabled = n === 0;
}

$('clear_recent').addEventListener('click', () => {
  api.storage.sync.set({ recently_used: [] });
  trackFeature('recent_cleared');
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
        trackFeature('custom_symbol_removed');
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

/** `how`: 'typed' (the box) or 'finder' (picked from the search). */
function addCustom(value, how) {
  const v = String(value).trim();
  if (!v || custom.includes(v) || custom.length >= CUSTOM_MAX) return false;
  custom.push(v);
  saveCustom();
  trackFeature('custom_symbol_added', { option: how });
  return true;
}

$('add_custom').addEventListener('submit', (e) => {
  e.preventDefault();
  if (addCustom($('custom_input').value, 'typed')) $('custom_input').value = '';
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
      b.addEventListener('click', () => addCustom(r.symbol, 'finder'));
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
        if (granted) trackFeature('setting_changed', { setting: 'popup_enabled', value_bool: true });
        else trackFeature('popup_access_denied');
      })
      .catch((error) => {
        // Saying no resolves false; this is the request itself failing.
        box.checked = false;
        reportError(error, 'settings');
      });
  } else {
    api.storage.sync.set({ popup_enabled: false });
    trackFeature('setting_changed', { setting: 'popup_enabled', value_bool: false });
    // Give the access back too; nothing else needs it.
    api.permissions.remove(ALL_SITES).catch(() => undefined);
  }
});

$('popup_source').addEventListener('change', () => {
  api.storage.sync.set({ popup_source: $('popup_source').value });
  trackFeature('setting_changed', { setting: 'popup_source', option: $('popup_source').value });
});

$('popup_count').addEventListener('input', () => {
  const value = Number($('popup_count').value);
  $('popup_count_value').textContent = String(value);
  api.storage.sync.set({ popup_count: value });
});
// Once the slider is let go, not on every step.
$('popup_count').addEventListener('change', () => {
  trackFeature('setting_changed', { setting: 'popup_count', value_num: Number($('popup_count').value) });
});

// ---------------------------------------------------------------------------
// Rate Symbar (no Firefox listing yet) and the other extensions

/** Usage stats names for the other extensions' links. */
const EXTENSION_OPTIONS = { StayFocused: 'stayfocused', InstaBlocker: 'instablocker', 'Custom New Tab': 'custom_new_tab' };

function showStoreLinks() {
  const firefox = isFirefox();
  $('rate_link').href = REVIEW_URL;
  $('rate_link').addEventListener('click', () => trackFeature('rate_link_clicked'));
  $('rate_line').hidden = firefox;
  const parts = ['Also by me: '];
  otherExtensions(firefox).forEach((ext, i) => {
    if (i) parts.push(' · ');
    const a = document.createElement('a');
    a.href = ext.href;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = ext.name;
    a.addEventListener('click', () => trackFeature('other_extension_clicked', { option: EXTENSION_OPTIONS[ext.name] }));
    parts.push(a, ` (${ext.about})`);
  });
  $('also_by').replaceChildren(...parts);
}

// ---------------------------------------------------------------------------
// Load

async function load() {
  const data = { ...DEFAULTS, ...(await api.storage.sync.get(null)) };
  const mode = normalizeMode(data.mode);
  $('mode').value = mode;
  applyTheme(mode);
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
    $('mode').value = normalizeMode(changes.mode.newValue);
    applyTheme($('mode').value);
  }
});

$('version').textContent = `v${api.runtime.getManifest().version}`;
$('shortcut_note').hidden = true;
showTab(location.hash.slice(1));
showStoreLinks();
load();
showShortcut();
wireUsageStatsSwitch($('usage_switch'));
wirePageToolbar();
