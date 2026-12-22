# Independent Canadian Media: start page

Aggregates headlines from independent Canadian outlets (RSS) into one `feed.json`, shown by a static page with no cookies and no visitor profiles. Working title.

## Contact

Questions, corrections, or a request from an outlet to change or stop how its feed is used: mediafeed@moonjoule.com

More about us: https://moonjoule.com

## Local development

```bash
npm install
npm run dev          # builds CSS, serves http://localhost:3000 with the made-up fixture feed
npm run aggregate    # fetches the real feeds into public/feed.json (state in .state/)
npm run serve        # serves public/ with the real feed.json
npm test             # offline tests (fake fetch, no network)
```

## Adding or changing an outlet

Edit `feeds.config.json` only. Check the feed works first, keep `enabled: false` until it does, and note why in `notes` if it can't be enabled.

`support` is the outlet's own donate, subscribe or membership page (`https` only). Copy it from the outlet's site, and leave it `null` until you have it. It is published in `feed.json` but not shown on the page yet.

## Customizing the page

Visitors customize the page from the gear button in the lower right (the **Customize** panel). Everything is saved only in their own browser, no setting is sent to a server, and **Reset to defaults** undoes all of it.

- **Layout and view:** Cards or Headlines only (switch above the headlines), and newest first or grouped by outlet.
- **Outlets:** each outlet has **Pin** (its headlines first), **Hide** (no headlines from it) and **Shortcut** checkboxes.
- **Shortcuts:** a row of up to six tiles under the header. The first three outlets are prefilled and can be changed. Empty slots show a "+" that opens the panel. Visitors can also **add their own** link (a name and an `http(s)` address); these share the six slots. Tiles are letters, not site icons, so no outlet or other site is contacted to draw them. The whole row can be switched off.
- **Widgets:** a clock/date and a pomodoro timer, both off by default, in the upper right. With none switched on, a quiet "Add widgets" link opens the panel. They run entirely in the browser and make no network requests. The clock uses the computer's own clock and time zone, and the timer restarts if the page is reloaded.
- **Outlet icons:** two checkboxes, both off by default: icons on the shortcut tiles, and an icon beside each headline's outlet name. Outlets without an icon keep the letter tile. See "Outlet icons and rights" below.
- **Background image:** an image from the visitor's computer, shown behind the page. The headlines, shortcut tiles, widgets and header and footer bars keep 90% of their colour by default, so the image shows through them a little (adjustable, 40-100%); the area between them is left clear. It is checked, shrunk to at most 2560 px and re-encoded in the browser, which also drops location data from photos, and is kept in the browser's IndexedDB. It is never uploaded.

For developers:

- Preferences live in `localStorage` under `feedPrefs.v1`, and every value is repaired on read (`public/js/prefs.js`), so hand-edited or old data can't break the page.
- To add a widget, add an `{ id, label, mount }` object to `WIDGETS` in `public/js/widgets.js`. `mount(container)` returns a cleanup function. It then appears in the panel automatically.
- Anything that needs a network request (for example weather) must be opt-in, and its origin added to the CSP deliberately. See `cybersecurity.md`.

## Visit counting

