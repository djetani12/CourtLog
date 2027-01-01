# CourtLog

CourtLog searches NBA player logs, team records and team box scores on your device. There are no accounts, subscriptions, API keys, search quotas, or fixed game-count limits.

Built for unlimited personal NBA research, CourtLog puts a readable game log first. **NBA only.** Player filters, team records, recent searches, internal game pages, player quarter/half logs and automatic game updates are implemented. No installation is needed if you already have the standalone file.

## Quick start

1. Open **CourtLog.html**, or use one of the source commands below.
2. Enter `Stephen Curry last 25 games first quarter at home without Draymond Green` and press Enter. Choose a suggestion if prompted.
3. Switch periods, sort a column or export the selected rows. Click a date to inspect the game without losing the log.

### Documentation

| Guide | Use it for |
|---|---|
| [Project handoff](docs/PROJECT_HANDOFF.md) | Resume development without prior conversations |
| [Architecture](docs/ARCHITECTURE.md) | Browser modules, search trace and offline packaging |
| [Data guide](docs/DATA_GUIDE.md) | Providers, credits, schemas, coverage counts and complete rebuild order |
| [Search engine](docs/SEARCH_ENGINE.md) | Grammar, defaults, eligibility and formulas |
| [Development guide](docs/DEVELOPMENT_GUIDE.md) | Clone, restore, test and troubleshoot |
| [Changelog](docs/CHANGELOG.md) | Dated Git milestones |
| [Agent instructions](AGENTS.md) | Project safeguards and verification checklist |

## Open the app

Double-click **CourtLog.html** in a current desktop browser such as Chrome, Edge, Firefox, or Safari. The one-file download includes the search engine, game logs, and team and player artwork. You can use it offline.

The homepage shows recent searches, newest first. Select one to restore its filters and count, or use **Clear all** to erase history. Click the CourtLog logo to return home.

If you cloned the repository or downloaded a source ZIP, the generated file is intentionally absent. Build it below. Don't double-click **index.html**: browsers can block its requests for local JSON files.

## Work with the source

From the folder containing `index.html`, build the portable app with Python 3.10 or newer (standard library only). On Windows, use `py -3` in place of `python3`.

```sh
python3 tools/package.py CourtLog.html
```

The explicit filename writes the app here, not in the parent folder. Edit the source, not the generated file. Rebuild after changes and replace any older copies you use. No server is needed for the portable app.

