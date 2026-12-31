# CourtLog

CourtLog searches NBA player logs, team records and team box scores on your device. There are no accounts, subscriptions, API keys, search quotas, or fixed game-count limits.

## Open the app

Double-click **CourtLog.html** in a current desktop browser such as Chrome, Edge, Firefox, or Safari. The one-file download includes the search engine, game logs, and team and player artwork. You can use it offline.

The homepage shows recent searches, newest first. Select one to restore its filters and count, or use **Clear all** to erase history. Click the CourtLog logo to return home.

If you cloned the repository or downloaded a source ZIP, the generated file is intentionally absent. Build it below. Don't double-click **index.html**: browsers can block its requests for local JSON files.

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

Only verified appearances count toward the requested number, including scoreless appearances. Period coverage is partial from 1996–97; skipped games are reported. Halves sum Q1+Q2 or Q3+Q4, never OT. Both quarters need coverage, but playing in just one qualifies. Unknown components stay unknown. Totals and averages use known values for each field; percentages use combined inputs from appearances with every required value known. Minutes use summed seconds. Full games include overtime. Online player updates do not supply period boxes.

### Combining player filters

- Start with the player whose numbers you want. Add **home**, **away** or **on the road**. In a query, **vs**, **versus** and **against** match either venue. The table still shows **vs** for home and **@** for away.
- Use a team name, nickname, code or location. **LA** prompts for a choice; **LAL** and **LAC** do not. Current nicknames and codes match the recorded team, not all prior franchise names. Historical teams can be specified by full name.
- **vs Stephen Curry** requires both players to have played on opposite sides in the same game, not necessarily at the same time. To require a specific team too, use **vs Warriors vs Stephen Curry**. Use full names or select a suggestion for ambiguous names like **Curry**.
- **with** requires participation and **without** requires absence in the full game. Before **vs** these apply to teammates; after it they apply to opponents. Only positive game-day evidence counts. An unknown status is not a match.
- Click a filter to remove it, or **Clear filters** to remove all extra conditions. Removing the last opponent also removes its dependent absence condition. These controls keep your selected season type and count. Search history recalls the whole selection.

## Individual games

Click a player or team date, or a team result. A normal new-tab link such as `CourtLog.html#game/0022600470` works offline, on reload and without the search tab. The hosted route is `/#game/0022600470`. The game ID includes leading zeros. Use the logo for Home, or search directly from the header. Opening a game doesn't run or save a search.

**Summary** always shows away first, then home. It includes verified line scores, game leaders (expand ties), team comparisons and game information. Select either club for its full box, then a quarter or overtime. Scroll wide tables horizontally. A dash is unknown or undefined. “Did not play this period” is not a zero-stat appearance. A blank starting lineup is never filled from minutes, and jersey numbers are game-specific, not profile numbers. Team Stats includes separately reported team turnovers; the player box excludes them. For example, on December 29, 2026 Houston had 18 player turnovers and one team turnover. Reed Sheppard and Quentin Grimes both made seven threes. The matched broadcast listing says NBC.

**Bundled coverage through December 29, 2026:**

- 71,891 IDs: 71,823 paired team finals, including 71,817 with player rows on both sides; 37,560 pass the stricter post-1996 participant checks on both sides. The other 68 IDs have appearances but no paired final. These and incremental player-only updates show partial boxes without invented scores. Leaders require both sides verified and every participant's category known.
- 71,335 games with period scores; 38,202 with individual periods on both teams starting in 1996–97 (34,346 with no withheld period fields), one additional single-side box. 38,422 games have both starting fives. Earlier games can have only combined boxes. Some provider zero placeholders may be indistinguishable from true zeros.
- 23,795 regular-season games have both records verified from opening day against the provider's postgame records. No extrapolation past gaps. 32,228 games have venue or locality, including 1,829 with arena names; 30,421 have officials, 2,673 broadcast info and 32 a matched neutral-site marker. Crew chief uses the first announced assignment by league convention only when the ID is in the game officials list. 30,245 have technical/flagrant event counts. Missing fields do not imply a negative or zero.
- The 64 game shards add 47,269,748 bytes. The portable file grew from 69,437,650 to 116,732,757 bytes. Each tab reads a larger HTML file, but the game shards stay inert until requested. Single game pages fetch one shard, the team index and relevant player chunks; only one group of up to 100 IDs, the two team logs and participating players are inflated. Single-game period changes use memory only. Player period logs scan newest batches first, caching up to 64 compressed shards and 24 inflated groups. No event stream, new browser database or live box-score request is needed.

### Game data and rebuild

