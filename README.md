# CourtLog

CourtLog searches NBA player game logs on your device. There are no accounts, subscriptions, API keys, search quotas, or fixed game-count limits.

## Open the app

Double-click **CourtLog.html** in a current desktop browser such as Chrome, Edge, Firefox, or Safari. The one-file download includes the search engine, game logs, and team and player artwork. You can use it offline.

If you cloned the repository or downloaded a source ZIP, the generated file is intentionally absent. Build it below or download **CourtLog.html** from a release. Don't double-click **index.html**: browsers can block its requests for local JSON files.

## Search

- `Luka Doncic stats last 50 games`
- `Stephen Curry last 100 games`
- `Nikola Jokic last 137 games`
- `Michael Jordan playoff stats last 30 games`
- `LeBron James career`

Press **/** to focus the search box. Use the arrow keys and Enter to pick a player. Accents are optional. The search understands player names, game counts, career, and regular-season or playoff filters. It includes a few common aliases, such as Luka Donic and Steph Curry. It does not interpret arbitrary basketball questions.

**Regular season** is the default. Switch to **Playoffs** or **Regular + playoffs** in the dropdown. Select a preset, enter a custom positive whole number, or choose **Career**. If a player has fewer recorded appearances than requested, CourtLog returns every available game in that selection. The log runs from oldest to newest across seasons. Click a heading to sort, scroll horizontally to reveal more columns, and use **Export CSV** to save the displayed order with the average and total rows. Player, team, and game links open NBA.com online.

## Data and updates

The supplied archive includes 1,459,397 appearances by 4,971 players through December 29, 2026. The oldest records start in 1946. Coverage varies by era. Historical records can be incomplete, including entire games and categories that weren't tracked. Early seasons may have missing values encoded as zeros by the provider. A dash marks unavailable stats where identifiable, or shooting percentages with no attempts.

CourtLog uses the CC0 [NBA Dataset by Eoin A. Moore](https://www.kaggle.com/datasets/eoinamoore/historical-nba-data-and-player-box-scores), primarily PlayerStatistics.csv and Players.csv. Game ID prefixes 002 and 004 select regular-season and playoff games. This includes NBA Cup games counted in the regular season. It excludes Cup finals, preseason, play-ins, exhibitions and DNP records. Some early rows have rounded minutes. The importer handles seasons that encode minutes as M.SS. Individual minutes are rounded for display after totals and averages are calculated. All shooting rates use aggregate makes and attempts. True shooting is points divided by twice the sum of field goal attempts and 0.44 times free throw attempts.

On opening, the app checks for new games if online and the last successful check was at least six hours ago. Use **? → Check for updates** at any time. It requests only the newest part of the public CSV, with no player name or search query. It appends newer dates and keeps the original archive intact. An update requires the provider to be reachable, allow browser downloads, and preserve its file format. This is a periodic box-score feed and can lag recent games. The incremental update does not revisit older dates for stat corrections.

Search history and updates are kept in the browser when local storage and IndexedDB are available. A different browser or moving the file may give you a new history and update cache. Clearing browser data removes saved updates. The bundled archive remains available. The header uses the player's most recently recorded team and snapshot roster details, while each game uses the team for that date. The headshot is reused across seasons.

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

To rebuild the archive from newer full downloads, provide the two source CSVs and optionally the nba_api player list file. The optional file is parsed as literal data. Repackage after rebuilding. The tests for specific dates and counts refer to the included snapshot.

```sh
python3 tools/build_data.py PlayerStatistics.csv Players.csv data.py
python3 tools/package.py CourtLog.html
```

For regression checks, run the unit tests with Node.js 20 or newer. The browser tests also require Playwright and Chromium. Set CHROME_BIN if using a system Chromium. The first browser check uses the local server, and the second loads only the packaged bytes with network access disabled.

```sh
node --test tests/stats.test.js tests/update.test.js
node tests/browser.cjs
COURTLOG_HTML=CourtLog.html node tests/browser.cjs
```

For a temporary test setup on macOS/Linux, run these commands in the test terminal before the browser checks:

```sh
test_dir=$(mktemp -d)
npm install --prefix "$test_dir" playwright
export NODE_PATH="$test_dir/node_modules"
"$test_dir/node_modules/.bin/playwright" install chromium
```

Instead of the last line, macOS users with Chrome installed can run `export CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`. For a final check, open the actual portable file offline and search for a different player.
