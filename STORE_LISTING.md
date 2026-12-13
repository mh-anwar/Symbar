# Symbar: store listing copy

Source copy for the Chrome Web Store listing. Keep it short and about what the
extension does.

- Item: `hljljfcdpdhjnclioogdnekngnnfhnnk`, publisher account "polymathium"
- https://chromewebstore.google.com/detail/symbar/hljljfcdpdhjnclioogdnekngnnfhnnk
- 2.0.0 is live; 2.1.0 was submitted on 2026-12-13 and is in review.
- Not on Firefox Add-ons or Edge Add-ons yet.

Don't mention Google Docs or Slides here until that's been seen working in an
editable Doc and shipped (see the Unreleased entry in CHANGELOG.md).

## Name

Symbar - Accents & Symbols Made Easy

(From `name` in manifest.json; the short name is Symbar.)

## Summary (132 characters max)

Type accents, symbols, arrows and special characters on any page. Click one and it goes where your cursor is.

(From `description` in manifest.json.)

## Full description

Symbar lets you type accents, symbols and special characters on any website: é, ñ, ü, ç, °, →, €, π, ², — and a few hundred more.

Click the toolbar icon or press Alt+Shift+S (Ctrl+Shift+S on Mac), pick a symbol, and it's typed where your cursor is. That works in normal text boxes and in rich editors like Gmail. If there's nowhere to type, the symbol is copied so you can paste it.

- Sets for French, Spanish, German, Portuguese, Italian and other accents, plus math, superscript and subscript, Greek, arrows, currency and punctuation.
- Search by plain names: "e acute", "degree", "em dash", "squared".
- Your recent symbols, and your own custom symbols or snippets.
- Works from the keyboard: the shortcut, search and Enter, arrow keys, Esc.
- An optional quick popup with your recent symbols next to any text box.
- Light and dark, following your system.

It only runs on the tab where you open it and asks for no site access when you install it.

## Screenshots and promo tiles

In `store/images/en/`, made with `npm run store:images` (1280×800):

1. `screenshot-1-compose.png`: Type é, ñ, → and € anywhere
2. `screenshot-2-search.png`: Find any accent by name
3. `screenshot-3-dark.png`: Math, arrows, Greek and money too
4. `screenshot-4-popup.png`: Recent symbols, right by the box
5. `screenshot-5-settings.png`: Add your own symbols and snippets

Small promo tile `promo-small-440x280.png`, marquee `promo-marquee-1400x560.png`.

## Links

- Homepage: https://mohammadanwar.dev/extensions/symbar
- Privacy policy: https://mohammadanwar.dev/extensions/symbar/privacy

## Single purpose

Lets the user type accents, symbols and special characters into any text box by picking them from a small panel.

## Permission justifications

- `activeTab`, `scripting`: Symbar injects its panel only into the active tab when the user clicks the
  toolbar icon or presses the shortcut.
- `storage`: saves the user's settings, custom symbols and recent symbols (see the privacy policy).
- `alarms`: an hourly check that sends one anonymous usage ping a day (described in the privacy policy).
- `<all_urls>` (optional host permission): only requested if the user turns on the optional "quick
  popup" in Settings, which has to run on every page.

## Review notes

2.1.0 removes the "tabs" permission and the content script on all sites. Symbar now injects its panel
only into the active tab when the user clicks the toolbar icon or presses the shortcut (activeTab +
scripting). The optional host permission <all_urls> is only requested if the user turns on the optional
"quick popup" in Settings. "alarms" is used for an hourly check that sends one anonymous usage ping a day
(described in the privacy policy).
