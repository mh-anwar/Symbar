import fs from 'node:fs';
import path from 'node:path';

const file = (f) => path.join(import.meta.dirname, '..', f);
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(fs.readFileSync(file('manifest.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(file('package.json'), 'utf8'));

describe('manifest', () => {
  it('asks for no site access up front', () => {
    expect(manifest.permissions).toEqual(['activeTab', 'scripting', 'storage', 'alarms']);
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.content_scripts).toBeUndefined();
    expect(manifest.web_accessible_resources).toBeUndefined();
    // Only the opt-in quick popup asks for this, at the moment it's turned on.
    expect(manifest.optional_host_permissions).toEqual(['<all_urls>']);
  });

  it('has a keyboard shortcut', () => {
    expect(manifest.commands['toggle-toolbar'].suggested_key.default).toBe('Alt+Shift+S');
  });

  it('works in Firefox: gecko id, background scripts, optional data collection', () => {
    expect(manifest.browser_specific_settings.gecko.id).toBe('symbar@mohammadanwar.com');
    expect(manifest.background.scripts).toEqual([manifest.background.service_worker]);
    expect(manifest.browser_specific_settings.gecko.data_collection_permissions).toEqual({
      required: ['none'],
      optional: ['technicalAndInteraction'],
    });
  });

  it('every file it points at exists, and the versions agree', () => {
    expect(manifest.version).toBe(pkg.version);
    const files = [manifest.background.service_worker, manifest.options_page, ...Object.values(manifest.icons)];
    for (const f of files) expect(fs.existsSync(file(f))).toBe(true);
  });

  it('the scripts the background injects exist', () => {
    const bg = fs.readFileSync(file('background.js'), 'utf8');
    const popup = fs.readFileSync(file('lib/quick-popup.js'), 'utf8');
    const files = [...(bg + popup).matchAll(/'(content\/[\w-]+\.js)'/g)].map((m) => m[1]);
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) expect(fs.existsSync(file(f))).toBe(true);
  });
});
