// Symbar background (service worker in Chrome/Edge, event page in Firefox).
//
// Clicking the toolbar icon or pressing the shortcut grants activeTab for that
// tab, and only then is the toolbar injected (content/*.js). No access to any
// site otherwise. Everything here is event-driven: nothing assumes the worker
// stays alive between events.
import { DEFAULTS, missingDefaults, settingsSnapshot } from './lib/settings.js';
import { USAGE_KEY, USAGE_KINDS, isoDay, recordUse, usageSnapshot } from './lib/usage.js';
import { hasAllSitesAccess, syncQuickPopup } from './lib/quick-popup.js';
import { BUG_FORM_PATH, answerRateAsk, rateAskDue } from './lib/rate-ask.js';
import {
  TELEMETRY_ALARM,
  TELEMETRY_DISCLOSED_KEY,
  TELEMETRY_KEY,
  handleTelemetryInstalled,
  maybeSendDailyPing,
  updateUninstallUrl,
} from './lib/telemetry.js';

const api = globalThis.browser ?? globalThis.chrome;

const TOGGLE_COMMAND = 'toggle-toolbar';
const TOOLBAR_FILES = [
  'content/symbols.js',
  'content/search.js',
  'content/insert.js',
  'content/toolbar-style.js',
  'content/toolbar.js',
];

// ---------------------------------------------------------------------------
// Opening the toolbar

async function shortcutText() {
  try {
    const all = await api.commands.getAll();
    return all.find((c) => c.name === TOGGLE_COMMAND)?.shortcut || '';
  } catch {
    return '';
  }
}

async function toggleToolbar(tab, via) {
  if (!tab || typeof tab.id !== 'number') return;
  const opts = { via, focusSearch: via === 'shortcut', shortcut: await shortcutText() };
  const target = { tabId: tab.id };
  try {
    const [probe] = await api.scripting.executeScript({
      target,
      func: () => typeof globalThis.SymbarToolbar === 'object',
    });
    if (!probe?.result) await api.scripting.executeScript({ target, files: TOOLBAR_FILES });
    await api.scripting.executeScript({
      target,
      func: (o) => globalThis.SymbarToolbar.toggle(o),
      args: [opts],
    });
    return;
  } catch {
    // Not a page extensions may touch (browser pages, the web store, PDFs),
    // or it's one of Symbar's own pages.
  }
  // Symbar's own pages (welcome, Settings) carry the toolbar themselves.
  try {
    const handled = await api.runtime.sendMessage({ type: 'symbar:toggle', tabId: tab.id, ...opts });
    if (handled === true) return;
  } catch {
    // no Symbar page open in that tab
  }
  // Explain instead of doing nothing (the "it's broken" moment), and offer a
  // place to try it.
  await api.tabs
    .create({ url: api.runtime.getURL('welcome/welcome.html#cant-run'), index: tab.index + 1 })
    .catch(() => undefined);
}

api.action.onClicked.addListener((tab) => {
  toggleToolbar(tab, 'icon');
});

api.commands.onCommand.addListener((command, tab) => {
  if (command !== TOGGLE_COMMAND) return;
  if (tab) {
    toggleToolbar(tab, 'shortcut');
    return;
  }
  api.tabs
    .query({ active: true, currentWindow: true })
    .then(([active]) => toggleToolbar(active, 'shortcut'))
    .catch(() => undefined);
});

// ---------------------------------------------------------------------------
// Messages from the toolbar and Symbar's pages

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only our own content scripts and pages can reach this listener (no
  // externally_connectable), but check anyway and accept known shapes only.
  if (sender.id !== api.runtime.id || !message || typeof message !== 'object') return false;
  if (message.type === 'symbar:count' && USAGE_KINDS.includes(message.what)) {
    recordUse(api.storage.local, message.what).catch(() => undefined);
  } else if (message.type === 'symbar:open-settings') {
    api.runtime.openOptionsPage().catch?.(() => undefined);
  } else if (message.type === 'symbar:rate-check') {
    rateAskDue(api.storage.local).then(
      (due) => sendResponse(due),
      () => sendResponse(false),
    );
    return true;
  } else if (message.type === 'symbar:rate') {
    answerRateAsk(api.storage.local, message.answer)
      .then((url) => {
        if (!url) return undefined;
        const tab = { url: url === BUG_FORM_PATH ? api.runtime.getURL(url) : url };
        if (typeof sender.tab?.index === 'number') tab.index = sender.tab.index + 1;
        return api.tabs.create(tab);
      })
      .catch(() => undefined);
  }
  return false;
});

// ---------------------------------------------------------------------------
// Install, update, settings

api.runtime.onInstalled.addListener((details) => {
  (async () => {
    const stored = await api.storage.sync.get(Object.keys(DEFAULTS)).catch(() => ({}));
    const missing = missingDefaults(stored);
    if (Object.keys(missing).length) await api.storage.sync.set(missing).catch(() => undefined);
    if (details.reason === 'install') {
      await api.tabs.create({ url: api.runtime.getURL('welcome/welcome.html') }).catch(() => undefined);
    }
    await handleTelemetryInstalled(details.reason, details.previousVersion).catch(() => undefined);
    await syncQuickPopup().catch(() => undefined);
    await updateUninstallUrl();
  })();
});

api.runtime.onStartup.addListener(() => {
  syncQuickPopup().catch(() => undefined);
});

api.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.popup_enabled) syncQuickPopup().catch(() => undefined);
  if (area === 'local' && (changes[TELEMETRY_KEY] || changes[TELEMETRY_DISCLOSED_KEY])) {
    updateUninstallUrl();
  }
  // The usage stats switch was just shown: send the held install event (and
  // the first daily ping) now if it is on, instead of at the next alarm.
  if (area === 'local' && changes[TELEMETRY_DISCLOSED_KEY]) sendDailyPing();
});

// Site access for the quick popup, or Firefox's data collection choice,
// changed in the browser's own settings.
api.permissions.onAdded?.addListener(() => {
  syncQuickPopup().catch(() => undefined);
  updateUninstallUrl();
});
api.permissions.onRemoved?.addListener(() => {
  syncQuickPopup().catch(() => undefined);
  updateUninstallUrl();
});

// ---------------------------------------------------------------------------
// Anonymous usage stats (lib/telemetry.js)

api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === TELEMETRY_ALARM) sendDailyPing();
});

async function ensureTelemetryAlarm() {
  try {
    if (!(await api.alarms.get(TELEMETRY_ALARM))) {
      await api.alarms.create(TELEMETRY_ALARM, { delayInMinutes: 1, periodInMinutes: 60 });
    }
  } catch {
    // retried on the next worker start
  }
}

async function dailyPingStats() {
  const [sync, local, popupAccess, shortcut] = await Promise.all([
    api.storage.sync.get(null).catch(() => ({})),
    api.storage.local.get(USAGE_KEY).catch(() => ({})),
    hasAllSitesAccess(),
    shortcutText(),
  ]);
  return {
    ...settingsSnapshot(sync),
    ...usageSnapshot(local[USAGE_KEY]),
    popup_access: popupAccess,
    shortcut_set: shortcut !== '',
  };
}

function sendDailyPing() {
  maybeSendDailyPing(isoDay(Date.now()), dailyPingStats).catch(() => undefined);
}

ensureTelemetryAlarm();
updateUninstallUrl();
