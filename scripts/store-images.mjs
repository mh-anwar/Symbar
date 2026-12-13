// Builds the store images in store/images/en/ from the real extension UI.
//
//   npm run store:images
//
// Loads dist/chrome into headless Chromium (Playwright's build; branded Chrome
// ignores --load-extension), draws a few plain scenes on one of the
// extension's own pages (so the real panel and quick popup scripts run), takes
// 2x captures, then frames each one with a short caption at 1280×800. Also
// makes the 440×280 small and 1400×560 marquee promo tiles. Nothing leaves the machine.
//
// Chromium: $CHROME, else the newest ~/.cache/ms-playwright/chromium-*.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ext = join(root, 'dist/chrome');
const out = join(root, 'store/images/en');
if (!existsSync(join(ext, 'manifest.json'))) throw new Error('Run `npm run package` first');

// One per image, sentence case, short.
const CAPTIONS = {
  compose: 'Type é, ñ, → and € anywhere',
  search: 'Find any accent by name',
  dark: 'Math, arrows, Greek and money too',
  popup: 'Recent symbols, right by the box',
  settings: 'Add your own symbols and snippets',
  promo: 'Accents and symbols, typed where your cursor is.',
};

// ── Browser ──────────────────────────────────────────────────────────────────
function findChromium() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = join(homedir(), '.cache/ms-playwright');
  const builds = existsSync(base)
    ? readdirSync(base)
        .filter((d) => /^chromium-\d+$/.test(d))
        .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
    : [];
  for (const b of builds) {
    const p = join(base, b, 'chrome-linux64/chrome');
    if (existsSync(p)) return p;
  }
  throw new Error('No Chromium found. Set CHROME=/path/to/chromium.');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9400 + (process.pid % 500);
const profile = mkdtempSync(join(tmpdir(), 'symbar-store-'));
// Pin the fonts so the output doesn't depend on what else is installed: Inter
// for the UI's system-ui, Noto and DejaVu for symbols Inter doesn't have.
for (const dir of ['/usr/share/fonts/opentype/inter', '/usr/share/fonts/truetype/dejavu']) {
  if (!existsSync(dir)) throw new Error(`${dir} missing: install fonts-inter and fonts-dejavu-core`);
}
const fontsConf = join(profile, 'fonts.conf');
const prefer = (family) =>
  `<alias><family>${family}</family><prefer><family>Inter</family><family>Noto Sans</family><family>DejaVu Sans</family></prefer></alias>`;
writeFileSync(
  fontsConf,
  `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>
  <dir>/usr/share/fonts/opentype/inter</dir><dir>/usr/share/fonts/opentype/noto</dir>
  <dir>/usr/share/fonts/truetype/noto</dir><dir>/usr/share/fonts/truetype/dejavu</dir>
  <dir>/usr/share/fonts/truetype/liberation</dir>
  ${prefer('sans-serif')}${prefer('system-ui')}${prefer('Arial')}
  <cachedir>${join(profile, 'fontcache')}</cachedir></fontconfig>`,
);
const proc = spawn(
  findChromium(),
  [
    '--headless=new',
    '--no-sandbox',
    '--hide-scrollbars',
    '--lang=en-US',
    '--font-render-hinting=none',
    '--disable-background-networking',
    '--no-first-run',
    // Usage stats never leave a development install, but make sure.
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    'about:blank',
  ],
  { stdio: 'ignore', env: { ...process.env, TZ: 'UTC', LANG: 'en_US.UTF-8', FONTCONFIG_FILE: fontsConf } },
);
const http = async (path, method = 'GET') => (await fetch(`http://127.0.0.1:${port}${path}`, { method })).json();

