// Welcome page: a practice box with the real toolbar, the shortcut, and the
// usage stats switch (shown here so nothing is sent before you've seen it).
import { wireUsageStatsSwitch } from '../lib/usage-stats-switch.js';
import { currentShortcut, wirePageToolbar } from '../lib/page-toolbar.js';

const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);

// Opened because the icon was clicked somewhere Symbar can't run.
if (location.hash === '#cant-run') {
  $('cant_run').hidden = false;
  $('title').textContent = 'Symbar';
}

// 'system' (the default) is left to prefers-color-scheme in page.css.
api.storage.sync.get('mode').then((data) => {
  document.body.classList.toggle('dark', data.mode === 'dark');
  document.body.classList.toggle('light', data.mode === 'light');
});

wireUsageStatsSwitch($('usage_switch'));
wirePageToolbar();

currentShortcut().then((key) => {
  $('shortcut').textContent = key || 'a shortcut you set in Settings';
  // The practice toolbar, open from the start (not counted as a real use).
  globalThis.SymbarToolbar?.open({ shortcut: key, via: 'welcome' });
});

$('try_box').focus();
