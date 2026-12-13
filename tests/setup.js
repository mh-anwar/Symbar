// A small in-memory stand-in for the chrome.* APIs Symbar uses, reset before
// every test.
import { beforeEach } from 'vitest';

function area() {
  let data = {};
  const listeners = [];
  return {
    _listeners: listeners,
    _reset() {
      data = {};
    },
    async get(keys) {
      if (keys === null || keys === undefined) return structuredClone(data);
      const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      const out = {};
      for (const k of list) if (k in data) out[k] = structuredClone(data[k]);
      return out;
    },
    async set(values) {
      for (const [k, v] of Object.entries(values)) data[k] = structuredClone(v);
    },
    async remove(keys) {
      for (const k of typeof keys === 'string' ? [keys] : keys) delete data[k];
    },
  };
}

export function makeChrome() {
  const local = area();
  const sync = area();
  return {
    storage: { local, sync, onChanged: { addListener() {}, removeListener() {} } },
    runtime: {
      id: 'test-id',
      manifest: { version: '2.1.0' },
      getManifest() {
        return { manifest_version: 3, name: 'Symbar', version: this.manifest.version };
      },
      async getPlatformInfo() {
        return { os: 'win' };
      },
      uninstallUrl: null,
      async setUninstallURL(url) {
        this.uninstallUrl = url;
      },
    },
    i18n: { getUILanguage: () => 'en-US' },
    management: { installType: 'normal', async getSelf() { return { installType: this.installType }; } },
    permissions: {
      granted: [],
      async contains(p) {
        return (p.origins || []).every((o) => this.granted.includes(o));
      },
      async getAll() {
        return { origins: [...this.granted], permissions: [] };
      },
    },
  };
}

beforeEach(() => {
  globalThis.chrome = makeChrome();
  delete globalThis.browser;
});