For development, start a loopback server from the same folder, then open [the local app](http://127.0.0.1:3000/). This version fetches the selected player's data chunk. Leave the server running while testing in a second terminal; press Ctrl+C to stop it afterward.

```sh
python3 -m http.server 3000 --bind 127.0.0.1
```

The generated HTML duplicates the source, compressed archives and media in one large file. Git tracks the inputs instead. The source server only serves local files; it does not process searches or require an internet connection.

## Search

- `Luka Doncic stats last 50 games`
- `Stephen Curry last 100 games`
- `Nikola Jokic last 137 games`
- `Michael Jordan playoff stats last 30 games`
- `LeBron James career`
- `Luka Dončić last 10 away games against the Golden State Warriors`
- `Luka Donic last 25 games at home vs Steph Curry`
- `Stephen Curry last 25 games without Draymond Green`
- `Luka Doncic career vs GSW without Stephen Curry`

Press **/** to focus the search box. Use the arrow keys and Enter to pick a team or player. Accents are optional. The search understands names, game counts, career and season types. It includes a few common aliases, such as Luka Donic and Steph Curry. It does not interpret arbitrary basketball questions.

### Team searches

- `LAL record last 25 games at home`
- `Golden State Warriors game log last 137 road games`
- `Celtics stats playoffs`
- `Lakers without Luka Doncic vs Stephen Curry`
- `Lakers record without Luka Doncic vs Warriors with Stephen Curry`
- `Lakers record vs Warriors without Stephen Curry`

All 30 current teams work by code, nickname and full name. A team query defaults to **all qualifying games** and **regular + playoffs + play-in**. The season menu also offers each type alone and regular + playoffs. Team names identify the recorded club, not its entire franchise lineage. For example, Minneapolis Lakers and Los Angeles Lakers have separate logs.

Put **with** or **without** before **vs** for the subject team and after **vs** for the opponent. A player named directly after **vs** must have played against the subject. All conditions refer to the same game. Team codes on the filter buttons identify the side. The record and winning percentage cover the selected games only; each row shows that game's outcome. Sort RESULT by margin. CSV follows the displayed order.

For team **without** queries, choose:

- **Confirmed absence** (default): a documented inactive or non-appearance on that side. A recorded appearance overrides absence evidence.
- **Did not play for team**: between the player's first and last archived appearances inclusive, require a verified participant list for the relevant side and no appearance for that side. This can include dates before a trade, after leaving, or playing for the other side. It is not proof of roster membership or injury. Games beyond a player's last appearance are outside this conservative window.

**December 29, 2026 comparison.** The Lakers' last 25 were 19–6, home 16–9, without Dončić 14–11, and against Golden State with Curry 14–11. Against Golden State without Curry, CourtLog finds 14–4: five documented wins predate the reference's 2013–14 coverage, leaving 9–4 within that interval. Without Dončić against Golden State / Curry, confirmed results are 3–0 / 1–0. The broader setting gives 21–13 / 14–12 across all types. Regular season alone gives 16–11 / 9–10, matching the reference totals. The first includes two 2026 wins absent from the visible reference dates; matching totals do not establish identical selection rules.

### Player searches

For full games, **Regular season** is the default except for opponent searches, which start on **Regular + playoffs**. Specify a season type in the query or change the dropdown. All conditions apply before taking the last N games (50 by default). Select a preset, enter a positive whole number, or choose **Career** for all qualifying appearances. New and reopened player and team logs start newest first across seasons and trades. Click a heading to sort or **Export CSV** to save that order with averages and totals. Player and team name links still open NBA.com. Dates and team results open CourtLog games in a new tab.

### Player quarters and halves

Try **Stephen Curry last 25 games in first quarter** or **Luka 2H with Austin Reaves vs Warriors without Stephen Curry**. Switch with Full Game, 1Q–4Q or 1H–2H. Q1, 1st quarter, first quarter and equivalent half forms work too. Periods default to all game types (regular, playoffs and play-in); an explicit season choice survives switches. History restores the selection and CSV filenames include the split.

Only verified appearances count toward the requested number, including scoreless appearances. Period coverage is partial from 1996–97; expand the skipped-game and incomplete-stat notices for dates, fields, game links and diagnostics. Halves sum Q1+Q2 or Q3+Q4, never OT. Both quarters need coverage, but playing in just one qualifies. Unknown components stay unknown. Totals and averages use known values for each field; percentages use combined inputs from appearances with every required value known. Minutes use summed seconds. Full games include overtime. New period boxes can arrive after the full game; open **Data Center** to see pending coverage.

### Combining player filters

- Start with the player whose numbers you want. Add **home**, **away** or **on the road**. In a query, **vs**, **versus** and **against** match either venue. The table still shows **vs** for home and **@** for away.
- Use a team name, nickname, code or location. **LA** prompts for a choice; **LAL** and **LAC** do not. Current nicknames and codes match the recorded team, not all prior franchise names. Historical teams can be specified by full name.
- **vs Stephen Curry** requires both players to have played on opposite sides in the same game, not necessarily at the same time. To require a specific team too, use **vs Warriors vs Stephen Curry**. Use full names or select a suggestion for ambiguous names like **Curry**.
- **with** requires participation and **without** requires absence in the full game. Before **vs** these apply to teammates; after it they apply to opponents. Only positive game-day evidence counts. An unknown status is not a match.
- Click a filter to remove it, or **Clear filters** to remove all extra conditions. Removing the last opponent also removes its dependent absence condition. These controls keep your selected season type and count. Search history recalls the whole selection.

## Individual games

Click a player or team date, or a team result. A normal new-tab link such as `CourtLog.html#game/0022600470` works offline, on reload and without the search tab. The hosted route is `/#game/0022600470`. The game ID includes leading zeros. Use the logo for Home, or search directly from the header. Opening a game doesn't run or save a search.

**Summary** always shows away first, then home. It includes verified line scores, game leaders (expand ties), team comparisons and game information. Select either club for its full box, then a quarter or overtime. Scroll wide tables horizontally. A dash is unknown or undefined. “Did not play this period” is not a zero-stat appearance. A blank starting lineup is never filled from minutes, and jersey numbers are game-specific, not profile numbers. Team Stats includes separately reported team turnovers; the player box excludes them. For example, on December 29, 2026 Houston had 18 player turnovers and one team turnover. Reed Sheppard and Quentin Grimes both made seven threes. The matched broadcast listing says NBC.

## Data and updates

See the [full-game accuracy audit and recovery policy](docs/DATA_GUIDE.md#full-game-reconciliation) for corrected clocks, participation, team rebounds, plus/minus and remaining source disagreements. Data Center separates these from supplementary quarter gaps.

The supplied player archive includes 1,459,403 appearances by 4,971 players through December 29, 2026. The oldest records start in 1946. Coverage varies by era. Historical records can be incomplete, including entire games and categories that weren't tracked. Early seasons may have missing values encoded as zeros by the provider. A dash marks unavailable stats where identifiable, or shooting percentages with no attempts.

**Double-click as before.** Online, every view (including a direct game link) checks when due. Leave a tab open to check roughly every 15 minutes during scheduled NBA windows, hourly with recent gaps, otherwise every three hours. Browsers may suspend hidden tabs. Nothing runs with the file closed. On reopening, CourtLog checks intervening seasons, revisits the last seven days for late finals and corrections, and retries older unresolved games. It uses Eastern game dates, not your computer's calendar day. No helper, background service, key, account or recurring rebuild is required.

**Data Center** is next to History. Open it directly with `#data` or use a game ID, for example `#data/0022600118`. **?** still opens search help. Latest dates show evidence seen, not guaranteed coverage. Check the separate counts for scheduled games, reported live games, unconfirmed results and incomplete finals.

- **Check for updates** looks for new games, late statistics and corrections now.
- **Retry missing data** revisits unresolved browser updates without waiting for the next automatic pass.
- **Scan for missing data** checks the selected season against the local compact index and browser updates, even offline. Choose an older season or filter by team, player appearance, game ID, dates, category or status. Expand a matchup for side-specific gaps.
- **Retry this game** requests supporting evidence for one eligible game, including older bundled games outside automatic discovery. A season event file may be needed. Only compatible verified improvements are saved. A failed check does not prove a statistic was never published.

The last 24 update attempts and observed source dates are local to your browser. The scanner cannot detect games absent from every local source. Historical support varies. A missing inactive report is never proof of participation. See [coverage diagnostics and recovery](docs/DATA_GUIDE.md#coverage-diagnostics-and-recovery).

The app reads public Moore CSV ranges, SportsDataverse season and per-game NBA files, and ESPN web scoreboard results for unresolved scheduled games, without sending your queries. These are published datasets, **not a live scoreboard**. Results may arrive the next day or later. A 15-minute check interval is not a promise of coverage within two hours of the buzzer. A failed check leaves the bundle and prior results usable; try again online later. No external download is needed to search locally.

Updates are stored in browser IndexedDB; recent searches stay in localStorage. Keep the same browser profile and location when replacing the HTML. In memory-only mode keep the tab open; check storage permissions and space. Clearing site data removes saved games and searches, not bundled logs. Moving the file or switching computers may start a fresh cache. Online catch-up can restore published games, not private history. See [data and recovery details](docs/DATA_GUIDE.md#automatic-reconciliation).

CourtLog adapts [Eoin A. Moore’s NBA Dataset](https://www.kaggle.com/datasets/eoinamoore/historical-nba-data-and-player-box-scores) (CC0) and [SportsDataverse / hoopR](https://sportsdataverse.org) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). See the [data guide](docs/DATA_GUIDE.md) for release links, transformations, exclusions and historical validation results.

Name spellings use the [nba_api player list](https://github.com/swar/nba_api/blob/master/src/nba_api/stats/library/data.py). Team logos and player photos come from the NBA CDN. All current teams and 538 player images are bundled. Other photos may load from the NBA CDN by player ID when online. Logos, trademarks and photographs belong to their respective owners. CourtLog is an independent personal tool. Inter is included under the SIL Open Font License in media/OFL.txt.

## Repository and testing

The root holds the HTML, CSS and browser modules. The [offline Parquet reader](vendor/parquet.js) bundles hyparquet and fzstd under their MIT licenses. [data](data) contains processed logs and game shards; [media](media) contains artwork and fonts. [tools](tools) builds archives and the standalone file. [tests](tests) covers statistics, filters, games, teams, updates and browser behavior.

Run `node --test tests/*.test.js` with Node.js 20+ for regression checks. For application changes, rebuild and follow the [Playwright instructions](docs/DEVELOPMENT_GUIDE.md) for local HTTP, packaged bytes and an offline file.
