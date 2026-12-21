# Independent Canadian Media: start page

Aggregates headlines from independent Canadian outlets (RSS) into one `feed.json`, shown by a static, no-tracking page. Working title.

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

## Customizing the page

Visitors customize the page from the gear button in the lower right (the **Customize** panel). Everything is saved only in their own browser, nothing is sent to a server, and **Reset to defaults** undoes all of it.

- **Layout and view:** Cards or Headlines only (switch above the headlines), and newest first or grouped by outlet.
- **Outlets:** each outlet has **Pin** (its headlines first), **Hide** (no headlines from it) and **Shortcut** checkboxes.
- **Shortcuts:** a row of up to six tiles under the header. The first three outlets are prefilled and can be changed. Empty slots show a "+" that opens the panel. Visitors can also **add their own** link (a name and an `http(s)` address); these share the six slots. Tiles are letters, not site icons, so no outlet or other site is contacted to draw them. The whole row can be switched off.
- **Widgets:** a clock/date and a pomodoro timer, both off by default, in the upper right. With none switched on, a quiet "Add widgets" link opens the panel. They run entirely in the browser and make no network requests. The clock uses the computer's own clock and time zone, and the timer restarts if the page is reloaded.
- **Background image:** an image from the visitor's computer, shown behind the page. The headlines, shortcut tiles, widgets and header and footer bars keep 90% of their colour by default, so the image shows through them a little (adjustable, 40-100%); the area between them is left clear. It is checked, shrunk to at most 2560 px and re-encoded in the browser, which also drops location data from photos, and is kept in the browser's IndexedDB. It is never uploaded.

For developers:

- Preferences live in `localStorage` under `feedPrefs.v1`, and every value is repaired on read (`public/js/prefs.js`), so hand-edited or old data can't break the page.
- To add a widget, add an `{ id, label, mount }` object to `WIDGETS` in `public/js/widgets.js`. `mount(container)` returns a cleanup function. It then appears in the panel automatically.
- Anything that needs a network request (for example weather) must be opt-in, and its origin added to the CSP deliberately. See `cybersecurity.md`.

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

Pending before launch: an outlet feed-terms check.

Cards are text-only by design: showing outlet images would make every visitor's browser contact those outlets' servers, which breaks the no-third-party-requests promise.

The tag filter is switched off (`TAG_FILTER_ENABLED` in `public/js/main.js`) until articles can be tagged by topic; outlet-level tags are too blunt to filter on.

Homepage instructions for visitors live at `public/homepage.html`.

## LLM Declaration

Wiring for this was assisted with Claude Code. No AI/LLM or AI/LLM-based browsing is used in the execution of the code.
