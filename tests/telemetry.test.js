import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_PROPS,
  EVENT_CAP,
  EXCEPTION_CAP,
  TELEMETRY_KEY,
  buildEvent,
  buildException,
  goodbyeUrl,
  handleContentError,
  handleTelemetryInstalled,
  installErrorCapture,
  isTelemetryEnabled,
  maybeSendDailyPing,
  parseFrames,
  reportError,
  scrubMessage,
  setTelemetryEnabled,
  trackFeature,
  trackPageOpened,
  updateUninstallUrl,
} from '../lib/telemetry.js';
import { settingsSnapshot } from '../lib/settings.js';
import { addUse, usageSnapshot } from '../lib/usage.js';

const ctx = { version: '2.1.0', browser: 'chrome', browserVersion: 142, os: 'win', language: 'en-US' };
let fetchMock;

beforeEach(() => {
  fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const sent = () => fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));

describe('what is sent', () => {
  it('drops anything not on the allow-list or of the wrong shape', () => {
    const body = buildEvent('id-1', 'daily_ping', ctx, {
      inserts_yesterday: 4,
      theme: 'dark',
      custom_count: 2,
      symbol: 'é',
      url: 'https://example.com',
      custom: ['my text'],
      popup_source: 'everything',
      popup_enabled: 'yes',
    });
    const p = body.properties;
    expect(p).toMatchObject({ inserts_yesterday: 4, theme: 'dark', custom_count: 2, extension: 'symbar' });
    for (const k of ['symbol', 'url', 'custom', 'popup_source', 'popup_enabled']) expect(p).not.toHaveProperty(k);
    expect(p.$process_person_profile).toBe(false);
    expect(p.$geoip_disable).toBe(true);
    expect(body.api_key).toMatch(/^phc_/);
  });

  it('the daily snapshot only uses allowed names, never symbols or custom text', () => {
    const settings = settingsSnapshot({
      mode: 'light',
      cust_btns: ['secret text', 'é'],
      recently_used: ['ç'],
      popup_enabled: true,
      popup_source: 'custom',
    });
    let usage;
    const now = new Date(2026, 11, 13, 12).getTime();
    usage = addUse(usage, 'insert', '2026-12-12');
    usage = addUse(usage, 'insert', '2026-12-12');
    usage = addUse(usage, 'shortcut_open', '2026-12-12');
    usage = addUse(usage, 'copy', '2026-12-10');
    const counts = usageSnapshot(usage, now);
    expect(counts).toMatchObject({ inserts_yesterday: 2, shortcut_opens_yesterday: 1, opens_yesterday: 1, active_days_7: 2, copies_total: 1 });
    const all = { ...settings, ...counts, popup_access: true, shortcut_set: true };
    for (const key of Object.keys(all)) expect(ALLOWED_PROPS.has(key)).toBe(true);
    expect(JSON.stringify(all)).not.toContain('secret');
    expect(JSON.stringify(all)).not.toContain('é');
  });
});

/** Make the stand-in Firefox, with its data collection choice (null: Firefox before 140). */
function asFirefox(choice) {
  chrome.runtime.getBrowserInfo = async () => ({ name: 'Firefox' });
  chrome.permissions.getAll = async () =>
    choice === null
      ? { origins: [], permissions: [] }
      : { origins: [], permissions: [], data_collection: choice ? ['technicalAndInteraction'] : [] };
}

