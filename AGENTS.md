# CourtLog

Personal NBA game logs. Keep searches local and uncapped, the table readable, and the portable HTML usable offline without a server, account, or API key. See [README.md](README.md) for setup, data sources, credits, and coverage limits.

- Edit `index.html` and `style.css` for layout. Load `stats.js` (queries and math), `archive.js` (logs, media, refresh), then `app.js` (UI and CSV). Keep `tools/package.py` in sync with exact HTML tags and asset paths. Never edit the generated file directly.
- Resolve names to IDs once. Apply type (002 regular, 004 playoffs), venue, opponent and absence **before** taking the last N across teams and seasons. Matchups default to both types; otherwise default to regular. Keep explicit overrides and query fields in controls, history, refresh and export. Default view: Luka Dončić's last 50 regular games, oldest first. Sorting only reorders the selection; banner, dates, Average, Total and CSV must agree.
- Join opponents by game ID and reversed teams. Without means a teammate unless an opponent is specified, then it means the opposing side. Require explicit game/team evidence, never missing rows or inferred stints. Appearances win. Rebuild `data/absences.json` and `data/reserves.json` via `tools/build_absences.py` (see README); keep raw CSVs outside Git and test fixtures out of production.
- Sum seconds before converting to minutes; preserve season-specific M.SS vs decimal parsing. Average counts over appearances. Compute shooting rates from aggregate makes and attempts and TS% as 100 × PTS / (2 × (FGA + 0.44 × FTA)). Preserve unknowns and show — for undefined rates, not for known zeros.
- Keep `data/` and `media/` with the source. Only use `tools/build_data.py` for deliberate full imports after saving a baseline. Keep the 22-field rows consistent across importer, updater, browser cache and tests. Merge by player/game ID; failed refreshes must leave local logs usable.

## Verify changes from the project root

1. Run `node --test tests/stats.test.js tests/update.test.js tests/filters.test.js`. Check the snapshot date in `data/index.json` before revising date-sensitive fixtures.
2. Rebuild after app, media or data changes: `python3 tools/package.py CourtLog.html`. Keep the output out of Git.
3. Serve with `python3 -m http.server 3000 --bind 127.0.0.1`. In another terminal run `node tests/browser.cjs` then `COURTLOG_HTML=CourtLog.html node tests/browser.cjs` (Playwright setup in README).
4. Run `COURTLOG_FILE=CourtLog.html node tests/browser.cjs` to open the actual file offline. Check a different player, custom count, playoff availability, sticky columns on narrow screens and CSV summaries. Report any impact on selection, math, storage or offline use. Preserve unrelated changes and never force-push.
