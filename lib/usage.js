/**
 * Local usage counts for the anonymous daily ping: how many times the toolbar
 * was opened and how many symbols were typed or copied, per day. Just
 * numbers; never which symbol, what page, or anything typed. Kept in
 * storage.local for the last 8 days plus running totals and the number of
 * days with any use (activeDays, for the rating ask). The background is
 * the only writer (content scripts send { type: 'symbar:count', what }).
 */
export const USAGE_KEY = 'symbar_usage';
export const USAGE_KINDS = ['open', 'shortcut_open', 'insert', 'copy', 'popup_insert'];
const KEEP_DAYS = 8;

/** Local date as YYYY-MM-DD. */
export function isoDay(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function normalizeUsage(raw) {
  const out = { days: {}, totals: {}, activeDays: 0 };
  if (!raw || typeof raw !== 'object') return out;
  for (const kind of USAGE_KINDS) {
    const n = raw.totals?.[kind];
    out.totals[kind] = Number.isFinite(n) && n > 0 ? n : 0;
  }
  if (raw.days && typeof raw.days === 'object') {
    for (const [day, counts] of Object.entries(raw.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !counts || typeof counts !== 'object') continue;
      out.days[day] = {};
      for (const kind of USAGE_KINDS) {
        const n = counts[kind];
        if (Number.isFinite(n) && n > 0) out.days[day][kind] = n;
      }
    }
  }
  // Older data has no activeDays: start from the days it still has.
  const seen = Object.values(out.days).filter((counts) => Object.keys(counts).length > 0).length;
  const stored = Number.isFinite(raw.activeDays) && raw.activeDays > 0 ? Math.floor(raw.activeDays) : 0;
  out.activeDays = Math.max(stored, seen);
  return out;
}

/** The usage after one more `kind` today (pure; drops days older than a week). */
export function addUse(usage, kind, today) {
  const next = normalizeUsage(usage);
  if (!USAGE_KINDS.includes(kind)) return next;
  next.totals[kind] = (next.totals[kind] || 0) + 1;
  if (!next.days[today] || Object.keys(next.days[today]).length === 0) next.activeDays += 1;
  const day = { ...(next.days[today] || {}) };
  day[kind] = (day[kind] || 0) + 1;
  next.days[today] = day;
  const keep = Object.keys(next.days).sort().slice(-KEEP_DAYS);
  next.days = Object.fromEntries(keep.map((d) => [d, next.days[d]]));
  return next;
}

let chain = Promise.resolve();

/** Count one use; resolves with the usage after it. Serialized so quick clicks don't overwrite each other. */
export function recordUse(storage, kind, now = Date.now()) {
  if (!USAGE_KINDS.includes(kind)) return Promise.resolve();
  const run = chain.then(async () => {
    const out = await storage.get(USAGE_KEY);
    const next = addUse(out[USAGE_KEY], kind, isoDay(now));
    await storage.set({ [USAGE_KEY]: next });
    return next;
  });
  chain = run.catch(() => undefined);
  return run;
}

/** Counts for the daily ping: yesterday's, totals, and active days in the last week. */
export function usageSnapshot(usage, now = Date.now()) {
  const u = normalizeUsage(usage);
  const yesterday = isoDay(now - 24 * 60 * 60 * 1000);
  const y = u.days[yesterday] || {};
  const weekAgo = isoDay(now - 7 * 24 * 60 * 60 * 1000);
  const today = isoDay(now);
  const activeDays = Object.entries(u.days).filter(
    ([day, counts]) => day > weekAgo && day < today && Object.keys(counts).length > 0,
  ).length;
  return {
    opens_yesterday: (y.open || 0) + (y.shortcut_open || 0),
    shortcut_opens_yesterday: y.shortcut_open || 0,
    inserts_yesterday: y.insert || 0,
    copies_yesterday: y.copy || 0,
    popup_inserts_yesterday: y.popup_insert || 0,
    active_days_7: activeDays,
    opens_total: u.totals.open + u.totals.shortcut_open,
    inserts_total: u.totals.insert + u.totals.popup_insert,
    copies_total: u.totals.copy,
  };
}
