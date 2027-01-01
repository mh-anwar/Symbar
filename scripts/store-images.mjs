// Builds the store images in store/images/en/ from the real extension UI.
//
//   npm run store:images
//
// Loads dist/chrome into headless Chromium (Playwright's build; branded Chrome
// ignores --load-extension) and draws one plain page per picture on one of the
// extension's own pages, so the real panel and quick popup scripts run on it.
// The line is text on that page, set as large as it goes, and the panel is open
// over it: what you see is what a 1280x800 window shows at 160%. Also makes the
// 440x280 small and 1400x560 marquee promo tiles and Edge's 300x300 logo.
// Nothing leaves the machine.
//
// Chromium: $CHROME, else the newest ~/.cache/ms-playwright/chromium-*.
// Fonts: store/fonts/, and DejaVu Sans from the system for the rarer symbols.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ext = join(root, 'dist/chrome');
const out = join(root, 'store/images/en');
if (!existsSync(join(ext, 'manifest.json'))) throw new Error('Run `npm run package` first');

// One per image, in the order a stranger needs them. Sentence case, short.
const CAPTIONS = {
  type: 'Type é, ñ, → or € on any site',
  search: 'Find any accent by name',
  sets: 'Math, arrows, Greek and money too',
  recent: 'Recent symbols, right by the box',
  own: 'Add your own symbols and words',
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
const profile = mkdtempSync(join(tmpdir(), 'symbar-store-'));
// Pin the fonts so the output doesn't depend on what else is installed: Inter
// for the UI's system-ui, IBM Plex Sans for the large type, and DejaVu for the
// symbols those two don't have.
const [dejaVu, dejaVuFile] = execFileSync('fc-match', ['-f', '%{family}\n%{file}', 'DejaVu Sans'], { encoding: 'utf8' }).split('\n');
if (!dejaVu.startsWith('DejaVu Sans')) throw new Error('DejaVu Sans missing: install it (fonts-dejavu-core, dejavu_fonts)');
const fontsConf = join(profile, 'fonts.conf');
const prefer = (family) =>
  `<match target="pattern"><test name="family"><string>${family}</string></test><edit name="family" mode="prepend_first" binding="strong"><string>Inter</string></edit></match>`;
writeFileSync(
  fontsConf,
  `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>
  <dir>${join(root, 'store/fonts')}</dir><dir>${dirname(dejaVuFile)}</dir>
  ${['system-ui', 'sans', 'sans-serif'].map(prefer).join('')}
  <cachedir>${join(profile, 'fontcache')}</cachedir></fontconfig>`,
);
const proc = spawn(
  findChromium(),
  [
    '--headless=new',
    '--hide-scrollbars',
    '--lang=en-US',
    '--font-render-hinting=none',
    '--disable-background-networking',
    '--no-first-run',
    // Usage stats never leave a development install, but make sure.
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    'about:blank',
  ],
  { stdio: 'ignore', env: { ...process.env, TZ: 'UTC', LANG: 'en_US.UTF-8', FONTCONFIG_FILE: fontsConf } },
);
process.on('exit', () => proc.kill()); // also when a picture fails
// Chromium picks a free port and writes it here.
let port;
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
for (let i = 0; i < 160 && !id; i++) {
  await sleep(250);
  try {
    port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    const t = (await http('/json')).find((x) => x.url.endsWith('/welcome/welcome.html'));
    if (t) id = new URL(t.url).host;
  } catch {
    // not up yet
  }
}
if (!id) throw new Error('extension did not load');
const page = (p) => `chrome-extension://${id}/${p}`;
// ── Scenes ───────────────────────────────────────────────────────────────────
// Drawn on the Settings page (it already loads the panel's scripts), with its
// own content and styles swapped out. Sizes are CSS px of a window zoomed to
// 1280 / its width.
const OUT = [1280, 800];
const BLUE = '#336bef'; // the icon's two colours
const YELLOW = '#ffff00';
const NIGHT = '#0c1838';
const BASE = `
  *{box-sizing:border-box}
  html,body{margin:0;height:100%;overflow:hidden}
  body{position:relative;font:700 60px/1.06 'IBM Plex Sans','DejaVu Sans',sans-serif;letter-spacing:-.03em}
  body>*{position:absolute;margin:0;white-space:nowrap}
  b{font-weight:inherit}`;

async function scene(tab, { width, height, css, html, scheme = 'light', sync, pos }) {
  await tab.scheme(scheme);
  await tab.size(width, height, OUT[0] / width);
  await tab.run(`Promise.all([
    chrome.storage.sync.set(${JSON.stringify({
      mode: 'system',
      recently_used: ['ñ', 'è', '—', 'ü', '°', 'ç', '→', 'é'], // oldest first
      cust_btns: ['ñ', '—', '✓', '½', 'Merci !', 'Best, Ana'],
      popup_enabled: false,
      ...sync,
    })}),
    chrome.storage.local.set({ symbar_shortcut_used: true, symbar_panel_pos: ${JSON.stringify(pos ?? null)} }),
  ])`);
  await tab.run(`(() => {
    globalThis.SymbarToolbar?.close();
    for (const el of document.querySelectorAll('link[rel=stylesheet], style')) el.remove();
    const style = document.createElement('style');
    style.textContent = ${JSON.stringify(BASE + css)};
    document.head.append(style);
    document.body.className = '';
    document.body.innerHTML = ${JSON.stringify(html)};
  })()`);
}

/** Opens the panel with the caret at the end of #text, and points at `symbol`. */
async function panel(tab, symbol) {
  await tab.run(`(() => {
    const el = document.getElementById('text');
    if (!el) return;
    el.focus();
    const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  })()`);
  await tab.run(`globalThis.SymbarToolbar.open({ via: 'welcome', shortcut: 'Alt+Shift+S' })`, 500);
  if (!symbol) return;
  const k = await tab.box('symbar-toolbar', `.sym[data-value="${symbol}"]`);
  await tab.hover(k.x + k.width / 2, k.y + k.height / 2);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const files = [];
const save = async (tab, name) => {
  const file = `screenshot-${files.length + 1}-${name}.png`;
  await tab.shot(join(out, file));
  files.push({ file, caption: CAPTIONS[name] });
};
/** The symbols in a line, in the second colour. */
const marked = (line) => line.replace(/[éñ→€]/g, '<b>$&</b>');

const tab = await openTab({ width: 800, height: 500, scale: 1.6 });
await tab.go(page('settings/settings.html'));

// 1. The line itself, in a text box, with the panel that typed its symbols.
await scene(tab, {
  width: 800,
  height: 500,
  css: `body{background:${BLUE};color:#fff} #text{left:32px;top:14px;width:760px;outline:none;font-size:98px;line-height:1.1} #text b{color:${YELLOW}}`,
  html: `<div id="text" contenteditable="true" spellcheck="false">${marked(CAPTIONS.type).replace(' or', '<br>or').replace(' any', '<br>any')}</div>`,
  sync: { last_category: 'french' },
  pos: { right: 16, bottom: 16 },
});
await panel(tab, 'é');
await save(tab, 'type');

// 2. A name in the search box, and the letter it finds.
await scene(tab, {
  width: 800,
  height: 500,
  css: `body{background:${YELLOW};color:${NIGHT}} p{left:30px;top:20px;font-size:62px} i{left:14px;top:48px;font-style:normal;font-size:540px;line-height:1;color:${BLUE}}`,
  html: `<i>é</i><p>${CAPTIONS.search}</p>`,
  sync: { last_category: 'french' },
  pos: { right: 30, bottom: 30 },
});
await panel(tab);
const search = await tab.box('symbar-toolbar', '.search');
await tab.click(search.x + 40, search.y + search.height / 2);
await tab.type('e acute');
const found = await tab.box('symbar-toolbar', '.grid .sym');
await tab.hover(found.x + found.width / 2, found.y + found.height / 2);
await save(tab, 'search');

// 3. One of each of the other sets, next to the panel in its dark theme.
await scene(tab, {
  width: 800,
  height: 500,
  scheme: 'dark',
  css: `body{background:${NIGHT};color:#fff} p{left:30px;top:20px;font-size:47px} div{left:428px;top:84px;width:360px;display:grid;grid-template-columns:1fr 1fr;justify-items:center;font-size:214px;line-height:.94;color:${YELLOW}}`,
  html: `<p>${CAPTIONS.sets}</p><div><span>≠</span><span>→</span><span>Ω</span><span>€</span></div>`,
  sync: { last_category: 'math' },
  pos: { right: 398, bottom: 36 },
});
await panel(tab, '≠');
await save(tab, 'sets');

// 4. The quick popup beside a text box.
await scene(tab, {
  width: 480,
  height: 300,
  css: `body{background:#fff;color:${BLUE}} p{left:22px;top:14px;font-size:54px;white-space:normal;width:430px}
    input{left:22px;top:192px;width:190px;height:56px;padding:0 12px;font:700 38px 'IBM Plex Sans';letter-spacing:-.02em;color:${NIGHT};background:#fff;border:3px solid ${BLUE};border-radius:0;outline:none}`,
  html: `<p>${CAPTIONS.recent}</p><input id="city" value="Montr" spellcheck="false">`,
  sync: { popup_enabled: true, popup_source: 'recent', popup_count: 5 },
});
await tab.run(
  `new Promise((ok) => { const s = document.createElement('script'); s.src = '../content/popup.js'; s.onload = ok; document.head.append(s); })`,
);
await tab.click(196, 220);
await sleep(600);
await tab.box('symbar-popup', '.pop');
await save(tab, 'recent');

// 5. Settings: your own symbols.
await tab.size(640, 900, 3);
await tab.scheme('light');
await tab.go(page('settings/settings.html'), 900);
await tab.run(`(() => {
  const f = document.getElementById('finder');
  f.value = 'arrow'; f.dispatchEvent(new Event('input', { bubbles: true }));
  f.blur();
})()`);
const own = await tab.run(`(() => {
  const r = [...document.querySelectorAll('h2')].find((x) => x.textContent.includes('Your own')).closest('section').getBoundingClientRect();
  return { x: r.x - 24, y: r.y + scrollY + 2, width: r.width + 48, height: r.height };
})()`);
const ownShot = join(profile, 'own.png');
await tab.shot(ownShot, own);

// ── Posters ──────────────────────────────────────────────────────────────────
const img = (file) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;
const icon = img(join(root, 'images/icon_128.png'));
const poster = async (file, width, height, css, html) => {
  await tab.size(width, height, 1);
  await tab.html(`<!doctype html><html><head><style>${BASE}${css}</style></head><body>${html}</body></html>`);
  await tab.shot(join(out, file));
};

await tab.go('about:blank', 100);
await poster(
  'screenshot-5-own.png',
  ...OUT,
  `body{background:${BLUE};color:${YELLOW}} p{left:0;width:1280px;text-align:center;bottom:36px;font-size:80px} div{left:150px;top:0;padding-top:22px;background:#fbfbf9} img{display:block;width:980px}`,
  `<div><img src="${img(ownShot)}"></div><p>${CAPTIONS.own}</p>`,
);
files.push({ file: 'screenshot-5-own.png', caption: CAPTIONS.own });

// The name, the icon and a row of symbols that doesn't end.
await poster(
  'promo-small-440x280.png',
  440,
  280,
  `body{background:${YELLOW};color:${NIGHT}} div{left:12px;top:-8px;font-size:178px;line-height:1;color:${BLUE};letter-spacing:-.01em}
   img{left:20px;bottom:18px;width:88px;height:88px} p{left:124px;bottom:22px;font-size:84px;line-height:84px}`,
  `<div>éñ→€</div><img src="${icon}"><p>Symbar</p>`,
);
await poster(
  'promo-marquee-1400x560.png',
  1400,
  560,
  `body{background:${YELLOW};color:${NIGHT}} div{left:36px;top:-14px;font-size:366px;line-height:1;color:${BLUE};letter-spacing:-.01em}
   img{left:56px;bottom:40px;width:160px;height:160px} p{left:246px;bottom:44px;font-size:172px;line-height:150px}`,
  `<div>éñ→€π½</div><img src="${icon}"><p>Symbar</p>`,
);

// Edge's logo. The icon's largest file is 128px and has two flat colours:
// enlarge it, then put the edges back between those two.
await tab.size(300, 300, 1);
const logo = await tab.run(`(async () => {
  const img = Object.assign(new Image(), { src: ${JSON.stringify(icon)} });
  await img.decode();
  const big = new OffscreenCanvas(1200, 1200);
  const c = big.getContext('2d');
  c.imageSmoothingQuality = 'high';
  c.drawImage(img, 0, 0, 1200, 1200);
  const d = c.getImageData(0, 0, 1200, 1200);
  const edge = (v) => Math.min(1, Math.max(0, (v - 0.5) * 5 + 0.5));
  for (let i = 0; i < d.data.length; i += 4) {
    const t = edge((d.data[i] - 51) / 204); // red: 51 in the blue, 255 in the yellow
    [[51, 255], [107, 255], [239, 0]].forEach(([a, b], k) => (d.data[i + k] = a + (b - a) * t));
    d.data[i + 3] = 255 * edge(d.data[i + 3] / 255);
  }
  c.putImageData(d, 0, 0);
  const small = Object.assign(document.createElement('canvas'), { width: 300, height: 300 });
  const s = small.getContext('2d');
  s.imageSmoothingQuality = 'high';
  s.drawImage(big, 0, 0, 300, 300);
  return small.toDataURL('image/png').split(',')[1];
})()`);
writeFileSync(join(out, 'edge-logo-300x300.png'), Buffer.from(logo, 'base64'));

writeFileSync(
  join(out, 'manifest.json'),
  JSON.stringify(
    {
      locale: 'en',
      // Upload in this order. Chrome, Edge and Firefox take the same 1280×800 set.
      screenshots: files.map((s) => s.file),
      chromeAndEdge: {
        smallPromoTile: 'promo-small-440x280.png',
        marqueePromoTile: 'promo-marquee-1400x560.png',
      },
      edgeLogo: 'edge-logo-300x300.png',
      captions: Object.fromEntries(files.map((s) => [s.file, s.caption])),
    },
    null,
    2,
  ) + '\n',
);
console.log(`store/images/en: ${files.length} screenshots, 2 promo tiles, Edge logo`);

proc.kill();
await sleep(300);
rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
