import { describe, expect, it } from 'vitest';
import { MESSAGE_MAX, buildBugReport, checkBugReport } from '../lib/bug-report.js';

const context = {
  distinctId: 'install-1',
  ctx: { version: '2.1.0', browser: 'chrome', browserVersion: 142, os: 'mac', language: 'en' },
  installType: 'normal',
  usageStatsOn: false,
  snapshot: { theme: 'dark', custom_count: 2 },
};

describe('bug reports (same contract as InstaBlocker and StayFocused)', () => {
  it('needs a message, and a real-looking email when one is given', () => {
    expect(checkBugReport({ message: ' hi ', email: '' })).toEqual({ ok: false, error: 'message' });
    expect(checkBugReport({ message: 'Toolbar is blank', email: 'nope' })).toEqual({ ok: false, error: 'email' });
    expect(checkBugReport({ message: 'Toolbar is blank', email: '' }).ok).toBe(true);
    expect(checkBugReport({ message: 'Toolbar is blank', email: ' a@b.co ' }).ok).toBe(true);
  });

  it('builds the bug_report event with the context and no stray fields', () => {
    const body = buildBugReport({ message: '  Toolbar is blank  ', email: '', source: 'options' }, context);
    expect(body.event).toBe('bug_report');
    expect(body.distinct_id).toBe('install-1');
    expect(body.properties).not.toHaveProperty('email');
    expect(body.properties).toMatchObject({
      extension: 'symbar',
      message: 'Toolbar is blank',
      source: 'options',
      version: '2.1.0',
      browser: 'chrome',
      browser_version: 142,
      os: 'mac',
      language: 'en',
      install_type: 'normal',
      usage_stats_on: false,
      theme: 'dark',
      custom_count: 2,
      $process_person_profile: false,
      $geoip_disable: true,
      $lib: 'symbar-extension',
    });
  });

  it('trims the email and caps the message', () => {
    const body = buildBugReport({ message: 'x'.repeat(MESSAGE_MAX + 50), email: ' me@example.com ', source: 'options' }, context);
    expect(body.properties.email).toBe('me@example.com');
    expect(body.properties.message).toHaveLength(MESSAGE_MAX);
  });
});