Build the game shards after the log, absence and team indexes. Use the matching **Games.csv**, **TeamStatistics.csv**, **PlayerStatistics.csv** and **PlayByPlay.parquet** from Moore's CC0 archive in a dedicated external folder. Use a separate SportsDataverse cache from the absence build for game rosters and player boxes. The game data importer (not packaging or the browser) requires the Python `duckdb` package for the first Parquet extraction. Use a virtual environment with DuckDB installed and curl available. Allow several GB for source data and build memory.

```sh
python3 tools/fetch_game_seasons.py ../courtlog-game-cache
python3 tools/build_games.py ../courtlog-game-cache ../courtlog-season-cache
python3 tools/package.py CourtLog.html
```

Downloads are sequential and resumable. Use fresh caches when changing snapshots: the importer reuses events.csv and the latest season's pbp.gz. Upstream releases change over time. Keep all raw/intermediate files out of Git. Only commit the generated data/games shards. Verify the reported counts before replacing the portable copy.

Data: [SportsDataverse](https://sportsdataverse.org), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). CourtLog adapts and compresses [hoopR NBA Stats](https://github.com/sportsdataverse/hoopR-nba-stats-data) and [hoopR ESPN NBA](https://github.com/sportsdataverse/hoopR-nba-data) releases. See [season stints](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_game_stints), [rotations](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_game_rotations), [plays](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_pbp), [officials](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_officials), [assignments](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_referee_assignments) and [schedules](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/espn_nba_schedules). These licenses cover the respective publishers' rights, not third-party marks or photos.

- Join by NBA ID, actual side and participant IDs. ESPN uses different IDs: match both mapped franchise IDs, date and both final scores. Do not reuse retrospectively renamed ESPN arenas. Only use a starting five supported by game positions; where positions are overpopulated require corroborating opening stints. Inactive and DNP evidence cannot override appearances.
- Sum recorded player stints within each period. For current-season gaps, use annotated period-opening IDs and replay explicit substitutions, shots, free throws, rebounds and other events; reject ambiguous substitutions. Check elapsed time for five players, the game's line scores, overtime ties, per-period fivefold scoring margins and per-player sums against full boxes. Official rotation differentials can resolve score margins across substitutions; only split crossing stints at known margins. Withhold inconsistent counts or plus/minus rather than spreading corrections. Allow second rounding or older whole-minute truncation. Unresolved scoring or lineups can prevent publication. The period team row uses verified scores and summed known player fields, not a claim of independent official period team stats. Full team boxes come from the existing team archive. TS% uses the same aggregate formula in every view.
- Game event extras use game-linked numbers and foul events with final-score evidence. Unassignable or double technicals suppress the affected game's foul breakdown. Historical data quality varies. No written recap or event feed is included.

## Data and updates

The supplied player archive includes 1,459,397 appearances by 4,971 players through December 29, 2026. The oldest records start in 1946. Coverage varies by era. Historical records can be incomplete, including entire games and categories that weren't tracked. Early seasons may have missing values encoded as zeros by the provider. A dash marks unavailable stats where identifiable, or shooting percentages with no attempts.

**Team archive.** Moore's Games.csv and TeamStatistics.csv provide 71,823 paired finals (143,646 team rows) from November 26, 1946 through December 29, 2026: 67,260 regular, 4,526 playoff and 37 play-in games (005, starting in 2020). Both boxes must agree with the final, winner, date, side and opponent. Team totals come from the team box, not summed players. Minutes use official team clocks in 240 + 25 per overtime increments or verified regulation period totals. Unreliable clocks and inconsistent historical splits are marked unavailable. This archive is not a complete history of all franchises.

PlayerStatistics.csv supplies play-in appearances and explicit play-in non-appearances separately from the player logs. Broader non-participation starts in 1996–97 and excludes unverified sides. The builder checks the participant IDs against the player archive for regular/playoffs, checks minutes allowing for rounding/truncation, and reconciles points, field goals, free throws and summed plus/minus with team boxes. Blank statuses can prevent verification; the 2021–22 file is cross-checked with SportsDataverse comments. The online updater extends **player logs only**: it cannot verify new team finals. Team queries use the bundled date even when player updates are newer.

CourtLog uses the CC0 [NBA Dataset by Eoin A. Moore](https://www.kaggle.com/datasets/eoinamoore/historical-nba-data-and-player-box-scores), primarily PlayerStatistics.csv and Players.csv for player searches. Game ID prefixes 002 and 004 select regular-season and playoff games. This includes NBA Cup games counted in the regular season. Base player logs exclude Cup finals, preseason, play-ins, exhibitions and DNP records. All-game and play-in selections merge verified 005 appearances from the team index and game shards by ID. Some early rows have rounded minutes. The importer handles seasons that encode minutes as M.SS. Individual minutes are rounded for display after totals and averages are calculated. All shooting rates use aggregate makes and attempts. True shooting is points divided by twice the sum of field goal attempts and 0.44 times free throw attempts.

On opening, the app checks for new games if online and the last successful check was at least six hours ago. Use **? → Check for updates** at any time. It requests only the newest part of the public CSV, with no player name or search query. It appends newer dates and keeps the original archive intact. An update requires the provider to be reachable, allow browser downloads, and preserve its file format. This is a periodic box-score feed and can lag recent games. The incremental update does not revisit older dates for stat corrections.

Search history and updates are kept in the browser when local storage and IndexedDB are available. A different browser or moving the file may give you a new history and update cache. Clearing browser data removes saved updates. The bundled archive remains available. The header uses the player's most recently recorded team and snapshot roster details, while each game uses the team for that date. The headshot is reused across seasons.

### Game-day absence evidence

CourtLog adapts [SportsDataverse / hoopR NBA Stats](https://github.com/sportsdataverse/hoopR-nba-stats-data) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The importer combines [NBA inactive lists](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_game_rosters) (BoxScoreSummaryV2 InactivePlayers) with [player box scores](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_player_boxscores) carrying explicit non-appearance comments, including DNP, DND and NWT. It checks game, team and player IDs against the archive, excludes conflicting sides and recorded appearances, and compresses the remaining game/team pairs by player. No membership is inferred between dates. A separate small roster lets you search for listed players before a first recorded appearance.

This snapshot has evidence from November 1, 1996 through December 29, 2026. Coverage is partial, especially before 2005–06 and for some playoff games. A zero-result absence search does not prove a player never sat out. New browser updates can add explicit non-appearance rows, but the feed can omit inactive players. Older browser caches have no such evidence until a new bundle covers those dates. Closing gaps requires additional verified game-day reports, not just a season roster.

Name spellings use the [nba_api player list](https://github.com/swar/nba_api/blob/master/src/nba_api/stats/library/data.py). Team logos and player photos come from the NBA CDN. All current teams and 538 player images are bundled. Other photos may load from the NBA CDN by player ID when online. Logos, trademarks and photographs belong to their respective owners. CourtLog is an independent personal tool. Inter is included under the SIL Open Font License in media/OFL.txt.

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

For a deliberate full refresh only, save a recoverable baseline first. Provide the two source CSVs and optionally the nba_api player list file (read as literal data). Then regenerate the absence index and package the result. For an evidence-only rebuild skip the first command.

```sh
python3 tools/build_data.py PlayerStatistics.csv Players.csv data.py
python3 tools/build_absences.py ../courtlog-season-cache --download
python3 tools/package.py CourtLog.html
```

The evidence importer uses curl for sequential season CSV downloads, not per-game requests. Store the cache outside the repository. Existing CSVs are reused; rerun to resume, or omit `--download` to build entirely offline. To refresh a season, move its two cached files aside first (e.g. `game_rosters_2027.csv` and `player_boxscores_2027.csv` for 2026–27). Commit only the compact `data/absences.json` and `data/reserves.json` with the updated archive. Inspect coverage, counts and sample rows before replacing a known good build.

To rebuild just the team index, put Moore's **Games.csv**, **TeamStatistics.csv**, **PlayerStatistics.csv** from the matching snapshot and **player_boxscores_2022.csv** from the SportsDataverse cache together outside Git. Run this after updating the player archive, before packaging:

```sh
python3 tools/build_teams.py ../courtlog-team-cache
python3 tools/package.py CourtLog.html
```

Commit only the compact team index (`data/teams.json`), not the source downloads. Each team has a separate compressed log. Only requested player IDs are loaded when filtering.

For regression checks, use Node.js 20 or newer. The browser tests also require Playwright and Chromium. Set CHROME_BIN if using a system Chromium. The hosted check blocks live updates to test the bundled snapshot. The next two load packaged bytes and a real local file, respectively, with networking disabled.

```sh
node --test tests/*.test.js
node tests/browser.cjs
COURTLOG_HTML=CourtLog.html node tests/browser.cjs
COURTLOG_FILE=CourtLog.html node tests/browser.cjs
```

Game checks include archive-wide line reconciliation, regulation, playoff, play-in, overtime, double overtime, historical missing data, TS%, turnovers, new tabs, reload, search and sticky mobile player names. The offline byte test uses a chunked Blob transfer to avoid Chrome's 100 MiB DevTools message limit. For a fully isolated file check, copy just CourtLog.html into an empty temporary folder and set COURTLOG_FILE to that absolute path. The file check disables networking before navigation.

For a temporary test setup on macOS/Linux, run these commands in the test terminal before the browser checks:

```sh
test_dir=$(mktemp -d)
npm install --prefix "$test_dir" playwright
export NODE_PATH="$test_dir/node_modules"
"$test_dir/node_modules/.bin/playwright" install chromium
```

Instead of the last line, macOS users with Chrome installed can run `export CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`. For a final check, open the actual portable file offline and search for a different player.
