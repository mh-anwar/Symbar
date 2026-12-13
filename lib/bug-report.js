// In-app bug reports, sent to the same PostHog project as the usage stats
// (lib/telemetry.js) as a `bug_report` event. Same contract as InstaBlocker's
// and StayFocused's lib/bug-report.ts.
//
// Sent only when the user presses Send, whatever the usage stats switch says:
// the message, an optional email for a reply, and the context that makes a
// report useful (version, browser, OS, language, theme, whether the quick
// popup is on, how many custom symbols there are). Never the symbols, custom
// text, or anything from the pages you visit. Posted from the Settings page.

import { settingsSnapshot } from './settings.js';
import { POSTHOG_HOST, POSTHOG_KEY } from './telemetry-config.js';
import { isTelemetryEnabled, pingContext, telemetryInstallId } from './telemetry.js';

const api = () => globalThis.browser ?? globalThis.chrome;

export const BUG_DRAFT_KEY = 'symbar_bug_draft';
export const MESSAGE_MIN = 5;
export const MESSAGE_MAX = 2000;
export const EMAIL_MAX = 254;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Whether the form can be sent as typed: { ok: true } or { ok: false, error: 'message' | 'email' }. */
export function checkBugReport(input) {
  if (String(input.message ?? '').trim().length < MESSAGE_MIN) return { ok: false, error: 'message' };
  const email = String(input.email ?? '').trim();
  if (email && (email.length > EMAIL_MAX || !EMAIL.test(email))) {
    return { ok: false, error: 'email' };
  }
  return { ok: true };
}

/** The PostHog capture body for a report. Call checkBugReport first. */
export function buildBugReport(input, context) {
  const email = String(input.email ?? '').trim();
  return {
    api_key: POSTHOG_KEY,
    event: 'bug_report',
    distinct_id: context.distinctId,
    timestamp: new Date().toISOString(),
    properties: {
      ...context.snapshot,
      extension: 'symbar',
      message: String(input.message).trim().slice(0, MESSAGE_MAX),
      ...(email ? { email } : {}),
      source: input.source,
      version: context.ctx.version,
      browser: context.ctx.browser,
      browser_version: context.ctx.browserVersion,
      os: context.ctx.os,
      language: context.ctx.language,
      install_type: context.installType,
      usage_stats_on: context.usageStatsOn,
      $process_person_profile: false,
      $geoip_disable: true,
      $lib: 'symbar-extension',
    },
  };
}

function newId() {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

async function installType() {
  try {
    return (await api().management.getSelf()).installType ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

async function gatherContext() {
  const [id, ctx, type, usageStatsOn, settings] = await Promise.all([
    telemetryInstallId().catch(() => null),
    pingContext(),
    installType(),
    isTelemetryEnabled().catch(() => false),
    api()
      .storage.sync.get(null)
      .catch(() => null),
  ]);
  return {
    distinctId: id ?? newId(),
    ctx,
    installType: type,
    usageStatsOn,
    snapshot: settings ? settingsSnapshot(settings) : {},
  };
}

/** Send a report. Resolves true once PostHog accepted it. */
export async function sendBugReport(input) {
  if (!POSTHOG_KEY || !checkBugReport(input).ok) return false;
  try {
    const body = buildBugReport(input, await gatherContext());
    const res = await fetch(`${POSTHOG_HOST}/i/v0/e/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Draft, kept while typing so closing the tab doesn't lose it.

export async function readBugDraft() {
  try {
    const raw = (await api().storage.local.get(BUG_DRAFT_KEY))[BUG_DRAFT_KEY];
    return {
      message: typeof raw?.message === 'string' ? raw.message : '',
      email: typeof raw?.email === 'string' ? raw.email : '',
    };
  } catch {
    return { message: '', email: '' };
  }
}

export async function saveBugDraft(draft) {
  if (!draft.message && !draft.email) {
    await api().storage.local.remove(BUG_DRAFT_KEY);
    return;
  }
  await api().storage.local.set({
    [BUG_DRAFT_KEY]: {
      message: draft.message.slice(0, MESSAGE_MAX),
      email: draft.email.slice(0, EMAIL_MAX),
    },
  });
}
