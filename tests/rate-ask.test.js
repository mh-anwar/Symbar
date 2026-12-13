import { describe, expect, it } from 'vitest';
import { USAGE_KEY, addUse } from '../lib/usage.js';
import {
  RATE_ASK_KEY,
  RATE_SNOOZE_MS,
  REVIEW_URL,
  answerRateAsk,
  otherExtensions,
  rateAskDue,
} from '../lib/rate-ask.js';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date(2026, 11, 13, 12).getTime();

/** `inserts` symbols typed, spread over `days` days ending on the 12th. */
function usage(days, inserts) {
  let u;
  for (let i = 0; i < inserts; i++) u = addUse(u, 'insert', `2026-12-${String(12 - (i % days)).padStart(2, '0')}`);
  return u;
}

const local = () => chrome.storage.local;

describe('active days', () => {
  it('counts each day once, however many uses', () => {
    let u;
    u = addUse(u, 'open', '2026-12-10');
    u = addUse(u, 'insert', '2026-12-10');
    u = addUse(u, 'insert', '2026-12-11');
    u = addUse(u, 'copy', '2026-12-11');
    expect(u.activeDays).toBe(2);
  });

  it('keeps counting past the week of daily counts', () => {
    let u;
    for (let d = 1; d <= 12; d++) u = addUse(u, 'open', `2026-12-${String(d).padStart(2, '0')}`);
    expect(Object.keys(u.days)).toHaveLength(8);
    expect(u.activeDays).toBe(12);
  });

  it('data from before the count starts from the days it has', () => {
    const old = { days: { '2026-12-10': { insert: 2 }, '2026-12-11': { open: 1 } }, totals: { insert: 2, open: 1 } };
    expect(addUse(old, 'insert', '2026-12-11').activeDays).toBe(2);
    expect(addUse(old, 'insert', '2026-12-12').activeDays).toBe(3);
  });
});

describe('rating ask', () => {
  it('waits for 3 active days and 15 symbols typed', async () => {
    await local().set({ [USAGE_KEY]: usage(2, 30) });
    expect(await rateAskDue(local(), now)).toBe(false);
    await local().set({ [USAGE_KEY]: usage(3, 14) });
    expect(await rateAskDue(local(), now)).toBe(false);
    await local().set({ [USAGE_KEY]: usage(3, 15) });
    expect(await rateAskDue(local(), now)).toBe(true);
  });

  it('counts quick popup inserts, not copies', async () => {
    let u = usage(3, 10);
    for (let i = 0; i < 5; i++) u = addUse(u, 'copy', '2026-12-12');
    await local().set({ [USAGE_KEY]: u });
    expect(await rateAskDue(local(), now)).toBe(false);
    for (let i = 0; i < 5; i++) u = addUse(u, 'popup_insert', '2026-12-12');
    await local().set({ [USAGE_KEY]: u });
    expect(await rateAskDue(local(), now)).toBe(true);
  });

  it('never asks in Firefox (no listing yet)', async () => {
    chrome.runtime.getBrowserInfo = async () => ({ name: 'Firefox' });
    await local().set({ [USAGE_KEY]: usage(5, 50) });
    expect(await rateAskDue(local(), now)).toBe(false);
    expect(await answerRateAsk(local(), 'yes', now)).toBe(null);
    expect((await local().get(RATE_ASK_KEY))[RATE_ASK_KEY]).toBeUndefined();
  });

  it('closing it snoozes 14 days, and a second close stops it', async () => {
    await local().set({ [USAGE_KEY]: usage(5, 50) });
    expect(await answerRateAsk(local(), 'later', now)).toBe(null);
    expect(await rateAskDue(local(), now + RATE_SNOOZE_MS - 1)).toBe(false);
    expect(await rateAskDue(local(), now + RATE_SNOOZE_MS)).toBe(true);
    await answerRateAsk(local(), 'later', now + 15 * DAY);
    expect(await rateAskDue(local(), now + 100 * DAY)).toBe(false);
  });

  it('Yes opens the reviews and stops it', async () => {
    await local().set({ [USAGE_KEY]: usage(5, 50) });
    expect(await answerRateAsk(local(), 'yes', now)).toBe(REVIEW_URL);
    expect(REVIEW_URL).toBe('https://chromewebstore.google.com/detail/symbar/hljljfcdpdhjnclioogdnekngnnfhnnk/reviews');
    expect(await rateAskDue(local(), now + 100 * DAY)).toBe(false);
  });

  it('Not really opens the bug form and stops it', async () => {
    await local().set({ [USAGE_KEY]: usage(5, 50) });
    expect(await answerRateAsk(local(), 'no', now)).toBe('settings/settings.html#bug');
    expect(await rateAskDue(local(), now + 100 * DAY)).toBe(false);
  });

  it('ignores unknown answers and junk in storage', async () => {
    await local().set({ [USAGE_KEY]: usage(5, 50), [RATE_ASK_KEY]: { done: 'yes', snoozedUntil: 'soon' } });
    expect(await answerRateAsk(local(), 'maybe', now)).toBe(null);
    expect(await rateAskDue(local(), now)).toBe(true);
  });
});

describe('other extensions', () => {
  it('links the store for this browser', () => {
    expect(otherExtensions(false).map((e) => e.href)).toEqual([
      'https://chromewebstore.google.com/detail/stayfocused/ljehhianbddgejipjeapkgpedgcblaec',
      'https://chromewebstore.google.com/detail/instablocker/hdpncmeafjdhdakcmhgfekddpnkehpdg',
      'https://chromewebstore.google.com/detail/custom-new-tab/gkkhlojhkcjkbppegmljiaiiogonlikf',
    ]);
    expect(otherExtensions(true).map((e) => e.href)).toEqual([
      'https://addons.mozilla.org/firefox/addon/stayfocused/',
      'https://addons.mozilla.org/firefox/addon/instablock/',
      'https://addons.mozilla.org/firefox/addon/customize-new-tab/',
    ]);
  });
});
