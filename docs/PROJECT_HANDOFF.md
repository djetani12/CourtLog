# CourtLog — start here

CourtLog is a personal NBA research tool for asking repeated game-log questions without subscriptions, accounts, paid runtime services, API keys or artificial search limits. Keep the clean, StatMuse-inspired table easy to scan and the portable app usable without a network. A short, defensible sample is better than an invented complete one.

**Repository:** [djetani12/CourtLog](https://github.com/djetani12/CourtLog), branch **main**. Last checkpoint before Feature 6: [2411b72](https://github.com/djetani12/CourtLog/commit/2411b72744de6d657a2a1d4da514812eb6c23f88), December 31, 2026. Check HEAD and local edits before assuming this is still current. No previous conversation or raw downloads are needed to run the snapshot.

## What already works

| Milestone | Behavior to preserve |
|---|---|
| 1. Advanced player logs | Home/road, opposing clubs and players, teammate and opponent participation or documented absence, combined before last N |
| 2. Team research | Records, winning fraction, game logs, team box comparisons and availability across regular season, playoffs and play-ins. Confirmed absence by default; broader nonparticipation only by explicit choice. |
| 3. Home and sorting | Minimal recent-search homepage, Clear all, newest-first new and reopened logs. Sorting never reselects. Keep dependency discovery project-scoped. |
| 4. Internal games | Dates and team results open independent tabs. Away-first scoreboard, quarter scores, expandable tied leaders, team stats, game info, both team boxes, verified starters/bench, individual period and OT rows where covered. |
| 5. Player splits | Full Game, 1Q–4Q, 1H–2H controls, averages, totals, advanced conditions on both sides, explicit type overrides, saved selections and split CSV |
| 6. Automatic updates | Browser-only Moore and SportsDataverse checks; one IndexedDB game overlay for all views. See [coverage, recovery and limitations](DATA_GUIDE.md#automatic-reconciliation). |
| 6.1. Update reliability | Verified opening substitutions, initial-aware aliases, field-level retry, regular-season scoreboard records and separate counts for incomplete finals and unconfirmed games. |
| 6.2. Supplementary updates | Per-game NBA JSON, ESPN web final checks, exact clock and stint reconciliation, rotation and inactive coverage dates. |
| 7. Data Center | Season diagnostics, search-specific gaps, individual game retries, bounded update history and verified stint scoring corrections. See [recovery notes](DATA_GUIDE.md#coverage-diagnostics-and-recovery). |
| 7.1. Full-game accuracy | [Bounded audit and rebuild](DATA_GUIDE.md#full-game-reconciliation). 490 finals, 10,800 appearances in 2026–27 through Dec 29. One unresolved participant box, five missing official lists and 22 provider disputes. Keep corrected clocks, rebounds and verified rotation margins when rebuilding. |

### Dated checks, not live guarantees

The December 29, 2026 archive was documented with 1,459,403 base appearances, 4,971 players, 71,823 paired team finals and 71,891 game IDs. Individual periods on both sides were available for 38,202 games. History reaches 1946, but period and absence evidence starts in 1996–97 and remains partial. Older zeros may be placeholders. The recorded Lakers last-25 comparison was 19–6 overall and 16–9 when filtering home **before** taking 25. The Houston example had 18 player turnovers plus one team turnover. These are historical checks, not a claim that tests have run on a new checkout. See [coverage and sources](DATA_GUIDE.md) and [user examples](../README.md).

## First session

1. Read [AGENTS](../AGENTS.md). Run `git status -sb` and `git log -1 --oneline`. Preserve unrelated work, including untracked files. Check through in [index.json](../data/index.json) before changing date-sensitive fixtures. Keep command timeouts bounded and inspect small excerpts, not whole archives.
2. From the root run `python3 -m http.server 3000 --bind 127.0.0.1` and open [localhost](http://127.0.0.1:3000/). Reproduce the request with a concrete query or padded game ID. For a clean restore see [development guide](DEVELOPMENT_GUIDE.md).
3. Follow the smallest relevant path below. Reuse the static architecture, not a framework migration. Don't change unrelated VS Code settings. Search recursively only inside this project or dedicated CourtLog testing directories, never personal folders.

| Start here | Responsibility |
|---|---|
| [index.html](../index.html), [style.css](../style.css) | View structure, controls, responsive tables and sticky names |
| [stats.js](../stats.js) | Parser, entity resolution, eligibility, period logic, calculations and formatting |
| [updates.js](../updates.js), [periods.js](../periods.js), [feed-worker.js](../feed-worker.js) | Provider adapters, evidence checks, corrections, Parquet worker and event reconstruction |
| [archive.js](../archive.js) | Local/embedded data, selective decompression, update overlay, evidence, media and game hydration |
| [game.js](../game.js), [center.js](../center.js), [app.js](../app.js) | Game rendering; then startup, routing, search, UI state, sorting, history and export |
| [tools](../tools), [data](../data), [media](../media) | Offline importers, tracked processed archives and bundled artwork/fonts. Never hand-edit generated logs or ship fixtures. |
| [package.py](../tools/package.py) | Literal source substitutions, embedded JSON and assets → ignored CourtLog.html. Never edit the output. |
| [tests](../tests) | Stats, filters, teams, games, update regressions and Playwright browser flows |

## Invariants for the next change

- Keep script order Stats → Periods → Updates → Archive → GamePage → app. Both source HTTP and single-file mode must work. No external request should be necessary to answer a query. Browser updates reconcile game IDs across player, team, period and absence data. Check [the update tests](DEVELOPMENT_GUIDE.md#update-verification) before changing storage, providers or scheduling. Never infer new team finals, periods or historical rosters. Avoid downloads unless deliberately refreshing data; save a baseline and follow the [data dependency order](DATA_GUIDE.md).
- Resolve names once. Team index zero is valid. A normal full player search defaults to 50 regular-season games; a matchup adds playoffs. Splits default to all three types, as do teams (all qualifying games by default). Respect explicit choices. Check [search semantics](SEARCH_ENGINE.md) before changing queries.
- Apply every condition to the correct game and side, then require split participation before taking N. Never count missing evidence as absence, a scoreless appearance as a DNP, or missing periods as zeros. Keep unknowns distinct from zero. Sum seconds and aggregate shooting inputs, not rounded displays. Reconcile banner, dates, summary and CSV.
- Carry new fields through parsing, suggestions, controls, history identity and replay, refresh, export and tests. Check stale async completions. Keep game routes independent of opener, saved queries and live data; game navigation must not create search history. Retain external NBA name links. See [execution trace](ARCHITECTURE.md).
- For application changes run `node --test tests/*.test.js`, rebuild with `python3 tools/package.py CourtLog.html`, and exercise source, offline packaged bytes and the actual file. For games also test a lone copy in a temporary directory. Follow the [verification checklist](DEVELOPMENT_GUIDE.md), report gaps, update docs and record major milestones in the [changelog](CHANGELOG.md). Review scoped diffs. Commit and push only when explicitly authorized; never force-push.

## Possible future work — not implemented commitments

NBA coverage is sufficient for immediate personal needs. Candidates include statistical thresholds and hit rates, PRA/PR/PA/RA combinations, date and season ranges, back-to-backs and rest days, minutes filters, player comparisons, favorites and dark mode.

NFL is a possible next expansion, not a supported sport. Consider reusing the search shell, history, tables, export and packaging patterns. Keep sport-specific identities, archives, eligibility, period rules, stat columns and formulas separate. Preserve NBA behavior and tests.

## Starter prompt

> Continue CourtLog on main. Read AGENTS.md and docs/PROJECT_HANDOFF.md, inspect Git status and the relevant guide, then implement [change]. Keep NBA searches local, statistics evidence-based and the portable file offline. Preserve unrelated edits, run the applicable checks and report results. Do not commit or push unless I authorize it.
