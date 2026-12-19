/**
 * The quick popup (recent or custom symbols next to the text box you click
 * into) has to run on every page, so it is opt-in: turning it on in Settings
 * asks the browser for access to all sites, and only then is its content
 * script registered. Turning it off (or taking the access away in the
 * browser) unregisters it. The toolbar itself never needs this access; it
 * runs through activeTab when you click the icon or press the shortcut.
 */
const api = () => globalThis.browser ?? globalThis.chrome;

export const POPUP_SCRIPT_ID = 'symbar-quick-popup';
export const ALL_SITES = { origins: ['<all_urls>'] };
// Small on purpose: this runs on every page once turned on.
export const POPUP_FILES = [
  'content/report-errors.js',
  'content/insert.js',
  'content/toolbar-style.js',
  'content/popup.js',
];

export async function hasAllSitesAccess() {
  try {
    return await api().permissions.contains(ALL_SITES);
  } catch {
    return false;
  }
}

/** Register or unregister the popup's content script to match the setting and the access. */
export async function syncQuickPopup() {
  const { popup_enabled: enabled } = await api().storage.sync.get('popup_enabled');
  const want = enabled === true && (await hasAllSitesAccess());
  let registered = [];
  try {
    registered = await api().scripting.getRegisteredContentScripts({ ids: [POPUP_SCRIPT_ID] });
  } catch {
    registered = [];
  }
  if (want && registered.length === 0) {
    await api().scripting.registerContentScripts([
      {
        id: POPUP_SCRIPT_ID,
        matches: ['<all_urls>'],
        js: POPUP_FILES,
        runAt: 'document_idle',
      },
    ]);
  } else if (!want && registered.length > 0) {
    await api().scripting.unregisterContentScripts({ ids: [POPUP_SCRIPT_ID] });
  }
  return want;
}
