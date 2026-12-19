# Symbar privacy policy

_Last updated: 2026-12-19_

Also at https://mohammadanwar.dev/extensions/symbar/privacy, linked from
Symbar's Settings.

Symbar does not collect, sell, or share personal data. It has no account, no
ads, and no server of its own. It sends anonymous usage stats, described
below, which you can turn off.

## What it stores, and where

- **Your settings** (theme, the quick popup settings, the set the panel
  showed last), **your own symbols** and **your recently used symbols** are
  saved with your browser's `storage.sync`. If browser sync is on, your
  browser (Google, Microsoft or Mozilla) copies them between your own
  devices, the same way it syncs bookmarks. Symbar never sends them anywhere
  else. Keys: `mode`, `popup_enabled`, `popup_source`, `popup_count`,
  `last_category`, `cust_btns`, `recently_used` (and, from 2.0,
  `toolbar_height` and `toolbar_state`, no longer used).
- On that device only, in `storage.local`:
  - `symbar_usage`: usage counts (how many times the panel was opened, and
    how many symbols were typed or copied, per day for the last 8 days, plus
    totals and how many days you've used it);
  - `symbar_telemetry`: the usage stats switch, the random install ID and
    when the last daily stats were sent;
  - `symbar_telemetry_caps`: how many usage events and errors were sent
    today (in `storage.session` where the browser has it, cleared when the
    browser closes);
  - `symbar_rate_ask`: whether you've answered or closed "Is Symbar
    helping?";
  - `symbar_panel_pos`: where you dragged the panel;
  - `symbar_shortcut_used`: whether you've used the shortcut (so the tip
    about it stops showing);
  - `symbar_bug_draft`: a bug report you started but haven't sent.
- Removing the extension deletes all of it.

## What it reads

Symbar only runs on a page when you click its icon or press its shortcut
(or, if you turn on the quick popup, on every page). It looks at which text
box has the cursor and where the cursor is, so the symbol you pick goes
there. It does not read what you've typed, and nothing from the page is
stored or sent.

## Anonymous usage stats

So I can see whether Symbar gets used and what to fix, it sends a few
anonymous events to PostHog (US servers):

- one event when it's installed or updated;
- once a day: the Symbar version, browser and its version, operating system,
  language, theme (system, light or dark), whether the quick popup
  is on (and showing recent or custom symbols), whether it has access to all
  sites, whether a keyboard shortcut is set, how many custom and recent
  symbols you have, and counts: panel opens, symbols typed and copied
  (yesterday and in total) and how many of the last 7 days it was used;
- when you open one of Symbar's own pages (Settings and its tabs, the
  welcome page) or use a feature: how the panel was opened (icon or
  shortcut), that it couldn't open on a page (not which page), the first
  time a symbol was typed or copied (not which), whether a shortcut is set,
  a setting changed (which one and its new on/off, choice or number),
  searching in the panel (not what), a custom symbol added or removed (not
  which), and the like. Each is one name from a fixed list;
- Symbar's own errors: the error type, its message with any web addresses,
  email addresses and long numbers taken out, and where in Symbar's code it
  happened (file, function, line). Errors from the websites you visit are
  ignored.

At most 200 page and feature events and 20 errors a day are sent, and the
same error only once a day.

Each install gets a random ID that isn't linked to you or anything else. IP
addresses are discarded and no location is looked up. Never sent: which
symbols you use, your custom symbols, anything you type, or the sites you
visit.

Usage stats are on by default. On Chrome and Edge, the install event is sent
when you install Symbar and the daily ping from then on; if you're updating
from a version that sent nothing, they start with the update. You can turn
them off at any time with the "Share anonymous usage stats" switch in
Settings (there's no switch on the welcome page); once off, nothing more is
sent, and updates keep it off. On Firefox (140 and newer) they follow
Firefox's own "technical and interaction data" choice, which Firefox shows
when you install and which you can change in about:addons or with the same
switch: nothing is sent unless it's allowed there. Copies loaded
unpacked for development never send anything.

## Third parties

Apart from the usage stats above, Symbar contacts no third party on its own.
These happen only when you choose them:

- **Report a bug** (in Settings) sends what you write, your email if you give
  one, and the same kind of details as the daily stats (version, browser, OS,
  language, theme, quick popup on or off, how many custom and recent
  symbols), whether usage stats are on, and the random install ID, to me
  through PostHog. It's sent only when you press Send, even if usage stats
  are off.
- **Uninstalling** opens a short goodbye page on mohammadanwar.dev that
  asks why. The link carries the Symbar version and your browser, plus the
  random install ID if usage stats were on, so an answer can be matched to
  the anonymous stats. Nothing else.

## Permissions

- `activeTab` and `scripting`: open the panel on the tab where you clicked
  the icon or pressed the shortcut, and only there.
- `storage`: save the settings and lists described above.
- `alarms`: check once an hour whether the daily usage stats are due.
- Access to all sites (optional): asked for only when you turn on the quick
  popup, because it has to run on every page. Turning the popup off gives it
  back.

## Contact

Questions: email [mohammad@anwar.app](mailto:mohammad@anwar.app), or use
**Report a bug** in Symbar's Settings.
