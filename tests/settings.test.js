import { describe, expect, it } from 'vitest';
import { DEFAULTS, missingDefaults } from '../lib/settings.js';
import { addUse, normalizeUsage } from '../lib/usage.js';

describe('install defaults', () => {
  it('a fresh profile gets every default', () => {
    expect(missingDefaults({})).toEqual(DEFAULTS);
  });

  it('a reinstall with sync keeps what is already there (2.0 wiped custom symbols)', () => {
    const stored = { cust_btns: ['ñ', 'my sign-off'], recently_used: ['é'], mode: 'light' };
    const missing = missingDefaults(stored);
    expect(missing).not.toHaveProperty('cust_btns');
    expect(missing).not.toHaveProperty('recently_used');
    expect(missing).not.toHaveProperty('mode');
    expect(missing.popup_count).toBe(10);
  });
});

describe('usage counts', () => {
  it('counts known kinds only and keeps about a week', () => {
    let u;
    for (let d = 1; d <= 12; d++) u = addUse(u, 'insert', `2026-12-${String(d).padStart(2, '0')}`);
    u = addUse(u, 'symbol:é', '2026-12-12');
    expect(Object.keys(u.days)).toHaveLength(8);
    expect(u.totals.insert).toBe(12);
    expect(JSON.stringify(u)).not.toContain('é');
  });

  it('ignores junk in storage', () => {
    expect(normalizeUsage({ days: { nope: { insert: 1 }, '2026-12-01': { insert: -3, copy: 'x' } }, totals: { insert: 'a' } })).toEqual({
      days: { '2026-12-01': {} },
      totals: { open: 0, shortcut_open: 0, insert: 0, copy: 0, popup_insert: 0 },
      activeDays: 0,
    });
  });
});
