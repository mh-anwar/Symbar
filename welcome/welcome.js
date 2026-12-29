// Welcome page: a practice box with the real toolbar, and the shortcut.
import { currentShortcut, wirePageToolbar } from '../lib/page-toolbar.js';
import { installErrorCapture, trackPageOpened } from '../lib/telemetry.js';

installErrorCapture('welcome');

const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);

// Opened because the icon was clicked somewhere Symbar can't run.
const cantRun = location.hash === '#cant-run';
if (cantRun) {
  $('cant_run').hidden = false;
  $('title').textContent = 'Symbar';
}
trackPageOpened('welcome', cantRun ? 'cant_run' : undefined);

// 'system' (the default) is left to prefers-color-scheme in page.css.
api.storage.sync.get('mode').then((data) => {
  document.body.classList.toggle('dark', data.mode === 'dark');
  document.body.classList.toggle('light', data.mode === 'light');
});

wirePageToolbar();

currentShortcut().then((key) => {
  $('shortcut').textContent = key;
  $('key_hint').hidden = !key;
  $('set_key').hidden = !!key;
  $('search_symbols').addEventListener('click', () => {
    // Restore the insertion target even if the practice panel was closed.
    $('try_box').focus();
    globalThis.SymbarToolbar.open({ shortcut: key, via: 'welcome', focusSearch: true });
  });
  // The practice toolbar, open from the start (not counted as a real use).
  globalThis.SymbarToolbar?.open({ shortcut: key, via: 'welcome' });
});

$('try_box').focus();
