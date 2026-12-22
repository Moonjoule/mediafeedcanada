# Security notes

Last reviewed: 2026-12-21 (step 4, before first deploy); start-page layout changes (shortcuts, widgets, Customize panel, referrer policy) reviewed the same day.

## Shape of the system
Static site on GitHub Pages. A scheduled GitHub Actions job fetches a hand-curated list of RSS feeds and writes one `feed.json`. No server code, no database, no accounts, no user data leaves the browser. No runtime AI/LLM calls.

## Auth
- Visitors: none. Everything public is read-only.
- Maintainers: GitHub account access controls who can change `feeds.config.json` and the workflow. Turn on 2FA and branch protection for `main`.
- Workflow permissions: `contents: read` by default; only the deploy job gets `pages: write` and `id-token: write`. Checkout does not persist credentials.

## Input validation
- Config (`aggregator/config.js`): ids, URLs, `type`, `maxItems` validated; a bad config fails the whole run loudly.
- Feeds (untrusted input): HTML stripped to plain text, entities decoded after stripping, snippet capped at ~200 chars, response capped at 5 MB, 10 s timeout, only `http(s)` URLs kept (blocks `javascript:` links), tracking params removed, future-dated and undated items dropped.
- Front end (`public/js/feed.js`): re-validates `feed.json`; the DOM is built with `textContent`/`setAttribute` only, never `innerHTML`.
- localStorage prefs: sanitised on read against enums, booleans and string lists; corrupt or hand-edited values are repaired. This includes `shortcuts` (boolean) and `widgets` (list of ids; unknown ids are ignored before anything is mounted).
- Outlet shortcut tiles (`shortcutSources` in `public/js/view.js`): only outlets whose `site` is `http(s)` become links. The same rule is enforced at build time in `aggregator/config.js`, so a `javascript:` URL cannot reach a tile.

