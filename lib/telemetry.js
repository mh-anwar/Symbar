/**
 * Anonymous usage stats: one ping a day with the version, browser, language,
 * a few settings (theme, quick popup on or off, how many custom symbols) and
 * usage counts (toolbar opens, symbols typed or copied), plus one event on
 * install and update. Never which symbols, what you type, or which page you
 * are on: every property name is on ALLOWED_PROPS below and anything else is
 * dropped. Sent to PostHog from the background only. Shared PostHog project
 * for all of the owner's extensions: every event carries `extension: 'symbar'`.
 * Same design as InstaBlocker's and StayFocused's lib/telemetry.ts.
 *
 * Consent:
 * - Firefox 140+: Firefox's own "technical and interaction data" choice
 *   (manifest data_collection_permissions, optional), shown in Firefox's
 *   install prompt and ticked by default there; changed in about:addons or
 *   with our switch (permissions.request).
 * - Chrome, Edge and Firefox before 140: our own switch, stored here. On by
 *   default, for new installs and for people updating from a version that
 *   sent nothing. A choice already stored is kept.
 *
 * Disclosure: nothing is sent until the user has been shown the choice: the
 * switch (welcome page or Settings) was on screen or changed, or Firefox's
 * install prompt showed it. Until then the install event is held
 * (installPending) and no daily ping goes out. Unpacked (development)
 * installs never send anything.
 */
import { POSTHOG_HOST, POSTHOG_KEY } from './telemetry-config.js';

const api = () => globalThis.browser ?? globalThis.chrome;

export const FIREFOX_DATA_PERMISSION = 'technicalAndInteraction';
/** storage.local: { id, enabled, lastPingDay?, lastAttemptMs?, installPending? } */
export const TELEMETRY_KEY = 'symbar_telemetry';
/** storage.local: true once the user has been shown the usage stats switch. */
export const TELEMETRY_DISCLOSED_KEY = 'symbar_telemetry_disclosed';
/** Background alarm that sends the daily ping when it is due. */
export const TELEMETRY_ALARM = 'symbar-telemetry';
const EXTENSION = 'symbar';
/** Wait this long after a failed send before trying again. */
const RETRY_MS = 60 * 60 * 1000;

