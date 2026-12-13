/**
 * The "Is Symbar helping?" line in the panel. Asked once Symbar has been used
 * on a few days and has typed a few symbols; closing it snoozes it for two
 * weeks, and it stops for good after an answer or a second close. Chrome and
 * Edge only for now: there's no Firefox Add-ons listing yet. Same idea as
 * StayFocused's lib/rate-nudge.ts. The background is the only caller (the
 * panel asks it with 'symbar:rate-check' and answers with 'symbar:rate').
 */
import { USAGE_KEY, normalizeUsage } from './usage.js';
import { isFirefox } from './telemetry.js';

/** storage.local: { done, snoozes, snoozedUntil } */
export const RATE_ASK_KEY = 'symbar_rate_ask';
export const RATE_MIN_DAYS = 3;
export const RATE_MIN_INSERTS = 15;
export const RATE_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;
/** After this many closes we stop asking. */
export const RATE_MAX_SNOOZES = 2;
export const RATE_ANSWERS = ['yes', 'no', 'later'];

export const REVIEW_URL = 'https://chromewebstore.google.com/detail/symbar/hljljfcdpdhjnclioogdnekngnnfhnnk/reviews';
/** "Not really" goes to the bug report form in Settings. */
export const BUG_FORM_PATH = 'settings/settings.html#bug';

export function normalizeRateAsk(raw) {
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  if (!raw || typeof raw !== 'object') return { done: false, snoozes: 0, snoozedUntil: 0 };
  return { done: raw.done === true, snoozes: num(raw.snoozes), snoozedUntil: num(raw.snoozedUntil) };
}

export function shouldShowRateAsk(usage, state, now) {
  if (state.done || now < state.snoozedUntil) return false;
  const u = normalizeUsage(usage);
  return u.activeDays >= RATE_MIN_DAYS && u.totals.insert + u.totals.popup_insert >= RATE_MIN_INSERTS;
}

/** Whether the panel should show the line now. */
export async function rateAskDue(storage, now = Date.now()) {
  if (isFirefox()) return false;
  const out = await storage.get([USAGE_KEY, RATE_ASK_KEY]);
  return shouldShowRateAsk(out[USAGE_KEY], normalizeRateAsk(out[RATE_ASK_KEY]), now);
}

/**
 * Save an answer ('yes', 'no', or 'later' for the close button). Returns the
 * page to open: the store's reviews for yes, the bug form path for no.
 */
export async function answerRateAsk(storage, answer, now = Date.now()) {
  if (isFirefox() || !RATE_ANSWERS.includes(answer)) return null;
  const state = normalizeRateAsk((await storage.get(RATE_ASK_KEY))[RATE_ASK_KEY]);
  let next;
  if (answer === 'later') {
    const snoozes = state.snoozes + 1;
    next = { done: snoozes >= RATE_MAX_SNOOZES, snoozes, snoozedUntil: now + RATE_SNOOZE_MS };
  } else {
    next = { ...state, done: true };
  }
  await storage.set({ [RATE_ASK_KEY]: next });
  if (answer === 'yes') return REVIEW_URL;
  if (answer === 'no') return BUG_FORM_PATH;
  return null;
}

/** The owner's other extensions, in the store for this browser (Settings). */
export function otherExtensions(firefox) {
  return [
    {
      name: 'StayFocused',
      about: 'block distracting sites',
      href: firefox
        ? 'https://addons.mozilla.org/firefox/addon/stayfocused/'
        : 'https://chromewebstore.google.com/detail/stayfocused/ljehhianbddgejipjeapkgpedgcblaec',
    },
    {
      name: 'InstaBlocker',
      about: 'hide Instagram Reels',
      href: firefox
        ? 'https://addons.mozilla.org/firefox/addon/instablock/'
        : 'https://chromewebstore.google.com/detail/instablocker/hdpncmeafjdhdakcmhgfekddpnkehpdg',
    },
    {
      name: 'Custom New Tab',
      about: 'your own new tab page',
      href: firefox
        ? 'https://addons.mozilla.org/firefox/addon/customize-new-tab/'
        : 'https://chromewebstore.google.com/detail/custom-new-tab/gkkhlojhkcjkbppegmljiaiiogonlikf',
    },
  ];
}
