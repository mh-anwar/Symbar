# Changelog

## 2.2.2

- Find symbols by names like “plus-minus”, “squared” and “left arrow”. Pasting an accented capital puts that exact letter first.
- Press Escape once to close the panel, even while searching. A dismissed quick popup stays closed.

## 2.2.1

- Closing the panel now returns the cursor to your text box, even from the
  menu. Closing it no longer triggers an error.
- On the welcome page, use **Search for a symbol** to reopen the panel and
  try typing an accent. If no keyboard shortcut is assigned, there’s a link
  to set one up.

## 2.2.0 (2026-12-21)

The anonymous usage stats now say a bit more, and there's a first fix for
typing into Google Docs and Slides (not yet tried in a Doc you can edit).

### Fixed

- Google Docs and Google Slides: clicking a symbol looked like it worked, but
  nothing showed up in the document. Symbar now hands the symbol to Docs the
  way a paste does, at the Docs cursor, without touching your clipboard, and
  you're back in the document afterwards (also after Enter in search, and
  after Esc). If Docs doesn't take it, in a view-only document for example,
  the symbol is copied and the panel tells you to paste.
- Limits: so far only tried in view-only documents and a test page that
  acts like Docs, not yet in a document you can edit. Google Sheets isn't
  covered, and the quick popup doesn't work inside Docs.

### Changed

- Anonymous usage stats, while the switch in Settings is on, now also send:
  which of Symbar's own screens you open (Settings and its tabs, the welcome
  page), which features you use (how the panel was opened, searching,
  settings changed, a custom symbol added or removed, whether a shortcut is
  set, the first time a symbol was typed), and Symbar's own errors, with web
  and email addresses taken out. They never say which symbol, what you typed
  or which sites you visit. At most 200 of these events and 20 errors a day.
  The switch text in Settings says this too. See PRIVACY.md.

## 2.1.0 (2026-12-13)

Symbols now go straight into the text box you're typing in, and Symbar no
longer needs access to every website.

### New

- Clicking a symbol types it where your cursor is (inputs, text areas, rich
  editors like Gmail, and editors inside same-site frames), with undo working
  as usual. If there's no text box, or it's inside another site's frame, the
  symbol is copied and the panel tells you to paste.
- Keyboard shortcut: Alt+Shift+S (Ctrl+Shift+S on Mac) opens the panel with
  search ready. Type a name, press Enter, and it's typed. Arrow keys move
  between symbols, Esc closes and puts you back where you were. Change the
  key in Settings.
- Search by plain names: "e acute", "c cedilla", "degree", "em dash",
  "squared". Accents in names don't matter ("trema" or "tréma").
- More symbols: lower case French letters (2.0 only had capitals),
  Portuguese, Italian, a "More accents" set (Nordic, Polish, Czech, Turkish,
  Romanian, Hungarian), superscript and subscript digits, dashes and quotes.
- A new look: a small panel in the bottom-right corner instead of a bar
  across the page. Drag it by its edges and it stays where you put it. Hover
  a symbol to see its name. Theme (match system, light, dark) and Minimise
  are in the ⋯ menu.
- The panel opens on the set you used last, and on a real set the first time
  instead of an empty Recent list.
- Firefox support (140 and newer) in the code. Not on Firefox Add-ons yet.
- Report a bug from Settings, and anonymous usage stats, on by default, with
  a switch in Settings to turn them off (see PRIVACY.md).
- Once Symbar has been used on 3 days and typed 15 symbols, the panel asks
  "Is Symbar helping?". Settings has a Rate Symbar link and an "Also by me"
  line with my other extensions. The question and the Rate link show in
  Chrome and Edge only for now.

### Fixed

- Clicking the icon on a page Symbar can't run on (new tab, browser pages,
  the web stores) did nothing. It now opens a page explaining why, with a box
  to try it in.
- Search matched almost anything containing the typed letters ("é" found Ä,
  Ë, Ï, Ü), and found nothing for two words like "e acute".
- Reinstalling with browser sync on wiped your custom symbols and recent list.
- Clicking the icon while Symbar was minimised closed it instead of bringing
  it back. Esc now closes it.
- Websites' own CSS could restyle or break the toolbar; it's now fully separate
  from the page.
- The quick popup covered the field above the one you clicked into; it now
  sits beside the box when there's room. It also types instead of copying.

### Changed

- Permissions: no more "Read and change all your data on all websites" or
  "Read your browsing history" at install. Symbar runs only on the tab where
  you click it (activeTab). The quick popup, which has to run on every page,
  asks for that access when you turn it on.
- Websites can no longer tell Symbar is installed by loading its files (it
  has no web-accessible files any more).
- Settings and the welcome page are redone: one readable column, and they
  follow your system's light or dark setting. The toolbar height setting is
  gone (the panel has one size).
- Uninstalling opens a short goodbye page on mohammadanwar.dev instead of a
  Google Form.

## 2.0.0

- Symbol categories, search, custom symbols, recently used, quick popup
  (beta), dark mode, new settings and welcome pages.
