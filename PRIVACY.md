# Symbar privacy policy

_Last updated: 2026-12-13_

Symbar does not collect, sell, or share personal data. It has no account, no
ads, and no server of its own. It sends anonymous usage stats, described
below, which you can turn off.

## What it stores, and where

- **Your settings** (theme, the quick popup settings),
  **your own symbols** and **your recently used symbols** are saved with your
  browser's `storage.sync`. If browser sync is on, your browser (Google,
  Microsoft or Mozilla) copies them between your own devices, the same way it
  syncs bookmarks. Symbar never sends them anywhere else.
- **Usage counts** (how many times the panel was opened, and how many
  symbols were typed or copied, per day for the last week, plus how many days
  you've used it), whether you've answered "Is Symbar helping?", and the usage
  stats switch live in `storage.local` on that device only.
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
  (yesterday and in total) and how many of the last 7 days it was used.

Each install gets a random ID that isn't linked to you or anything else. IP
addresses are discarded and no location is looked up. Never sent: which
symbols you use, your custom symbols, anything you type, or the sites you
visit.

Usage stats are on by default. On Chrome and Edge, the install event is sent
when you install Symbar and the daily ping from then on; if you're updating
from a version that sent nothing, they start with the update. You can turn
them off at any time with the "Share anonymous usage stats" switch in
Settings; once off, nothing more is sent, and updates keep it off. On Firefox
they follow Firefox's own "technical and interaction data" choice, which
Firefox shows when you install and which you can change in about:addons or
with the same switch: nothing is sent unless it's allowed there. Copies loaded
unpacked for development never send anything.

## Third parties

Apart from the usage stats above, Symbar contacts no third party on its own.
These happen only when you choose them:

- **Report a bug** (in Settings) sends what you write, your email if you give
  one, and the same kind of details as the daily stats (version, browser, OS,
  language, theme, quick popup on or off, how many custom symbols) to me
  through PostHog. It's sent only when you press Send, even if usage stats
  are off.
- **Uninstalling** opens a short goodbye page on mohammadanwar.dev that
  asks why. The link carries the Symbar version and your browser, plus the
  random install ID if usage stats were on, so an answer can be matched to
  the anonymous stats. Nothing else.

## Permissions

- `activeTab` and `scripting`: open the toolbar on the tab where you clicked
  the icon or pressed the shortcut, and only there.
- `storage`: save the settings and lists described above.
- `alarms`: check once an hour whether the daily usage stats are due.
- Access to all sites (optional): asked for only when you turn on the quick
  popup, because it has to run on every page. Turning the popup off gives it
  back.

## Contact

Questions: email [mohammad@anwar.app](mailto:mohammad@anwar.app), or use
**Report a bug** in Symbar's Settings.