## Attack surfaces
| Surface | Risk | Mitigation |
|---|---|---|
| Malicious or compromised feed content | XSS, bad links, oversized payloads | Validation above; CSP `script-src 'self'`; plain-text rendering |
| SSRF | Only if feed URLs came from visitors | They do not: URLs are hand-edited in the config. Visitor-added feeds are out of scope for v1 |
| Third-party GitHub Actions | Supply-chain compromise | Actions pinned to commit SHAs; Dependabot (monthly) proposes updates |
| npm dependencies | CVEs, abandoned packages | Only `rss-parser` at runtime, `sass` at build; `npm audit` before commits |
| Outlet blocking / abuse complaints | Reputation, IP blocks | Clear User-Agent with contact URL, conditional requests, backoff on failures and 429s, polite sequential fetching |
| Clickjacking | Page framed elsewhere | Pages cannot set `frame-ancestors`; low impact (no actions, no sessions) |
| Article images | Hotlinking outlet images would send every visitor's IP to many third-party hosts | Decided against for v1 (2026-12-21): text-only cards. CSP `img-src 'self'` stays; do not relax it without revisiting this decision |
| Opt-in widgets (clock, pomodoro) | New code running on every visit; future widgets could add network calls | Off by default. Current widgets are local-only and make no requests, so they need no CSP change. A widget that needs another origin (e.g. weather) must be opt-in and its CSP change reviewed on its own |
| Visitor-added shortcuts | A visitor (or hand-edited localStorage) supplies a name and URL that becomes a link | Parsed with `URL`: only `http(s)`, no embedded credentials, URL capped at 2048 and name at 40 characters, control characters stripped. Repaired again on every read. Rendered with `textContent` and `setAttribute('href')`. Stored only in the browser; the address is never fetched, so there is no SSRF or tracking request |
| Visitor background image | An uploaded file is decoded and shown on every visit | Local only: never sent anywhere. Only PNG, JPEG and WebP (never SVG), 15 MB cap, then decoded with `createImageBitmap` (proves it is an image) and re-encoded as a JPEG of at most 2560px, which also drops EXIF such as GPS. Stored in IndexedDB; shown via a `blob:` URL. Needs `img-src 'self' blob:` (see CSP). Panel opacity is clamped to 40-100% so text stays readable |
| Outlet icons | Copying files from outlet sites; showing their logos | Fetched only by a script a person runs, never by the scheduled job. Each file is checked by its bytes (PNG, WebP, ICO or SVG only), capped at 200 KB (SVG 50 KB), and SVGs with scripts, handlers, entities or outside references are refused. Only public http(s) addresses are followed, so a page can't point the script at localhost or a private network. Stored in `public/icons/`, so visitors load them from this site and no outlet is contacted (CSP unchanged: `img-src 'self'`). The front end draws only a path like `icons/name.ext` from `feed.json`, and icons are off by default. Provenance is in `public/icons/icons.json`. Rights: see the README, and `"icon": false` removes an outlet's icon |
| Referrer leakage | Outbound clicks tell the outlet a visitor came from us | Deliberate: `strict-origin-when-cross-origin` sends our origin only (no path or query) and nothing on HTTPS to HTTP. Outlets can see us as a referrer. Tracking params on article URLs are still stripped, so the referrer is the only attribution signal |
| Credit popover (`?` button) | Two outbound links (moonjoule.com, the GitHub repo) and a copied logo/icon | Links are static and hand-written, carry the referrer policy above, and need no JS. The logo is a same-origin SVG used as a CSS mask (covered by `img-src 'self'`). The GitHub mark is from Octicons (MIT, GitHub Inc.), credited in an HTML comment next to it |
| Privacy | Tracking | No cookies, no visitor profiles; prefs stay in localStorage. The only third-party request is the visit counter below |
| Visit counter (GoatCounter) | Each visit sends path and query, title, referrer, screen width and a bot flag to a third party, which also sees the IP address and user agent. A changed script could do more | Script is a reviewed, unmodified copy on our own site (`public/js/count.js`), so `script-src` stays `'self'` and GoatCounter cannot change what runs here. `connect-src` allows only `https://moonjoule.goatcounter.com/count`. Its image fallback is left blocked, so `img-src` is unchanged. Not covered by Dependabot: update by hand and read the diff. Never put personal data in a page's path or query |

## Content Security Policy
Delivered via `<meta>` (Pages cannot set headers): `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' https://moonjoule.goatcounter.com/count; img-src 'self' blob:; base-uri 'none'; form-action 'none'`. `blob:` is there only for the visitor's own background image: it can only point at an object the page itself created from a local file, so it does not allow loading from other hosts. This forbids inline JS/CSS, which matches the project rule of separate files. Keep it that way. The Customize panel is a native `<dialog>` and its icon is inline SVG markup, so no CSP change was needed.

## Environment
- Dev: local server bound to `127.0.0.1`, serves only `public/` and the fixture.
- Prod: GitHub Pages (HTTPS enforced). Enable "Enforce HTTPS" in Pages settings.
- Secrets: none. `AGGREGATOR_CONTACT_URL` is a public repository variable, not a secret.

## Resilience
- **Access:** who can change config or workflow = repo collaborators; deploy limited to `main` via the `github-pages` environment.
- **Observe:** per-run summary in the Actions log (`$GITHUB_STEP_SUMMARY`); per-source status and "last updated" on the page; failed runs notify via GitHub. Watch for GitHub auto-disabling schedules after 60 days of repo inactivity.
- **Action:** rollback = re-run an earlier successful workflow run or revert the commit; stop fetching an outlet = `enabled: false`; the empty-feed gate prevents publishing a blank page.

## Dependency audit
2026-12-21: `npm audit` clean (rss-parser, sass). Re-run before each release.

## Open items
- Set `AGGREGATOR_CONTACT_URL` to a real contact page.
- Check each outlet's feed terms (some feeds carry full text; we publish headline, ~200-char snippet and link only).
- Enable branch protection and 2FA on the GitHub repo.