async function openTab({ width, height, scale = 2 }) {
  const t = await http('/json/new?about:blank', 'PUT');
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
  let n = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      const { ok, fail } = pending.get(d.id);
      pending.delete(d.id);
      if (d.error) fail(new Error(`${d.error.message} ${d.error.data ?? ''}`));
      else ok(d.result);
    } else if (d.method) listeners.get(d.method)?.(d.params);
  };
  const send = (method, params = {}) =>
    new Promise((ok, fail) => {
      const i = ++n;
      pending.set(i, { ok, fail });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  await send('Page.enable');
  await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  const tab = {
    send,
    async size(w, h, s = scale) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: s, mobile: false });
      await sleep(150);
    },
    async scheme(value) {
      await send('Emulation.setEmulatedMedia', {
        features: [
          { name: 'prefers-color-scheme', value },
          { name: 'prefers-reduced-motion', value: 'reduce' },
        ],
      });
      await sleep(150);
    },
    async go(url, settle = 800) {
      const loaded = new Promise((r) => listeners.set('Page.loadEventFired', r));
      await send('Page.navigate', { url });
      await loaded;
      await sleep(settle);
    },
    async run(expression, settle = 300) {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      await sleep(settle);
      return r.result?.value;
    },
    // A box inside Symbar's closed shadow root (DevTools can see into it).
    async box(hostTag, selector) {
      const { root: doc } = await send('DOM.getDocument', { depth: -1, pierce: true });
      const find = (node) => {
        if (node.localName === hostTag && node.shadowRoots?.length) return node.shadowRoots[0].nodeId;
        for (const c of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) {
          const r = find(c);
          if (r) return r;
        }
        return null;
      };
      const shadow = find(doc);
      if (!shadow) throw new Error(`no ${hostTag}`);
      const { nodeId } = await send('DOM.querySelector', { nodeId: shadow, selector });
      if (!nodeId) throw new Error(`no ${selector} in ${hostTag}`);
      const { model } = await send('DOM.getBoxModel', { nodeId });
      const [x1, y1, , , x3, y3] = model.border;
      return { x: x1, y: y1, width: x3 - x1, height: y3 - y1 };
    },
    async hover(x, y) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await sleep(200);
    },
    async click(x, y) {
      for (const type of ['mousePressed', 'mouseReleased'])
        await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      await sleep(200);
    },
    async type(text) {
      await send('Input.insertText', { text });
      await sleep(250);
    },
    async shot(file, clip) {
      await send('Page.bringToFront');
      await sleep(250);
      const r = await send('Page.captureScreenshot', {
        format: 'png',
        ...(clip ? { clip: { ...clip, scale: 1 } } : {}),
      });
      writeFileSync(file, Buffer.from(r.data, 'base64'));
      return file;
    },
    async html(markup) {
      const { frameTree } = await send('Page.getFrameTree');
      await send('Page.setDocumentContent', { frameId: frameTree.frame.id, html: markup });
      await tab.run('Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())])', 150);
    },
  };
  return tab;
}

// The extension opens welcome.html on install; that tab gives us its ID.
let id;
for (let i = 0; i < 80 && !id; i++) {
  await sleep(250);
  try {
    const t = (await http('/json')).find((x) => x.url.endsWith('/welcome/welcome.html'));
    if (t) id = new URL(t.url).host;
  } catch {
    // not up yet
  }
}
if (!id) throw new Error('extension did not load');
const page = (p) => `chrome-extension://${id}/${p}`;
const raw = mkdtempSync(join(tmpdir(), 'symbar-raw-'));
const rawFile = (name) => join(raw, `${name}.png`);

// ── Scenes ───────────────────────────────────────────────────────────────────
// Drawn on the Settings page (it already loads the panel's scripts), with its
// own content and styles swapped for a plain stand-in website.
const SCENE_CSS = `
  html,body{margin:0;height:100%}
  body{background:#f1f1ef;color:#222;font:15px/1.55 Arial,sans-serif}
  .mail{width:350px;margin:32px 0 0 40px;background:#fff;border:1px solid #dadad6;border-radius:6px}
  .line{padding:10px 16px;border-bottom:1px solid #ececea}
  .line span{color:#777;display:inline-block;width:70px}
  .body{padding:16px;min-height:220px;outline:none}
  form{width:420px;margin:48px 0 0 48px}
  label{display:block;font-size:13px;color:#666;margin:14px 0 4px}
  input{font:15px Arial,sans-serif;width:240px;padding:7px 9px;border:1px solid #c9c9c4;border-radius:5px;background:#fff;color:#222}
  input:focus{outline:2px solid #2b5fc7;outline-offset:-1px}
  @media (prefers-color-scheme: dark){
    body{background:#1b1b1b;color:#ddd}
    .mail{background:#262626;border-color:#383838}
    .line{border-color:#333}
    .line span{color:#999}
  }`;
