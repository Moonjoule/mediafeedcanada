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
