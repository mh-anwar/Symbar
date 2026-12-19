/**
 * Anonymous usage stats: one ping a day with the version, browser, language,
 * a few settings (theme, quick popup on or off, how many custom symbols) and
 * usage counts (toolbar opens, symbols typed or copied), plus one event on
 * install and update. Never which symbols, what you type, or which page you
 * are on: every property name is on ALLOWED_PROPS below and anything else is
 * dropped. Shared PostHog project for all of the owner's extensions: every
 * event carries `extension: 'symbar'`. Same design as InstaBlocker's and
 * StayFocused's lib/telemetry.ts.
 *
 * Events (TelemetryEvent):
 * - extension_installed, extension_updated, daily_ping (background);
 * - page_opened { page, tab? }: Symbar's own pages (PAGES, TABS), never a website;
 * - feature_used { action, setting?, option?, source?, value_bool?, value_num? }:
 *   closed lists (ACTIONS, SETTINGS, OPTIONS, SOURCES). How the panel was
 *   opened, the first symbol ever typed (not which), settings changed...
 * - $exception (PostHog error tracking): Symbar's own errors, the message
 *   scrubbed (no URLs, emails or long numbers) and only Symbar's own stack
 *   frames, as ext://symbar/<file> (never the per-install moz-extension ID).
 * The last three are capped per install per UTC day (EXCEPTION_CAP,
 * EVENT_CAP, one per error fingerprint), fire-and-forget, and never throw.
 * Symbar's pages send them directly (like bug reports); content scripts
 * pass errors to the background ('symbar:error'), which checks them again.
 *
 * Consent:
 * - Firefox 140+: Firefox's own "technical and interaction data" choice
 *   (manifest data_collection_permissions, optional), shown in Firefox's
 *   install prompt and ticked by default there; changed in about:addons or
 *   with our switch (permissions.request).
 * - Chrome, Edge and Firefox before 140: our own switch (in Settings),
 *   stored here. On by default, for new installs and for people updating from
 *   a version that sent nothing, so the install event goes out at install and
 *   the daily ping from then on. A choice already stored is kept: an explicit
 *   off always wins.
 *
 * The install event stays held (installPending) only until a send succeeds.
 * Unpacked (development) installs never send anything.
 */
import { POSTHOG_HOST, POSTHOG_KEY } from './telemetry-config.js';

const api = () => globalThis.browser ?? globalThis.chrome;

export const FIREFOX_DATA_PERMISSION = 'technicalAndInteraction';
/** storage.local: { id, enabled, lastPingDay?, lastAttemptMs?, installPending? } */
export const TELEMETRY_KEY = 'symbar_telemetry';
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
  return result;
}

// ---------------------------------------------------------------------------
// What is sent

/**
 * @typedef {'extension_installed' | 'extension_updated' | 'daily_ping' | 'page_opened'
 *   | 'feature_used' | '$exception'} TelemetryEvent
 */

/** Where code runs: the background, Symbar's pages, and the two content scripts. */
export const CONTEXTS = ['background', 'settings', 'welcome', 'toolbar', 'quick_popup'];
/** Symbar's own pages (page_opened). The panel itself is feature_used toolbar_opened. */
export const PAGES = ['settings', 'welcome'];
/** Settings' tabs, and the welcome page opened because Symbar can't run on a page. */
export const TABS = ['settings', 'help', 'questions', 'bug', 'cant_run'];
export const ACTIONS = [
  'toolbar_opened', // source: icon | shortcut
  'toolbar_unavailable', // the icon or shortcut on a page Symbar can't run on (source)
  'first_symbol', // the first symbol ever typed or copied (option insert | copy; source)
  'shortcut_status', // value_bool: a shortcut is set (source install | options)
  'shortcut_change_clicked', // value_bool: the browser's shortcut page opened
  'settings_opened', // from the panel (source toolbar)
  'search_used', // once per panel open, never what was typed
  'theme_changed', // option system | light | dark; source toolbar | options
  'toolbar_minimised',
  'toolbar_moved',
  'toolbar_docked',
  'custom_symbol_added', // option typed | finder
  'custom_symbol_removed',
  'recent_cleared',
  'setting_changed', // setting + value_bool / option / value_num
  'popup_access_denied', // quick popup ticked, but the browser's prompt said no
  'rate_answered', // option yes | no | later
  'rate_link_clicked',
  'other_extension_clicked', // option stayfocused | instablocker | custom_new_tab
];
export const SETTINGS = ['popup_enabled', 'popup_source', 'popup_count'];
export const OPTIONS = [
  'system',
  'light',
  'dark',
  'recent',
  'custom',
  'insert',
  'copy',
  'typed',
  'finder',
  'yes',
  'no',
  'later',
  'stayfocused',
  'instablocker',
  'custom_new_tab',
];
export const SOURCES = ['icon', 'shortcut', 'toolbar', 'quick_popup', 'welcome', 'options', 'install'];