const MAIL = `<div class="mail">
  <div class="line"><span>To</span>claire.dubois@example.fr</div>
  <div class="line"><span>Subject</span>Merci pour samedi</div>
  <div id="body" class="body" contenteditable="true">Salut Claire,<br><br>Merci encore pour le déjeuner samedi, c'était vraiment sympa. On se voit au café la semaine prochaine ?</div>
</div>`;
const MATHS = `<div class="mail">
  <div class="line"><span>To</span>study-group@example.edu</div>
  <div class="line"><span>Subject</span>Question 4</div>
  <div id="body" class="body" contenteditable="true">I think the answer is x² + 2x − 3 = 0, so x = 1 or x = −3.<br><br>Then the area is 4π cm² ≈ 12.6 cm² → </div>
</div>`;

const scene = (tab, markup) =>
  tab.run(`(() => {
    globalThis.SymbarToolbar?.close();
    for (const el of document.querySelectorAll('link[rel=stylesheet], style')) el.remove();
    const style = document.createElement('style');
    style.textContent = ${JSON.stringify(SCENE_CSS)};
    document.head.append(style);
    document.body.className = '';
    document.body.innerHTML = ${JSON.stringify(markup)};
    document.title = 'Symbar';
  })()`);

// Put the caret at the end of the stand-in message.
const caretAtEnd = (tab) =>
  tab.run(`(() => {
    const el = document.getElementById('body');
    el.focus();
    const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  })()`);

const seed = (tab, sync) =>
  tab.run(`Promise.all([
    chrome.storage.sync.set(${JSON.stringify({
      mode: 'system',
      recently_used: ['ñ', 'è', '—', 'ü', '°', 'ç', '→', 'é'], // oldest first
      cust_btns: ['ñ', '—', '✓', '¯\\_(ツ)_/¯', 'Merci !'],
      popup_enabled: false,
      ...sync,
    })}),
    chrome.storage.local.set({ symbar_shortcut_used: true, symbar_panel_pos: null }),
  ])`);

// Shown a little larger than life (820 → 960) in the window frames.
const tab = await openTab({ width: 820, height: 480 });
await tab.go(page('settings/settings.html'));

// 1. A French email, the panel open on French, hovering é.
await tab.scheme('light');
await seed(tab, { last_category: 'french' });
await scene(tab, MAIL);
await caretAtEnd(tab);
await tab.run(`globalThis.SymbarToolbar.open({ via: 'welcome', shortcut: 'Alt+Shift+S' })`, 500);
let k = await tab.box('symbar-toolbar', '.sym[data-value="é"]');
await tab.hover(k.x + k.width / 2, k.y + k.height / 2);
await tab.shot(rawFile('compose'));

// 2. Searching, just the panel, on a see-through background.
await tab.hover(10, 10);
await tab.run(`document.body.replaceChildren(); document.body.style.background = 'transparent'`);
await tab.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
const search = await tab.box('symbar-toolbar', '.search');
await tab.click(search.x + 40, search.y + search.height / 2);
await tab.type('acute');
let first = await tab.box('symbar-toolbar', '.grid .sym:nth-child(3)');
await tab.hover(first.x + first.width / 2, first.y + first.height / 2);
// Lift it off the bottom edge so its shadow fits in the capture.
let foot = await tab.box('symbar-toolbar', '.foot');
await tab.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: foot.x + 300, y: foot.y + 10, button: 'left', clickCount: 1 });
await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: foot.x + 260, y: foot.y - 30, button: 'left', buttons: 1 });
await tab.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: foot.x + 260, y: foot.y - 30, button: 'left', clickCount: 1 });
await sleep(200);
first = await tab.box('symbar-toolbar', '.grid .sym:nth-child(3)');
await tab.hover(first.x + first.width / 2, first.y + first.height / 2);
const panel = await tab.box('symbar-toolbar', '.panel');
const pad = 32;
await tab.shot(rawFile('search'), {
  x: panel.x - pad,
  y: panel.y - pad,
  width: panel.width + pad * 2,
  height: panel.height + pad * 2,
});

await tab.send('Emulation.setDefaultBackgroundColorOverride', {});

// 3. Dark, a maths message, the Math set.
await tab.scheme('dark');
await seed(tab, { last_category: 'math' });
await scene(tab, MATHS);
await caretAtEnd(tab);
await tab.run(`globalThis.SymbarToolbar.open({ via: 'welcome' })`, 500);
k = await tab.box('symbar-toolbar', '.sym[data-value="π"]');
await tab.hover(k.x + k.width / 2, k.y + k.height / 2);
await tab.shot(rawFile('dark'));

