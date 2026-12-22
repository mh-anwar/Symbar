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

Type accents and symbols like é, ñ, ° and → on any website. Pick one from a small panel and it's typed where your cursor is.

(From `description` in manifest.json, 124 characters.)

## Full description

Symbar adds a small panel for typing accents and symbols on any website, like é, ñ, ü, ç, °, →, €, π and ². There are about 650 of them.

Click the Symbar icon or press Alt+Shift+S (Ctrl+Shift+S on a Mac) and pick one. It's typed where your cursor is, in normal text boxes and in editors like Gmail. If there's no text box, the symbol is copied so you can paste it.

What it has:

- Sets for French, Spanish, German, Portuguese, Italian and other European accents, plus math, superscripts and subscripts, Greek, arrows, currency and punctuation
- Search by name, like "e acute", "degree" or "squared"
- The symbols you used recently
- Your own symbols or short bits of text
- Keyboard use: open it with the shortcut, type a name and press Enter, move with the arrow keys, close with Esc
- An optional quick popup with your recent symbols next to the text box you click into
- Light and dark themes

Symbar only runs on the tab where you open it and doesn't ask for access to all sites when you install it. It sends anonymous usage stats, which never include what you type, the sites you visit or which symbols you use. You can turn them off in Settings.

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

2.2.0 adds no permissions. The anonymous usage stats (on by default, with a switch in Settings) now also
say which of Symbar's own pages were opened, which features were used and Symbar's own errors, with web
and email addresses taken out. Never which symbols, what was typed or which sites. See the privacy policy.
