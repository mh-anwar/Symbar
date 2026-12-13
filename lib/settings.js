/**
 * Settings kept in storage.sync. The key names are the ones Symbar has used
 * since 2.0, so nothing needs migrating; 2.1 only adds `last_category`.
 *
 * - mode: 'dark' | 'light'
 * - toolbar_height: 10..60, the most the symbol area may take, in % of the window
 * - recently_used: string[], oldest first, at most 20
 * - cust_btns: string[], your own symbols or snippets
 * - popup_enabled / popup_source ('recent' | 'custom') / popup_count: quick popup
 * - toolbar_state: a close counter old versions kept; no longer written
 * - last_category: the set the toolbar showed last
 */
export const DEFAULTS = {
  toolbar_height: 25,
  recently_used: [],
  mode: 'dark',
  cust_btns: [],
  popup_enabled: false,
  popup_source: 'recent',
  popup_count: 10,
};

/**
 * The defaults that are missing from what's stored. Only these get written on
 * install, so a reinstall with browser sync on keeps your custom symbols and
 * recent list from your other devices (2.0 overwrote them).
 */
export function missingDefaults(stored) {
  const out = {};
  for (const [key, value] of Object.entries(DEFAULTS)) {
    if (stored?.[key] === undefined) out[key] = value;
  }
  return out;
}

const length = (list) => (Array.isArray(list) ? list.length : 0);

/**
 * What the usage stats may say about settings: switches and counts only,
 * never which symbols or what custom text.
 */
export function settingsSnapshot(s) {
  const height = Number(s?.toolbar_height);
  return {
    theme: s?.mode === 'light' ? 'light' : 'dark',
    toolbar_height: Number.isFinite(height) ? height : DEFAULTS.toolbar_height,
    custom_count: length(s?.cust_btns),
    recent_count: length(s?.recently_used),
    popup_enabled: s?.popup_enabled === true,
    popup_source: s?.popup_source === 'custom' ? 'custom' : 'recent',
  };
}