// 4. The quick popup beside a form field.
await tab.scheme('light');
await seed(tab, { popup_enabled: true, popup_source: 'recent', popup_count: 6 });
await scene(
  tab,
  `<form><label for="name">Name</label><input id="name" value="Zoë Müller">
   <label for="city">City</label><input id="city" value="Montr">
   <label for="street">Street</label><input id="street"></form>`,
);
await tab.run(`globalThis.SymbarToolbar?.close()`);
await tab.run(
  `new Promise((ok) => { const s = document.createElement('script'); s.src = '../content/popup.js'; s.onload = ok; document.head.append(s); })`,
);
const city = await tab.run(`(() => { const r = document.getElementById('city').getBoundingClientRect(); return { x: r.right - 4, y: r.top + r.height / 2 }; })()`);
await tab.click(city.x, city.y);
await sleep(600);
const pop = await tab.box('symbar-popup', '.pop');
const formBox = await tab.run(`(() => { const r = document.querySelector('form').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
const left = formBox.x - 32;
const top = formBox.y - 24;
await tab.shot(rawFile('popup'), {
  x: left,
  y: top,
  width: Math.max(pop.x + pop.width, formBox.x + formBox.w) - left + 32,
  height: formBox.h + 48,
});

// 5. Settings: your own symbols, with the finder in use.
await seed(tab, {});
await tab.size(820, 480);
await tab.go(page('settings/settings.html'), 900);
await tab.run(`(() => {
  const f = document.getElementById('finder');
  f.value = 'arrow'; f.dispatchEvent(new Event('input', { bubbles: true }));
  const h = [...document.querySelectorAll('h2')].find((x) => x.textContent.includes('Your own'));
  window.scrollTo(0, h.getBoundingClientRect().top + scrollY - 40);
})()`);
await tab.shot(rawFile('settings'));

// ── Frames ───────────────────────────────────────────────────────────────────
const b64 = (file) => readFileSync(file).toString('base64');
const img = (file) => `data:image/png;base64,${b64(file)}`;
const icon = img(join(root, 'images/icon_128.png'));

const CSS = `
  *{box-sizing:border-box}
  html,body{margin:0}
  body{width:var(--w);height:var(--h);overflow:hidden;position:relative;background:#ecece9;color:#1f1f1e;
    font-family:Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
  h1{font-weight:600;font-size:44px;line-height:1.15;letter-spacing:-.015em;margin:0}
  .name{position:absolute;right:64px;top:62px;display:flex;align-items:center;gap:10px;font-size:17px;font-weight:600;color:#4a4a46}
  .name img{width:26px;height:26px}
  .edge{box-shadow:0 0 0 1px rgba(0,0,0,.09),0 10px 30px rgba(0,0,0,.08)}
`;

// A page in a plain browser window under the caption.
const windowFrame = (shot, caption, address) => `<!doctype html><html><head><style>${CSS}
  body{--w:1280px;--h:800px}
  h1{position:absolute;left:64px;top:56px}
  .win{position:absolute;left:160px;top:150px;width:960px;border-radius:10px;overflow:hidden;background:#fff}
  .bar{height:38px;display:flex;align-items:center;padding:0 14px;background:#e2e2df;border-bottom:1px solid #d2d2ce}
  .url{flex:1;max-width:520px;height:24px;border-radius:6px;background:#f7f7f5;color:#666;font-size:13px;display:flex;align-items:center;padding:0 12px}
  .win img{display:block;width:960px}
</style></head><body>
  <h1>${caption}</h1>
  <div class="win edge"><div class="bar"><span class="url">${address}</span></div><img src="${img(shot)}"></div>
  <div class="name"><img src="${icon}">Symbar</div>
</body></html>`;

// A close-up of the UI, large, with the caption to its left.
const closeUp = (shot, caption, width, framed = true) => `<!doctype html><html><head><style>${CSS}
  body{--w:1280px;--h:800px;display:flex;align-items:center;gap:72px;padding:0 64px}
  h1{flex:1;max-width:440px;text-wrap:balance}
  .shot{width:${width}px;display:block;border-radius:12px}
</style></head><body>
  <h1>${caption}</h1>
  <img class="shot${framed ? ' edge' : ''}" src="${img(shot)}">
  <div class="name"><img src="${icon}">Symbar</div>
</body></html>`;

const promoSmall = (text) => `<!doctype html><html><head><style>${CSS}
  body{--w:440px;--h:280px;padding:40px 36px;display:flex;flex-direction:column;gap:14px}
  .mark{display:flex;align-items:center;gap:14px;font-size:30px;font-weight:600}
  .mark img{width:52px;height:52px}
  p{margin:0;font-size:18px;line-height:1.4;color:#4a4a46;max-width:330px}
  .keys{display:flex;gap:8px;margin-top:auto}
  .keys span{width:44px;height:44px;display:grid;place-items:center;font-size:22px;background:#fff;border:1px solid #d6d6d2;border-radius:7px}
  .keys span.on{border-color:#2b5fc7;background:#dfe7f7}
</style></head><body>
  <div class="mark"><img src="${icon}">Symbar</div>
  <p>${text}</p>
  <div class="keys"><span>é</span><span>ñ</span><span class="on">→</span><span>€</span><span>°</span><span>π</span><span>ü</span></div>
</body></html>`;

// Same as the small tile, scaled up for the 1400×560 marquee.
const promoMarquee = (text) => `<!doctype html><html><head><style>${CSS}
  body{--w:1400px;--h:560px;padding:0 128px;display:flex;flex-direction:column;justify-content:center;gap:28px}
  .mark{display:flex;align-items:center;gap:24px;font-size:64px;font-weight:600;letter-spacing:-.015em}
  .mark img{width:96px;height:96px}
  p{margin:0;font-size:34px;line-height:1.35;color:#4a4a46}
  .keys{display:flex;gap:14px;margin-top:28px}
  .keys span{width:76px;height:76px;display:grid;place-items:center;font-size:38px;background:#fff;border:1px solid #d6d6d2;border-radius:11px}
  .keys span.on{border-color:#2b5fc7;background:#dfe7f7}
</style></head><body>
  <div class="mark"><img src="${icon}">Symbar</div>
  <p>${text}</p>
  <div class="keys"><span>é</span><span>ñ</span><span>ü</span><span>ç</span><span class="on">→</span><span>€</span><span>°</span><span>π</span><span>²</span><span>—</span></div>
</body></html>`;

const SHOTS = [
  ['compose', (c) => windowFrame(rawFile('compose'), c.compose, 'mail.example.com')],
  ['search', (c) => closeUp(rawFile('search'), c.search, 640, false)],
  ['dark', (c) => windowFrame(rawFile('dark'), c.dark, 'mail.example.com')],
  ['popup', (c) => closeUp(rawFile('popup'), c.popup, 620)],
  ['settings', (c) => windowFrame(rawFile('settings'), c.settings, 'Symbar settings')],
];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const framer = await openTab({ width: 1280, height: 800, scale: 1 });
const files = [];
for (const [i, [name, build]] of SHOTS.entries()) {
  const file = `screenshot-${i + 1}-${name}.png`;
  await framer.size(1280, 800, 1);
  await framer.html(build(CAPTIONS));
  await framer.shot(join(out, file));
  files.push({ file, caption: CAPTIONS[name] });
}
await framer.size(440, 280, 1);
await framer.html(promoSmall(CAPTIONS.promo));
await framer.shot(join(out, 'promo-small-440x280.png'));
await framer.size(1400, 560, 1);
await framer.html(promoMarquee(CAPTIONS.promo));
await framer.shot(join(out, 'promo-marquee-1400x560.png'));

writeFileSync(
  join(out, 'manifest.json'),
  JSON.stringify(
    {
      locale: 'en',
      // Upload in this order. Chrome, Edge and Firefox take the same 1280×800 set.
      chrome: {
        screenshots: files.map((s) => s.file),
        smallPromoTile: 'promo-small-440x280.png',
        marqueePromoTile: 'promo-marquee-1400x560.png',
      },
      firefox: { screenshots: files.map((s) => s.file) },
      captions: Object.fromEntries(files.map((s) => [s.file, s.caption])),
    },
    null,
    2,
  ) + '\n',
);
console.log(`store/images/en: ${files.length} screenshots + 2 promo tiles`);

proc.kill();
await sleep(300);
rmSync(profile, { recursive: true, force: true });
if (process.env.KEEP_RAW) console.log('raw captures:', raw);
else rmSync(raw, { recursive: true, force: true });
