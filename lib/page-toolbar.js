// Symbar's own pages (welcome, Settings) can't be scripted by the background,
// so they load the toolbar scripts themselves and open it when the icon or
// shortcut is used on their tab (background.js asks with 'symbar:toggle').

const api = () => globalThis.browser ?? globalThis.chrome;

export function wirePageToolbar() {
  let myTabId = null;
  const ready = api()
    .tabs.getCurrent()
    .then((tab) => {
      myTabId = tab?.id ?? null;
    })
    .catch(() => undefined);

  api().runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== api().runtime.id || message?.type !== 'symbar:toggle') return false;
    // Another Symbar page in another tab: stay quiet so that tab can answer.
    if (myTabId !== null && message.tabId !== myTabId) return false;
    ready.then(() => {
      if (message.tabId !== myTabId || !globalThis.SymbarToolbar) {
        sendResponse(false);
        return;
      }
      globalThis.SymbarToolbar.toggle({
        via: message.via === 'shortcut' ? 'shortcut' : 'icon',
        focusSearch: message.focusSearch === true,
        shortcut: typeof message.shortcut === 'string' ? message.shortcut : '',
      });
      sendResponse(true);
    });
    return true;
  });
}

/** The keyboard shortcut as the browser has it, or '' if none is set. */
export async function currentShortcut() {
  try {
    const all = await api().commands.getAll();
    return all.find((c) => c.name === 'toggle-toolbar')?.shortcut || '';
  } catch {
    return '';
  }
}

/** Open the browser's shortcut settings, where the Symbar shortcut can be changed. */
export async function openShortcutSettings() {
  const a = api();
  if (typeof a.commands?.openShortcutSettings === 'function') {
    await a.commands.openShortcutSettings();
    return true;
  }
  if (typeof a.runtime.getBrowserInfo === 'function') return false;
  const edge = /\bEdg\//.test(navigator.userAgent);
  await a.tabs.create({ url: edge ? 'edge://extensions/shortcuts' : 'chrome://extensions/shortcuts' });
  return true;
}