function newId() {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function normalizeTelemetryState(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  return {
    id: raw.id,
    enabled: raw.enabled === true,
    lastPingDay: typeof raw.lastPingDay === 'string' ? raw.lastPingDay : undefined,
    lastAttemptMs: typeof raw.lastAttemptMs === 'number' ? raw.lastAttemptMs : undefined,
    installPending: raw.installPending === true ? true : undefined,
  };
}

async function readState() {
  const out = await api().storage.local.get(TELEMETRY_KEY);
  return normalizeTelemetryState(out[TELEMETRY_KEY]);
}

async function writeState(state) {
  await api().storage.local.set({ [TELEMETRY_KEY]: state });
}

/** This install's random usage stats ID, if one was made (bug reports reuse it). */
export async function telemetryInstallId() {
  return (await readState())?.id ?? null;
}

/** Write bookkeeping fields onto a fresh read, so a send never undoes a switch-off. */
async function patchState(base, fields) {
  await writeState({ ...((await readState()) ?? base), ...fields });
}

async function ensureState() {
  return (await readState()) ?? { id: newId(), enabled: false };
}

/** True in Firefox (the only browser with runtime.getBrowserInfo). */
export function isFirefox() {
  return typeof api()?.runtime?.getBrowserInfo === 'function';
}

/** 'firefox', 'edge' or 'chrome' (Brave, Opera, Vivaldi report as chrome). */
export function browserName() {
  if (isFirefox()) return 'firefox';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return /\bEdg\//.test(ua) ? 'edge' : 'chrome';
}

/** Firefox's built-in choice, or null where the browser doesn't have one. */
async function firefoxDataChoice() {
  if (!isFirefox()) return null;
  try {
    const all = await api().permissions.getAll();
    if (!Array.isArray(all.data_collection)) return null;
    return all.data_collection.includes(FIREFOX_DATA_PERMISSION);
  } catch {
    return null;
  }
}

/** Whether the usage stats choice is on (what the switch shows). */
export async function isTelemetryEnabled() {
  const firefox = await firefoxDataChoice();
  if (firefox !== null) return firefox;
  return (await readState())?.enabled === true;
}

/** Record that the user has seen the usage stats switch (it was on screen). */
export async function markTelemetryDisclosed() {
  const out = await api().storage.local.get(TELEMETRY_DISCLOSED_KEY);
  if (out[TELEMETRY_DISCLOSED_KEY] !== true) {
    await api().storage.local.set({ [TELEMETRY_DISCLOSED_KEY]: true });
  }
}

/** Whether the user has been shown the choice: our switch, or Firefox 140+'s install prompt. */
async function isDisclosed() {
  if ((await firefoxDataChoice()) !== null) return true;
  const out = await api().storage.local.get(TELEMETRY_DISCLOSED_KEY);
  return out[TELEMETRY_DISCLOSED_KEY] === true;
}

/** Usage stats may be sent: switched on and the choice was shown. */
export async function maySend() {
  return (await isTelemetryEnabled()) && (await isDisclosed());
}

/**
 * Turn usage stats on or off. Call straight from a click handler: on Firefox
 * this asks Firefox (permissions.request needs the user's click). Returns the
 * resulting choice.
 */
export async function setTelemetryEnabled(on) {
  let result = on;
  if (isFirefox()) {
    try {
      const perm = { data_collection: [FIREFOX_DATA_PERMISSION] };
      // No await before this call: Firefox only shows its prompt during the click.
      const done = on ? api().permissions.request(perm) : api().permissions.remove(perm);
      const ok = await done;
      result = (await firefoxDataChoice()) ?? (on ? ok : false);
    } catch {
      // Firefox before 140 has no data_collection permission: our switch decides.
    }
  }
  const state = await ensureState();
  await writeState({ ...state, enabled: result });
  await markTelemetryDisclosed();
  return result;
}

// ---------------------------------------------------------------------------
// What is sent

const VERSION = /^\d{1,5}(\.\d{1,5}){0,3}$/;
/** Enum-like and version strings, each with the only shape it may have. */
const STRING_PROPS = {
  version: VERSION,
  previous_version: VERSION,
  browser: /^(chrome|edge|firefox)$/,
  os: /^[a-z0-9-]{1,16}$/,
  language: /^[A-Za-z]{2,3}([-_][A-Za-z0-9]{1,8}){0,2}$/,
  theme: /^(light|dark)$/,
  popup_source: /^(recent|custom)$/,
};

/** Counts and on/off switches. */
const NUMBER_OR_BOOLEAN_PROPS = new Set([
  'browser_version',
  'toolbar_height',
  'custom_count',
  'recent_count',
  'popup_enabled',
  'popup_access',
  'shortcut_set',
  'opens_yesterday',
  'shortcut_opens_yesterday',
  'inserts_yesterday',
  'copies_yesterday',
  'popup_inserts_yesterday',
  'active_days_7',
  'opens_total',
  'inserts_total',
  'copies_total',
]);

const NULLABLE_PROPS = new Set(['browser_version', 'previous_version']);

/** Every property name that can leave the browser (plus extension, $lib and the two PostHog switches). */
export const ALLOWED_PROPS = new Set([...Object.keys(STRING_PROPS), ...NUMBER_OR_BOOLEAN_PROPS]);

/** Sanitize a property against the allow-list; undefined = drop it. */
function allowedValue(key, value) {
  if (value === null) return NULLABLE_PROPS.has(key) ? null : undefined;
  const pattern = STRING_PROPS[key];
  if (pattern) return typeof value === 'string' && pattern.test(value) ? value : undefined;
  if (!NUMBER_OR_BOOLEAN_PROPS.has(key)) return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return undefined;
}

export function buildEvent(id, event, ctx, properties = {}) {
  const props = {};
  const all = {
    ...properties,
    version: ctx.version,
    browser: ctx.browser,
    browser_version: ctx.browserVersion,
    os: ctx.os,
    language: ctx.language,
  };
  for (const [key, value] of Object.entries(all)) {
    const v = allowedValue(key, value);
    if (v !== undefined) props[key] = v;
  }
  return {
    api_key: POSTHOG_KEY,
    event,
    distinct_id: id,
    timestamp: new Date().toISOString(),
    properties: {
      ...props,
      extension: EXTENSION,
      // No person profiles and no location from the IP address.
      $process_person_profile: false,
      $geoip_disable: true,
      $lib: 'symbar-extension',
    },
  };
}

export async function pingContext() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const name = browserName();
  const m = ua.match(
    name === 'firefox' ? /Firefox\/(\d+)/ : name === 'edge' ? /Edg\/(\d+)/ : /Chrome\/(\d+)/,
  );
  let os = 'unknown';
  try {
    os = (await api().runtime.getPlatformInfo()).os;
  } catch {
    /* keep unknown */
  }
  let language = 'unknown';
  try {
    language = api().i18n.getUILanguage();
  } catch {
    /* keep unknown */
  }
  return {
    version: api().runtime.getManifest().version,
    browser: name,
    browserVersion: m ? Number(m[1]) : null,
    os,
    language,
  };
}