describe('consent', () => {
  it('fresh install: on, sends the install event at once, then the daily ping', async () => {
    await handleTelemetryInstalled('install');
    expect(await isTelemetryEnabled()).toBe(true);
    expect(sent().map((b) => b.event)).toEqual(['extension_installed']);
    const state = (await chrome.storage.local.get(TELEMETRY_KEY))[TELEMETRY_KEY];
    expect(state.installPending).toBeUndefined();
    expect(sent()[0].distinct_id).toBe(state.id);

    await maybeSendDailyPing('2026-12-13', async () => ({ inserts_yesterday: 1 }));
    expect(sent().map((b) => b.event)).toEqual(['extension_installed', 'daily_ping']);
    expect(sent()[1].properties.inserts_yesterday).toBe(1);
    // once a day
    await maybeSendDailyPing('2026-12-13', async () => ({}));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('a failed install send is held and goes out with the next ping', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 500 }));
    await handleTelemetryInstalled('install');
    const state = (await chrome.storage.local.get(TELEMETRY_KEY))[TELEMETRY_KEY];
    expect(state.installPending).toBe(true);
    await maybeSendDailyPing('2026-12-13', async () => ({}));
    expect(sent().map((b) => b.event)).toEqual(['extension_installed', 'extension_installed', 'daily_ping']);
  });

  it('switched off: nothing is sent', async () => {
    await setTelemetryEnabled(false);
    await handleTelemetryInstalled('install');
    await maybeSendDailyPing('2026-12-13', async () => ({}));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await isTelemetryEnabled()).toBe(false);
  });

  it('unpacked (development) installs never send', async () => {
    chrome.management.installType = 'development';
    await handleTelemetryInstalled('install');
    await maybeSendDailyPing('2026-12-13', async () => ({}));
    await handleTelemetryInstalled('update', '2.0.0');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('updates', () => {
  it('updating from 2.0 (which sent nothing) starts on and reports the update', async () => {
    await handleTelemetryInstalled('update', '2.0.0');
    expect(await isTelemetryEnabled()).toBe(true);
    expect(sent().map((b) => b.event)).toEqual(['extension_updated']);
    expect(sent()[0].properties.previous_version).toBe('2.0.0');
    const state = (await chrome.storage.local.get(TELEMETRY_KEY))[TELEMETRY_KEY];
    expect(state.installPending).toBeUndefined();
    await maybeSendDailyPing('2026-12-13', async () => ({}));
    expect(sent().map((b) => b.event)).toEqual(['extension_updated', 'daily_ping']);
  });

  it('an explicit off is kept across updates', async () => {
    await setTelemetryEnabled(false);
    await handleTelemetryInstalled('update', '2.0.0');
    await maybeSendDailyPing('2026-12-13', async () => ({}));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await isTelemetryEnabled()).toBe(false);
  });
});

describe('Firefox', () => {
  it('140+: sends when Firefox\'s technical and interaction data choice is on', async () => {
    asFirefox(true);
    await handleTelemetryInstalled('install');
    await maybeSendDailyPing('2026-12-13', async () => ({}));
    expect(sent().map((b) => b.event)).toEqual(['extension_installed', 'daily_ping']);
    expect(sent()[0].properties.browser).toBe('firefox');
  });

  it('140+: sends nothing when that choice is off, whatever is stored', async () => {
    asFirefox(false);
    await handleTelemetryInstalled('install');
    await maybeSendDailyPing('2026-12-13', async () => ({}));
    await handleTelemetryInstalled('update', '2.0.0');
    expect(fetchMock).not.toHaveBeenCalled();
    await updateUninstallUrl();
    expect(chrome.runtime.uninstallUrl).not.toContain('id=');
  });

  it('before 140: on by default like Chrome, and an explicit off wins', async () => {
    asFirefox(null);
    await handleTelemetryInstalled('install');
    expect(sent().map((b) => b.event)).toEqual(['extension_installed']);
    await setTelemetryEnabled(false);
    await maybeSendDailyPing('2026-12-13', async () => ({}));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('uninstall page', () => {
  it('has the version and browser, and the id only when asked for', () => {
    expect(goodbyeUrl({ version: '2.1.0', browser: 'chrome', id: null })).toBe(
      'https://mohammadanwar.dev/extensions/symbar/goodbye?v=2.1.0&b=chrome',
    );
    expect(goodbyeUrl({ version: '2.1.0', browser: 'firefox', id: 'abc' })).toBe(
      'https://mohammadanwar.dev/extensions/symbar/goodbye?v=2.1.0&b=firefox&id=abc',
    );
  });

  it('includes the install id only when usage stats are on', async () => {
    await updateUninstallUrl();
    expect(chrome.runtime.uninstallUrl).toBe('https://mohammadanwar.dev/extensions/symbar/goodbye?v=2.1.0&b=chrome');
    await handleTelemetryInstalled('install');
    await updateUninstallUrl();
    const id = (await chrome.storage.local.get(TELEMETRY_KEY))[TELEMETRY_KEY].id;
    expect(chrome.runtime.uninstallUrl).toBe(`https://mohammadanwar.dev/extensions/symbar/goodbye?v=2.1.0&b=chrome&id=${id}`);
    await setTelemetryEnabled(false);
    await updateUninstallUrl();
    expect(chrome.runtime.uninstallUrl).not.toContain('id=');
  });

  it('says firefox in Firefox', async () => {
    chrome.runtime.getBrowserInfo = async () => ({ name: 'Firefox' });
    await updateUninstallUrl();
    expect(chrome.runtime.uninstallUrl).toContain('&b=firefox');
  });
});

// ---------------------------------------------------------------------------
// Telemetry v2: errors, page opens, feature use

const CHROME_BASE = 'chrome-extension://abcdefghijklmnop/';
const FIREFOX_BASE = 'moz-extension://2f1c6a3e-9d1b-4c55-8a3e-1234567890ab/';

/** Usage stats on, with an install id, as after a fresh install. */
async function switchedOn(base = CHROME_BASE) {
  chrome.runtime.getURL = (p = '') => base + p;
  await chrome.storage.local.set({ [TELEMETRY_KEY]: { id: 'install-1', enabled: true } });
}

describe('error messages and stacks', () => {
  it('scrubs URLs, emails and long numbers; own URLs become ext://symbar/', () => {
    const out = scrubMessage(
      `Failed at https://mail.example.com/u/0?x=1 for me@example.com, order 12345678, ${FIREFOX_BASE}content/toolbar.js:12:3`,
      FIREFOX_BASE,
    );
    expect(out).toBe('Failed at <url> for <email>, order <n>, ext://symbar/content/toolbar.js:12:3');
    expect(scrubMessage('x'.repeat(500), CHROME_BASE)).toHaveLength(300);
  });

  it('keeps only our own frames, oldest first, and never the moz-extension UUID', () => {
    const stack = [
      'open/<@moz-extension://2f1c6a3e-9d1b-4c55-8a3e-1234567890ab/content/toolbar.js:731:5',
      'pageFn@https://example.com/app.js:1:2',
      'toggle@moz-extension://2f1c6a3e-9d1b-4c55-8a3e-1234567890ab/content/toolbar.js:788:10',
      'other@moz-extension://ffffffff-0000-4000-8000-000000000000/x.js:1:1',
    ].join('\n');
    const frames = parseFrames(stack, FIREFOX_BASE);
    expect(frames.map((f) => [f.function, f.lineno])).toEqual([
      ['toggle', 788],
      ['open/<', 731],
    ]);
    expect(frames[1]).toEqual({
      platform: 'web:javascript',
      filename: 'ext://symbar/content/toolbar.js',
      function: 'open/<',
      lineno: 731,
      colno: 5,
      in_app: true,
    });
    expect(JSON.stringify(frames)).not.toContain('2f1c6a3e');
  });

  it('reads Chrome stacks too, at most 30 frames', () => {
    const lines = ['TypeError: boom'];
    for (let i = 0; i < 40; i++) lines.push(`    at fn${i} (${CHROME_BASE}lib/usage.js:${i + 1}:1)`);
    lines.push('    at https://example.com/page.js:3:4');
    const frames = parseFrames(lines.join('\n'), CHROME_BASE);
    expect(frames).toHaveLength(30);
    expect(frames.at(-1)).toMatchObject({ function: 'fn0', filename: 'ext://symbar/lib/usage.js', lineno: 1 });
  });

  it('builds a PostHog $exception with a stable fingerprint', () => {
    const error = new TypeError(`bad ${CHROME_BASE}settings/settings.html#bug at user@example.com`);
    error.stack = `TypeError: x\n    at load (${CHROME_BASE}settings/settings.js:10:2)`;
    const a = buildException('id-1', ctx, { error, mechanism: 'onerror', context: 'settings', base: CHROME_BASE });
    const b = buildException('id-1', ctx, { error, mechanism: 'onerror', context: 'settings', base: CHROME_BASE });
    const p = a.properties;
    expect(a.event).toBe('$exception');
    expect(p.context).toBe('settings');
    expect(p.$exception_level).toBe('error');
    expect(p.$exception_fingerprint).toMatch(/^[0-9a-f]{8}$/);
    expect(p.$exception_fingerprint).toBe(b.properties.$exception_fingerprint);
    expect(p.$exception_list).toEqual([
      {
        type: 'TypeError',
        value: 'bad ext://symbar/settings/settings.html at <email>',
        mechanism: { handled: false, synthetic: false, type: 'onerror' },
        stacktrace: {
          type: 'raw',
          frames: [{ platform: 'web:javascript', filename: 'ext://symbar/settings/settings.js', function: 'load', lineno: 10, colno: 2, in_app: true }],
        },
      },
    ]);
    expect(p).toMatchObject({ extension: 'symbar', $process_person_profile: false, $geoip_disable: true, version: '2.1.0' });
  });

  it('non-Error throwables: strings scrubbed, anything else a fixed text', () => {
    const s = buildException('i', ctx, { error: 'see https://x.com', mechanism: 'onunhandledrejection', context: 'background', base: CHROME_BASE });
    expect(s.properties.$exception_list[0]).toMatchObject({ type: 'Error', value: 'see <url>' });
    const o = buildException('i', ctx, { error: { secret: 'x' }, context: 'background', base: CHROME_BASE });
    expect(o.properties.$exception_list[0]).toMatchObject({
      type: 'Error',
      value: 'Non-Error rejection',
      mechanism: { handled: true, type: 'generic' },
      stacktrace: { type: 'raw', frames: [] },
    });
    const weird = buildException('i', ctx, { error: { name: 'Bad name!', message: 'm' }, context: 'nowhere', base: CHROME_BASE });
    expect(weird.properties.$exception_list[0].type).toBe('Error');
    expect(weird.properties).not.toHaveProperty('context');
  });
});

describe('page_opened and feature_used', () => {
  it('sends allowed values only, with the usual envelope', async () => {
    await switchedOn();
    await trackPageOpened('settings', 'bug');
    await trackFeature('toolbar_opened', { source: 'shortcut', symbol: 'é', option: 'é', value_bool: 'yes', value_num: Infinity });
    await trackFeature('setting_changed', { setting: 'popup_count', value_num: 12 });
    const [page, opened, setting] = sent();
    expect(page.event).toBe('page_opened');
    expect(page.distinct_id).toBe('install-1');
    expect(page.properties).toMatchObject({ page: 'settings', tab: 'bug', extension: 'symbar', $geoip_disable: true });
    expect(opened.properties).toMatchObject({ action: 'toolbar_opened', source: 'shortcut' });
    for (const k of ['symbol', 'option', 'value_bool', 'value_num']) expect(opened.properties).not.toHaveProperty(k);
    expect(setting.properties).toMatchObject({ action: 'setting_changed', setting: 'popup_count', value_num: 12 });
  });

  it('unknown pages, tabs and actions send nothing', async () => {
    await switchedOn();
    await trackPageOpened('https://example.com');
    await trackPageOpened('settings', 'secret');
    await trackFeature('typed_hello');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('nothing when usage stats are off, unpacked, or Firefox says no', async () => {
    await switchedOn();
    await setTelemetryEnabled(false);
    await trackFeature('recent_cleared');
    await reportError(new Error('x'), 'background');
    chrome.management.installType = 'development';
    await setTelemetryEnabled(true);
    await trackFeature('recent_cleared');
    chrome.management.installType = 'normal';
    asFirefox(false);
    await trackFeature('recent_cleared');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('at most 200 a day', async () => {
    await switchedOn();
    for (let i = 0; i < EVENT_CAP + 5; i++) await trackFeature('toolbar_moved');
    expect(fetchMock).toHaveBeenCalledTimes(EVENT_CAP);
  });

  it('never throws, even when sending fails', async () => {
    await switchedOn();
    fetchMock.mockRejectedValue(new Error('offline'));
    await expect(trackFeature('recent_cleared')).resolves.toBe(false);
    await expect(reportError(new Error('x'), 'background')).resolves.toBe(false);
  });
});

describe('errors', () => {
  const errorAt = (message, line) => {
    const e = new Error(message);
    e.stack = `Error: ${message}\n    at f (${CHROME_BASE}background.js:${line}:1)`;
    return e;
  };

  it('reportError sends a handled error once a day, at most 20 a day', async () => {
    await switchedOn();
    await reportError(errorAt('storage write failed', 1), 'background');
    await reportError(errorAt('storage write failed', 1), 'background');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sent()[0].properties.$exception_list[0].mechanism).toEqual({ handled: true, synthetic: false, type: 'generic' });
    for (let i = 0; i < 30; i++) await reportError(errorAt(`failure ${i}`, i + 2), 'background');
    expect(fetchMock).toHaveBeenCalledTimes(EXCEPTION_CAP);
  });

  it('installErrorCapture reports uncaught errors and rejections, once per context', async () => {
    await switchedOn();
    const target = new EventTarget();
    installErrorCapture('settings', target);
    installErrorCapture('settings', target);
    const error = errorAt('boom', 5);
    target.dispatchEvent(Object.assign(new Event('error'), { error }));
    const rejection = Object.assign(new Event('unhandledrejection'), { reason: errorAt('nope', 6) });
    target.dispatchEvent(rejection);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const types = sent().map((b) => b.properties.$exception_list[0].mechanism.type).sort();
    expect(types).toEqual(['onerror', 'onunhandledrejection']);
    expect(sent()[0].properties.context).toBe('settings');
  });

  it('content script errors: checked again, page errors and the UUID never get through', async () => {
    await switchedOn(FIREFOX_BASE);
    await handleContentError({ type: 'symbar:error', error: { name: 'TypeError', message: 'x', stack: 'f@https://example.com/a.js:1:1' } });
    await handleContentError({ type: 'symbar:error', error: 'nope' });
    expect(fetchMock).not.toHaveBeenCalled();
    await handleContentError({
      type: 'symbar:error',
      mechanism: 'onunhandledrejection',
      error: {
        name: 'TypeError',
        message: `bad ${FIREFOX_BASE}content/popup.js on https://bank.example.com/acct/123456789`,
        stack: `show@${FIREFOX_BASE}content/popup.js:90:3`,
        extra: 'dropped',
      },
    });
    const [body] = sent();
    expect(body.properties.context).toBe('quick_popup');
    expect(body.properties.$exception_list[0]).toMatchObject({
      type: 'TypeError',
      value: 'bad ext://symbar/content/popup.js on <url>',
      mechanism: { handled: false, type: 'onunhandledrejection' },
    });
    expect(JSON.stringify(body)).not.toContain('2f1c6a3e');
    expect(JSON.stringify(body)).not.toContain('dropped');
  });
});

describe('content/report-errors.js', () => {
  it('forwards only errors from our own files', async () => {
    await import('../content/report-errors.js');
    const messages = [];
    chrome.runtime.getURL = (p = '') => CHROME_BASE + p;
    chrome.runtime.sendMessage = async (m) => messages.push(m);
    const fire = (init) => window.dispatchEvent(Object.assign(new Event('error'), init));

    // The page's own errors
    fire({ error: Object.assign(new Error('page'), { stack: 'Error: page\n    at https://example.com/app.js:1:1' }), filename: 'https://example.com/app.js' });
    fire({ error: null, message: 'Script error.', filename: '' });
    window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: 'page rejection' }));
    expect(messages).toEqual([]);

    // Ours
    const mine = Object.assign(new TypeError('mine'), { stack: `TypeError: mine\n    at open (${CHROME_BASE}content/toolbar.js:5:6)` });
    fire({ error: mine, filename: `${CHROME_BASE}content/toolbar.js` });
    fire({ error: null, message: 'Uncaught x', filename: `${CHROME_BASE}content/insert.js`, lineno: 3, colno: 4 });
    expect(messages).toEqual([
      { type: 'symbar:error', mechanism: 'onerror', error: { name: 'TypeError', message: 'mine', stack: mine.stack } },
      {
        type: 'symbar:error',
        mechanism: 'onerror',
        error: { name: '', message: 'Uncaught x', stack: `Error\n    at ${CHROME_BASE}content/insert.js:3:4` },
      },
    ]);
  });
});
