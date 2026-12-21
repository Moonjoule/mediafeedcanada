# Security notes

Last reviewed: 2026-12-21 (step 4, before first deploy).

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
- localStorage prefs: sanitised on read against enums and string lists; corrupt or hand-edited values are repaired.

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
| Privacy | Tracking | No third-party requests, no analytics, no cookies; prefs stay in localStorage |

## Content Security Policy
Delivered via `<meta>` (Pages cannot set headers): `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'`. This forbids inline JS/CSS, which matches the project rule of separate files. Keep it that way.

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
