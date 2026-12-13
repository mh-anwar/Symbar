import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_PROPS,
  TELEMETRY_KEY,
  buildEvent,
  goodbyeUrl,
  handleTelemetryInstalled,
  isTelemetryEnabled,
  maybeSendDailyPing,
  setTelemetryEnabled,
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