Both pages count visits with [GoatCounter](https://www.goatcounter.com) (dashboard: https://moonjoule.goatcounter.com). No cookies and no visitor profiles.

- **What is sent:** page path and query, page title, referrer, screen width and whether it looks like a bot. As with any request, GoatCounter's server also sees the IP address and browser name.
- **The script is our own copy:** `public/js/count.js`, unmodified from https://gc.zgo.at/count.js (ISC license, copied 2026-12-22). Dependabot does not watch it, so to update, download it again and read the diff.
- **Local development is not counted.** To leave out your own visits on the live site, open it once with `#toggle-goatcounter` at the end of the address. Do the same to turn counting back on.
- **To remove it:** delete the `count.js` script tag and the GoatCounter address in the CSP from both HTML files, then the file.

## Outlet icons and rights

Icons are copies stored in `public/icons/`, not links. A visitor's browser loads them from this site, never from an outlet, so showing them contacts no outlet.

Getting them (by hand, never in the scheduled job):

```bash
npm run icons -- --dry-run     # report what it would save, write nothing
npm run icons                  # fetch, check and save every enabled outlet's icon
npm run icons -- --only the-tyee,rabble
```

- It reads each outlet's homepage, prefers a large touch icon, then SVG, then PNG, then `/favicon.ico`, and checks the bytes: only PNG, WebP, ICO or SVG, small, and SVGs with no scripts or outside references. Look through `public/icons/` before you commit.
- `public/icons/icons.json` records where each icon came from and the date. Keep it: it is the paper trail if an outlet asks.
- To use a different image for an outlet, set `"icon": "https://..."` on it in `feeds.config.json` and run the script again for that outlet.
- **To drop an outlet's icon** (it asked, or we aren't sure): set `"icon": false` on it and run `npm run icons`. The stored file is deleted, and even if a file lingered the aggregator would not publish it.

Rights, plainly:

- An icon is the outlet's own logo, and it stays theirs. We use it only to show which outlet a link comes from, never to suggest the outlet endorses this page. The Customize panel says so where the checkboxes are, and `public/icons/NOTICE.txt` says so to anyone who looks.
- Showing a logo to identify its owner is commonly accepted, but that is not the same as permission, and this is not legal advice. Getting a yes from each outlet is the safe way, and the quickest to ask for with the feed-terms check that is already pending.
- Icons are off for visitors by default, and the front end only draws a file that sits in our own `icons/` folder.
- Removal: write to mediafeed@moonjoule.com. Use the opt-out above, deploy, and reply. Do this promptly.

A note you can adapt to send an outlet:

> We run a small, non-commercial start page that lists headlines from independent Canadian outlets, including yours, via your public RSS feed. Every headline links straight to your site. We'd also like to offer visitors an optional setting that shows your icon next to your name. It is off unless a visitor switches it on, and the image is a copy hosted on our site, so it adds no requests to yours. Is that OK with you? You can tell us to change or remove it any time at mediafeed@moonjoule.com, and we'll act on it right away.

## Deploying (GitHub Actions + Pages)

One-time setup in the GitHub repository:

1. **Settings > Pages > Build and deployment > Source: GitHub Actions.**
2. **Settings > Secrets and variables > Actions > Variables**: add `AGGREGATOR_CONTACT_URL` with a public page where an outlet can reach you (sent in the User-Agent). The workflow refuses to run without it.
3. Push to `main`, or run **Actions > Update headlines and deploy > Run workflow**.

After that `.github/workflows/update.yml` runs twice an hour, fetches the feeds, builds the CSS and deploys `public/` as a Pages artifact.

How it behaves:

- A single failing outlet never stops a run; its last good items are kept and the page marks it as not updating.
- If every outlet fails, the run fails and nothing is deployed, so a good page is never replaced by an empty one.
- ETags, backoff counters and last good items are carried between runs in the Actions cache (`.state/`). A cold cache just means one full fetch.
- Scheduled runs are best-effort (GitHub may delay or skip them). GitHub pauses scheduled workflows after 60 days without repository activity; merging Dependabot PRs counts, so keep an eye out for that.
- GitHub Pages caches responses briefly (about 10 minutes), so `feed.json` can lag slightly.

Pending before launch: an outlet feed-terms check, which should include asking about showing each outlet's icon (see "Outlet icons and rights").

Cards are text-only by design: showing outlet images would make every visitor's browser contact those outlets' servers, which we promise not to do. The only outside request the page makes is the visit counter (see "Visit counting").

The tag filter is switched off (`TAG_FILTER_ENABLED` in `public/js/main.js`) until articles can be tagged by topic; outlet-level tags are too blunt to filter on.

Homepage instructions for visitors live at `public/homepage.html`.

## LLM Declaration

Wiring for this was assisted with Claude Code. No AI/LLM or AI/LLM-based browsing is used in the execution of the code.