/**
 * Unpacked/temporary installs (development, test runs) send nothing, so only
 * store installs show up in the stats. management.getSelf needs no permission.
 */
async function isStoreInstall() {
  try {
    return (await api().management.getSelf()).installType !== 'development';
  } catch {
    return false;
  }
}

async function send(body) {
  if (!POSTHOG_KEY || !(await isStoreInstall())) return false;
  try {
    const res = await fetch(`${POSTHOG_HOST}/i/v0/e/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      keepalive: true,
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Entry points (background)

/**
 * onInstalled. Fresh installs: switch on and hold the install event until the
 * choice has been shown. Updates: people updating from a version that sent
 * nothing start switched on too (still nothing is sent until they've seen the
 * switch); report the update only if usage stats are on and shown.
 */
export async function handleTelemetryInstalled(reason, previousVersion) {
  let state = await readState();
  if (reason === 'install') {
    state = { id: state?.id ?? newId(), enabled: true, installPending: true };
    await writeState(state);
    await flushTelemetry();
    return;
  }
  if (!state) {
    state = { id: newId(), enabled: true };
    await writeState(state);
  }
  if (reason !== 'update') return;
  if (!POSTHOG_KEY || !(await maySend())) return;
  const ctx = await pingContext();
  if (previousVersion === ctx.version) return;
  await send(buildEvent(state.id, 'extension_updated', ctx, { previous_version: previousVersion ?? null }));
}

/** Runs sends one at a time, so two callers can't both send the same event. */
let queue = Promise.resolve();
function serial(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

async function sendHeldInstall() {
  const state = await readState();
  if (!POSTHOG_KEY || !state?.installPending || !(await maySend())) return;
  const ok = await send(buildEvent(state.id, 'extension_installed', await pingContext()));
  if (ok) await patchState(state, { installPending: undefined });
}

/** Send whatever is held (the install event). Safe to call often. */
export function flushTelemetry() {
  return serial(sendHeldInstall);
}

/**
 * The daily ping, at most once per local day, after any held install event.
 * Cheap to call often (the hourly alarm does): it only reads a few storage
 * keys until something is due.
 */
export function maybeSendDailyPing(today, collect) {
  return serial(async () => {
    if (!POSTHOG_KEY) return;
    await sendHeldInstall();
    const state = (await readState()) ?? (await ensureState());
    if (state.lastPingDay === today) return;
    if (state.lastAttemptMs && Date.now() - state.lastAttemptMs < RETRY_MS) return;
    if (!(await maySend())) return;
    await patchState(state, { lastAttemptMs: Date.now() });
    const ok = await send(buildEvent(state.id, 'daily_ping', await pingContext(), await collect()));
    if (ok) await patchState(state, { lastPingDay: today, lastAttemptMs: undefined });
  });
}

// ---------------------------------------------------------------------------
// Uninstall page

export const GOODBYE_URL = 'https://extensions.anwar.app/symbar/goodbye';

/** The page opened on uninstall. The install ID goes along only when usage stats are on. */
export function goodbyeUrl({ version, browser, id }) {
  const url = new URL(GOODBYE_URL);
  url.searchParams.set('v', version);
  url.searchParams.set('b', browser);
  if (id) url.searchParams.set('id', id);
  return url.toString();
}

/** Point runtime.setUninstallURL at the goodbye page for the current choice. */
export async function updateUninstallUrl() {
  const version = api().runtime.getManifest().version;
  let id = null;
  try {
    if (await maySend()) id = await telemetryInstallId();
  } catch {
    id = null;
  }
  const url = goodbyeUrl({ version, browser: browserName(), id });
  try {
    await api().runtime.setUninstallURL(url);
  } catch {
    // not fatal: the previous URL stays
  }
  return url;
}