/** Closed list as a pattern (the values are plain words). */
const oneOf = (list) => new RegExp(`^(${list.join('|')})$`);

const VERSION = /^\d{1,5}(\.\d{1,5}){0,3}$/;
/** Enum-like and version strings, each with the only shape it may have. */
const STRING_PROPS = {
  version: VERSION,
  previous_version: VERSION,
  browser: /^(chrome|edge|firefox)$/,
  os: /^[a-z0-9-]{1,16}$/,
  language: /^[A-Za-z]{2,3}([-_][A-Za-z0-9]{1,8}){0,2}$/,
  theme: /^(system|light|dark)$/,
  popup_source: /^(recent|custom)$/,
  context: oneOf(CONTEXTS),
  page: oneOf(PAGES),
  tab: oneOf(TABS),
  action: oneOf(ACTIONS),
  setting: oneOf(SETTINGS),
  option: oneOf(OPTIONS),
  source: oneOf(SOURCES),
};

/** feature_used values: a switch or a number, each only of its own type. */
const BOOLEAN_PROPS = new Set(['value_bool']);
const NUMBER_PROPS = new Set(['value_num']);

/** Counts and on/off switches. */
const NUMBER_OR_BOOLEAN_PROPS = new Set([
  'browser_version',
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
export const ALLOWED_PROPS = new Set([
  ...Object.keys(STRING_PROPS),
  ...NUMBER_OR_BOOLEAN_PROPS,
  ...BOOLEAN_PROPS,
  ...NUMBER_PROPS,
]);

/** Sanitize a property against the allow-list; undefined = drop it. */
function allowedValue(key, value) {
  if (value === null) return NULLABLE_PROPS.has(key) ? null : undefined;
  const pattern = STRING_PROPS[key];
  if (pattern) return typeof value === 'string' && pattern.test(value) ? value : undefined;
  if (BOOLEAN_PROPS.has(key)) return typeof value === 'boolean' ? value : undefined;
  if (NUMBER_PROPS.has(key)) return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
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
 * onInstalled. Fresh installs: switch on and send the install event now (held
 * and retried if the send fails). Updates: people updating from a version
 * that sent nothing start switched on too; a stored choice is kept. Report
 * the update only if usage stats are on.
 */
export async function handleTelemetryInstalled(reason, previousVersion) {
  let state = await readState();
  if (reason === 'install') {
    // A choice already stored (an explicit off) is kept.
    state = { id: state?.id ?? newId(), enabled: state ? state.enabled : true, installPending: true };
    await writeState(state);
    await flushTelemetry();
    return;
  }
  if (!state) {
    state = { id: newId(), enabled: true };
    await writeState(state);
  }
  if (reason !== 'update') return;
  if (!POSTHOG_KEY || !(await isTelemetryEnabled())) return;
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
  if (!POSTHOG_KEY || !state?.installPending || !(await isTelemetryEnabled())) return;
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
    if (!(await isTelemetryEnabled())) return;
    await patchState(state, { lastAttemptMs: Date.now() });
    const ok = await send(buildEvent(state.id, 'daily_ping', await pingContext(), await collect()));
    if (ok) await patchState(state, { lastPingDay: today, lastAttemptMs: undefined });
  });
}

// ---------------------------------------------------------------------------
// Page opens, feature use and errors (background and Symbar's pages; content
// scripts go through the background)

export const EXCEPTION_CAP = 20;
export const EVENT_CAP = 200;
/** storage.session (storage.local where there is none): { day, exceptions, events, fingerprints } */
export const TELEMETRY_CAPS_KEY = 'symbar_telemetry_caps';
const VALUE_MAX = 300;
const FRAMES_MAX = 30;
/** Mechanism type -> handled. */
const MECHANISMS = { onerror: false, onunhandledrejection: false, generic: true };
const ERROR_TYPE = /^[A-Za-z_$][\w$]{0,40}$/;

/** This extension's own base URL (chrome-extension://<id>/ or moz-extension://<uuid>/). */
function extensionBase() {
  try {
    return api().runtime.getURL('') || '';
  } catch {
    return '';
  }
}

/** Own URL -> its path in the package (no query or hash); anything else null. */
function ownPath(url, base) {
  if (!base || !url.startsWith(base)) return null;
  return url.slice(base.length).split(/[?#]/)[0];
}

/**
 * An error message fit to send: URLs out (Symbar's own become
 * ext://symbar/<path>), emails out, runs of 6+ digits out, at most 300 chars.
 */
export function scrubMessage(text, base = extensionBase()) {
  return String(text)
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"<>()[\]{}]*/gi, (url) => {
      const path = ownPath(url, base);
      return path === null ? '<url>' : `ext://${EXTENSION}/${path}`;
    })
    .replace(/[\w.+%-]+@[\w-]+(\.[\w-]+)+/g, '<email>')
    .replace(/\d{6,}/g, '<n>')
    .slice(0, VALUE_MAX);
}

function functionName(raw) {
  const name = String(raw ?? '')
    .trim()
    .replace(/^(async|new) /, '');
  return /^[\w$.<>/[\]]{1,100}$/.test(name) ? name : '?';
}

const V8_FRAME = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/;
const GECKO_FRAME = /^\s*(.*?)@(.+?):(\d+):(\d+)\s*$/;

/**
 * Stack frames from Error.stack (Chrome's "at fn (url:1:2)" or Firefox's
 * "fn@url:1:2"): only Symbar's own files, as ext://symbar/<path>, oldest call
 * first and the crashing frame last, at most 30.
 */
export function parseFrames(stack, base = extensionBase()) {
  if (typeof stack !== 'string' || !base) return [];
  const frames = [];
  for (const line of stack.split('\n').slice(0, 200)) {
    const m = V8_FRAME.exec(line) ?? GECKO_FRAME.exec(line);
    if (!m) continue;
    const path = ownPath(m[2], base);
    if (path === null || !/^[\w\-./]{1,200}$/.test(path)) continue;
    frames.push({
      platform: 'web:javascript',
      filename: `ext://${EXTENSION}/${path}`,
      function: functionName(m[1]),
      lineno: Number(m[3]),
      colno: Number(m[4]),
      in_app: true,
    });
  }
  return frames.reverse().slice(-FRAMES_MAX);
}

/** Short stable hash (FNV-1a, 32-bit hex). */
export function fingerprint(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** { type, value, stack } for anything thrown. */
function describeThrown(error, base) {
  if (error && typeof error === 'object' && typeof error.message === 'string') {
    const name = typeof error.name === 'string' && ERROR_TYPE.test(error.name) ? error.name : 'Error';
    return {
      type: name,
      value: scrubMessage(error.message, base),
      stack: typeof error.stack === 'string' ? error.stack : '',
    };
  }
  if (typeof error === 'string') return { type: 'Error', value: scrubMessage(error, base), stack: '' };
  return { type: 'Error', value: 'Non-Error rejection', stack: '' };
}

/** A PostHog `$exception` event. `frames` (already parsed) wins over the error's stack. */
export function buildException(id, ctx, { error, mechanism, context, base = extensionBase(), frames }) {
  const e = describeThrown(error, base);
  const list = frames ?? parseFrames(e.stack, base);
  const top = list[list.length - 1];
  const kind = Object.hasOwn(MECHANISMS, mechanism) ? mechanism : 'generic';
  const body = buildEvent(id, '$exception', ctx, { context });
  Object.assign(body.properties, {
    $exception_level: 'error',
    $exception_fingerprint: fingerprint(`${e.type}\n${e.value}\n${top ? `${top.filename}:${top.function}` : ''}`),
    $exception_list: [
      {
        type: e.type,
        value: e.value,
        mechanism: { handled: MECHANISMS[kind], synthetic: false, type: kind },
        stacktrace: { type: 'raw', frames: list },
      },
    ],
  });
  return body;
}

function capsArea() {
  const storage = api().storage;
  return storage.session ?? storage.local;
}

/** Count one more against today's (UTC) caps; false = over a cap, or this error was sent today. */
async function takeCap(kind, print) {
  const area = capsArea();
  const day = new Date().toISOString().slice(0, 10);
  const raw = (await area.get(TELEMETRY_CAPS_KEY))[TELEMETRY_CAPS_KEY];
  const count = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
  const caps =
    raw?.day === day
      ? {
          exceptions: count(raw.exceptions),
          events: count(raw.events),
          fingerprints: Array.isArray(raw.fingerprints) ? raw.fingerprints.filter((f) => typeof f === 'string') : [],
        }
      : { exceptions: 0, events: 0, fingerprints: [] };
  if (kind === 'exception') {
    if (caps.exceptions >= EXCEPTION_CAP || caps.fingerprints.includes(print)) return false;
    caps.exceptions += 1;
    caps.fingerprints.push(print);
  } else {
    if (caps.events >= EVENT_CAP) return false;
    caps.events += 1;
  }
  await area.set({ [TELEMETRY_CAPS_KEY]: { day, ...caps } });
  return true;
}

/** Cap checks one at a time in this context, so quick events don't both take the last slot. */
let capChain = Promise.resolve();
function capped(task) {
  const run = capChain.then(task, task);
  capChain = run.catch(() => {});
  return run;
}

/** Build and send one event if usage stats are on; never throws, never retries. */
async function capture(kind, build) {
  try {
    if (!POSTHOG_KEY) return false;
    const state = await readState();
    if (!state || !(await isTelemetryEnabled()) || !(await isStoreInstall())) return false;
    const body = build(state.id, await pingContext());
    if (!(await capped(() => takeCap(kind, body.properties.$exception_fingerprint)))) return false;
    return await send(body);
  } catch {
    return false; // telemetry's own failures are never reported
  }
}

/** page_opened: one of Symbar's own pages, and its tab. */
export function trackPageOpened(page, tab) {
  if (!PAGES.includes(page) || (tab !== undefined && !TABS.includes(tab))) return Promise.resolve(false);
  return capture('event', (id, ctx) => buildEvent(id, 'page_opened', ctx, { page, tab }));
}

/** feature_used: an action from ACTIONS; other params are dropped unless on the allow-list. */
export function trackFeature(action, params = {}) {
  if (!ACTIONS.includes(action)) return Promise.resolve(false);
  const { setting, option, source, value_bool, value_num } = params ?? {};
  return capture('event', (id, ctx) =>
    buildEvent(id, 'feature_used', ctx, { action, setting, option, source, value_bool, value_num }),
  );
}

function captureException(error, context, mechanism, frames) {
  if (!CONTEXTS.includes(context)) return Promise.resolve(false);
  return capture('exception', (id, ctx) => buildException(id, ctx, { error, mechanism, context, frames }));
}

/**
 * For catch blocks that would otherwise hide a real failure (a storage write,
 * registering the quick popup). Not for expected ones (network, the user
 * saying no). Safe to call anywhere: never throws.
 */
export function reportError(error, context) {
  return captureException(error, context, 'generic');
}

/** The thrown value of an 'error' event, or one made from its message and place. */
function errorFromEvent(e) {
  if (e?.error !== undefined && e?.error !== null) return e.error;
  const where = typeof e?.filename === 'string' && e.filename ? `\n    at ${e.filename}:${e.lineno | 0}:${e.colno | 0}` : '';
  return { name: 'Error', message: typeof e?.message === 'string' ? e.message : 'Unknown error', stack: `Error${where}` };
}

const CAPTURE_FLAG = Symbol.for('symbar.errorCapture');

/** Report uncaught errors and unhandled rejections in this context (background or a page). Once per context. */
export function installErrorCapture(context, target = globalThis) {
  if (!CONTEXTS.includes(context) || typeof target?.addEventListener !== 'function' || target[CAPTURE_FLAG]) return;
  target[CAPTURE_FLAG] = true;
  target.addEventListener('error', (e) => {
    captureException(errorFromEvent(e), context, 'onerror');
  });
  target.addEventListener('unhandledrejection', (e) => {
    captureException(e?.reason, context, 'onunhandledrejection');
  });
}

/**
 * A 'symbar:error' message from a content script (content/report-errors.js).
 * Not trusted: the fields are cut to size, scrubbed and allow-listed again,
 * and it is dropped unless its stack has one of Symbar's own frames.
 */
export function handleContentError(message) {
  const raw = message?.error;
  if (!raw || typeof raw !== 'object') return Promise.resolve(false);
  const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const frames = parseFrames(text(raw.stack, 20000));
  if (frames.length === 0) return Promise.resolve(false);
  const error = typeof raw.message === 'string' ? { name: text(raw.name, 60), message: text(raw.message, 2000) } : null;
  const mechanism = message.mechanism === 'onunhandledrejection' ? 'onunhandledrejection' : 'onerror';
  const context = frames.some((f) => f.filename.endsWith('/content/popup.js')) ? 'quick_popup' : 'toolbar';
  return captureException(error, context, mechanism, frames);
}

// ---------------------------------------------------------------------------
// Uninstall page

export const GOODBYE_URL = 'https://mohammadanwar.dev/extensions/symbar/goodbye';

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
    if (await isTelemetryEnabled()) id = await telemetryInstallId();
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
