// Build the store zips: dist/symbar-<version>-chrome.zip (Chrome and Edge)
// and dist/symbar-<version>-firefox.zip. No bundling: the files are copied
// as they are, and each zip gets a manifest trimmed for its browser. The repo
// manifest keeps both background keys so the folder loads unpacked in either.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.join(root, 'dist');
const FILES = ['manifest.json', 'background.js', 'LICENSE', 'content', 'lib', 'settings', 'welcome', 'images'];

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (pkg.version !== manifest.version) {
  throw new Error(`package.json ${pkg.version} and manifest.json ${manifest.version} disagree`);
}
const version = manifest.version;

function chromeManifest(m) {
  const out = structuredClone(m);
  delete out.browser_specific_settings;
  out.background = { service_worker: m.background.service_worker, type: m.background.type };
  return out;
}

function firefoxManifest(m) {
  const out = structuredClone(m);
  delete out.offline_enabled; // Chrome-only key
  out.background = { scripts: m.background.scripts, type: m.background.type };
  return out;
}

fs.rmSync(dist, { recursive: true, force: true });
for (const [name, transform] of [
  ['chrome', chromeManifest],
  ['firefox', firefoxManifest],
]) {
  const dir = path.join(dist, name);
  for (const f of FILES) fs.cpSync(path.join(root, f), path.join(dir, f), { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), `${JSON.stringify(transform(manifest), null, 2)}\n`);
  const zip = path.join(dist, `symbar-${version}-${name}.zip`);
  execFileSync('zip', ['-qrX', zip, '.'], { cwd: dir });
  console.log(path.relative(root, zip));
}
