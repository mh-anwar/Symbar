import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_PROPS,
  TELEMETRY_DISCLOSED_KEY,
  TELEMETRY_KEY,
  buildEvent,
  goodbyeUrl,
  handleTelemetryInstalled,
  isTelemetryEnabled,
  markTelemetryDisclosed,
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

describe('consent', () => {
  it('fresh install: on, but nothing is sent until the switch was shown', async () => {
    await handleTelemetryInstalled('install');
    expect(await isTelemetryEnabled()).toBe(true);
    await maybeSendDailyPing('2026-12-13', async () => ({}));
    expect(fetchMock).not.toHaveBeenCalled();
    await markTelemetryDisclosed();
    await maybeSendDailyPing('2026-12-13', async () => ({ inserts_yesterday: 1 }));
    expect(sent().map((b) => b.event)).toEqual(['extension_installed', 'daily_ping']);
    // once a day
    await maybeSendDailyPing('2026-12-13', async () => ({}));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('switched off: nothing is sent', async () => {
    await handleTelemetryInstalled('install');
    await setTelemetryEnabled(false);
    await maybeSendDailyPing('2026-12-13', async () => ({}));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('unpacked (development) installs never send', async () => {
    chrome.management.installType = 'development';
    await handleTelemetryInstalled('install');
    await markTelemetryDisclosed();
    await maybeSendDailyPing('2026-12-13', async () => ({}));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('updating from 2.0 (which sent nothing) starts on but waits to be shown', async () => {
    await handleTelemetryInstalled('update', '2.0.0');
    expect(await isTelemetryEnabled()).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    const state = (await chrome.storage.local.get(TELEMETRY_KEY))[TELEMETRY_KEY];
    expect(state.installPending).toBeUndefined();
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

  it('includes the install id only when usage stats are on and were shown', async () => {
    await handleTelemetryInstalled('install');
    await updateUninstallUrl();
    expect(chrome.runtime.uninstallUrl).toBe('https://mohammadanwar.dev/extensions/symbar/goodbye?v=2.1.0&b=chrome');
    await chrome.storage.local.set({ [TELEMETRY_DISCLOSED_KEY]: true });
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
