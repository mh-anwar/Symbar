<img src="images/icon_128.png" width="64" alt="">

# Symbar

A browser extension for typing accents and symbols on any website: é, ñ, ü, ç,
°, →, €, π, ², — and a few hundred more. Click the icon (or press
Alt+Shift+S), pick a symbol, and it's typed where your cursor is.

- [Chrome Web Store](https://chromewebstore.google.com/detail/symbar/hljljfcdpdhjnclioogdnekngnnfhnnk):
  2.0.0 is live, 2.1.0 is in review.
- Website: [mohammadanwar.dev/extensions/symbar](https://mohammadanwar.dev/extensions/symbar)
- Privacy policy: [mohammadanwar.dev/extensions/symbar/privacy](https://mohammadanwar.dev/extensions/symbar/privacy)

## What it does

- A small panel in the corner of the page (drag it anywhere) with sets for
  French, Spanish, German, Portuguese, Italian and more accents, math, super/subscript, Greek, arrows,
  currency and punctuation.
- Search by name ("e acute", "degree", "arrow").
- Your recently used symbols, and your own custom symbols or snippets.
- Keyboard use throughout: shortcut, search + Enter, arrow keys, Esc.
- An optional quick popup with your recent symbols next to any text box.

It runs only on the tab where you open it, and asks for no site access at
install. See [PRIVACY.md](PRIVACY.md) for what it stores and the anonymous
usage stats (on by default, with a switch in Settings).

## Browsers

Chrome, Edge and other Chromium browsers, from the Chrome Web Store.

The code also supports Firefox 140 and newer (add-on ID
`symbar@mohammadanwar.com`), but Symbar isn't on Firefox Add-ons yet, or on
Edge Add-ons.

## Working on it

Plain JavaScript, no build step. Load the folder unpacked
(`chrome://extensions` > Developer mode > Load unpacked, or Firefox's
`about:debugging` > Load Temporary Add-on > `manifest.json`).

```
npm install
npm test           # unit tests (vitest + happy-dom)
npm run lint       # builds dist/ and runs web-ext lint on the Firefox build
npm run package    # dist/symbar-<version>-chrome.zip and -firefox.zip
npm run store:images  # store screenshots and promo tiles into store/images/en/
```

`store:images` runs `npm run package` first, then loads `dist/chrome` in
Playwright's Chromium (the newest one in `~/.cache/ms-playwright`, or set
`$CHROME`).

- `background.js`: opens the toolbar (activeTab + scripting), counts, usage
  stats, uninstall page.
- `content/`: what runs in the page: symbol data, search, typing into fields,
  the toolbar and the quick popup. Plain scripts, injected on demand.
- `lib/`: modules for the background and Symbar's own pages (settings, usage
  stats, bug reports).
- `settings/`, `welcome/`: Symbar's pages.
- `scripts/`: packaging and the store images. `tests/`: the unit tests.
- [STORE_LISTING.md](STORE_LISTING.md): the Chrome Web Store listing text.
