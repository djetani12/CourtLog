# Data guide

[Handoff](PROJECT_HANDOFF.md) · [Runtime](ARCHITECTURE.md) · [Stat definitions](SEARCH_ENGINE.md)

A clone is a processed snapshot. Packaging copies disk data, not browser updates.

## Source and refresh map

| Input and purpose | Automatic or manual browser check | Disk builder → output and dependents |
|---|---|---|
| Moore Players.csv, PlayerStatistics.csv, optional nba_api spellings; team directory in importer | Newer 002/004 appearances and names only, no historical corrections or team directory replacement | [build_data.py](../tools/build_data.py) → index and player chunks; rebuild downstream archives |
| SportsDataverse inactive lists and box comments | Only some new Moore nonappearance comments on matching sides and reserve identities | [build_absences.py](../tools/build_absences.py) → absences and reserves; refresh game inputs too |
| Moore games, team and player boxes plus SportsDataverse 2022 player boxes | No | [build_teams.py](../tools/build_teams.py) → team finals, verification flags and play-in evidence; rebuild games |
| Moore games, boxes and Parquet; SportsDataverse season feeds below | No | [fetch_game_seasons.py](../tools/fetch_game_seasons.py), [build_games.py](../tools/build_games.py), [game_events.py](../tools/game_events.py) → game shards including lines, starters, OT, periods and metadata |
| NBA CDN and Inter | Optional remote photo display only | Maintain [media](../media) and photos.json manually; players by ID (PNG), current teams by code (SVG), mark.svg and two WOFF2 files |
| Standalone file | Never rewritten | [package.py](../tools/package.py) after shipped changes |

Season downloads start at ending year 1997 for stints and officials, 2016 for rotations and assignments, 2002 for ESPN schedules, plus latest-season play-by-play. Requested seasons do not guarantee coverage. See [font license](../media/OFL.txt) and [NBA photo URL example](https://cdn.nba.com/headshots/nba/latest/260x190/201939.png).

## Snapshot, attribution and limitations

**Bundled coverage through December 29, 2026:**

- 71,891 IDs: 71,823 paired team finals, including 71,817 with player rows on both sides; 37,560 pass the stricter post-1996 participant checks on both sides. The other 68 IDs have appearances but no paired final. These and incremental player-only updates show partial boxes without invented scores. Leaders require both sides verified and every participant's category known.
- 71,335 games with period scores; 38,202 with individual periods on both teams starting in 1996–97 (34,346 with no withheld period fields), one additional single-side box. 38,422 games have both starting fives. Earlier games can have only combined boxes. Some provider zero placeholders may be indistinguishable from true zeros.
- 23,795 regular-season games have both records verified from opening day against the provider's postgame records. No extrapolation past gaps. 32,228 games have venue or locality, including 1,829 with arena names; 30,421 have officials, 2,673 broadcast info and 32 a matched neutral-site marker. Crew chief uses the first announced assignment by league convention only when the ID is in the game officials list. 30,245 have technical/flagrant event counts. Missing fields do not imply a negative or zero.
- The 64 game shards add 47,269,748 bytes. The portable file grew from 69,437,650 to 116,732,757 bytes. Each tab reads a larger HTML file, but the game shards stay inert until requested. Single game pages fetch one shard, the team index and relevant player chunks; only one group of up to 100 IDs, the two team logs and participating players are inflated. Single-game period changes use memory only. Player period logs scan newest batches first, caching up to 64 compressed shards and 24 inflated groups. No event stream, new browser database or live box-score request is needed.

The supplied player archive includes 1,459,397 appearances by 4,971 players through December 29, 2026. The oldest records start in 1946. Coverage varies by era. Historical records can be incomplete, including entire games and categories that weren't tracked. Early seasons may have missing values encoded as zeros by the provider. A dash marks unavailable stats where identifiable, or shooting percentages with no attempts.

**Team archive.** Moore's Games.csv and TeamStatistics.csv provide 71,823 paired finals (143,646 team rows) from November 26, 1946 through December 29, 2026: 67,260 regular, 4,526 playoff and 37 play-in games (005, starting in 2020). Both boxes must agree with the final, winner, date, side and opponent. Team totals come from the team box, not summed players. Minutes use official team clocks in 240 + 25 per overtime increments or verified regulation period totals. Unreliable clocks and inconsistent historical splits are marked unavailable. This archive is not a complete history of all franchises.

PlayerStatistics.csv supplies play-in appearances and explicit play-in non-appearances separately from the player logs. Broader non-participation starts in 1996–97 and excludes unverified sides. The builder checks the participant IDs against the player archive for regular/playoffs, checks minutes allowing for rounding/truncation, and reconciles points, field goals, free throws and summed plus/minus with team boxes. Blank statuses can prevent verification; the 2021–22 file is cross-checked with SportsDataverse comments. The online updater extends **player logs only**: it cannot verify new team finals. Team queries use the bundled date even when player updates are newer.

CourtLog uses the CC0 [NBA Dataset by Eoin A. Moore](https://www.kaggle.com/datasets/eoinamoore/historical-nba-data-and-player-box-scores), primarily PlayerStatistics.csv and Players.csv for player searches. Game ID prefixes 002 and 004 select regular-season and playoff games. This includes NBA Cup games counted in the regular season. Base player logs exclude Cup finals, preseason, play-ins, exhibitions and DNP records. All-game and play-in selections merge verified 005 appearances from the team index and game shards by ID. Some early rows have rounded minutes. The importer handles seasons that encode minutes as M.SS. Individual minutes are rounded for display after totals and averages are calculated. All shooting rates use aggregate makes and attempts. True shooting is points divided by twice the sum of field goal attempts and 0.44 times free throw attempts.

On startup outside a game page, the app checks when online if no successful check is saved or the last one was more than six hours ago. Use **? → Check for updates** at any time. It requests only the newest part of the public CSV, with no player name or search query. It appends newer dates and keeps the original archive intact. An update requires the provider to be reachable, allow browser downloads, and preserve its file format. This is a periodic box-score feed and can lag recent games. The incremental update does not revisit older dates for stat corrections.

Search history and updates are kept in the browser when local storage and IndexedDB are available. A different browser or moving the file may give you a new history and update cache. Clearing browser data removes saved updates. The bundled archive remains available. The header uses the player's most recently recorded team and snapshot roster details, while each game uses the team for that date. The headshot is reused across seasons.

### Game-day absence evidence

CourtLog adapts [SportsDataverse / hoopR NBA Stats](https://github.com/sportsdataverse/hoopR-nba-stats-data) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The importer combines [NBA inactive lists](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_game_rosters) (BoxScoreSummaryV2 InactivePlayers) with [player box scores](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_player_boxscores) carrying explicit non-appearance comments, including DNP, DND and NWT. It checks game, team and player IDs against the archive, excludes conflicting sides and recorded appearances, and compresses the remaining game/team pairs by player. No membership is inferred between dates. A separate small roster lets you search for listed players before a first recorded appearance.

This snapshot has evidence from November 1, 1996 through December 29, 2026. Coverage is partial, especially before 2005–06 and for some playoff games. A zero-result absence search does not prove a player never sat out. New browser updates can add explicit non-appearance rows, but the feed can omit inactive players. Older browser caches have no such evidence until a new bundle covers those dates. Closing gaps requires additional verified game-day reports, not just a season roster.

Name spellings use the [nba_api player list](https://github.com/swar/nba_api/blob/master/src/nba_api/stats/library/data.py). Team logos and player photos come from the NBA CDN. All current teams and 538 player images are bundled. Other photos may load from the NBA CDN by player ID when online. Logos, trademarks and photographs belong to their respective owners. CourtLog is an independent personal tool. Inter is included under the SIL Open Font License in media/OFL.txt.

The size comparison is a historical game-page checkpoint, not a guarantee for subsequent builds.

## Reading the files

Under [data](../data), packed values are Base64 of gzip-compressed JSON. Decode bytes, decompress gzip, parse JSON. JSON keys are strings even for numeric IDs.

| File | Lookup |
|---|---|
| index.json | through (YYYYMMDD), parts (64 here), teams as [code, name], players as [NBA ID, name, team index, jersey, position, first date, last date, appearance count, alias] |
| 0.json … 63.json | Player ID modulo parts chooses file; player ID → packed chronological rows |
| absences.json | first, through, logs by player ID → packed [game ID, team index] pairs |
| reserves.json | Player tuples with count zero; dates are evidence, not playing careers |
| teams.json | first, through, logs by team index → packed rows; played and missed by player ID hold play-in five-field prefixes and absence pairs respectively |
| games/0.json … games/63.json | group = floor(game ID / 100); file = group modulo 64; unpack group → games keyed by ID |

Team indexes are zero-based positions (0 is ATL), not NBA IDs. The browser updater maps current team IDs by subtracting 1610612737; do not apply that shortcut to historical names. Player IDs survive trades. Pad game IDs to ten digits for links: 22600470 → 0022600470, group 226004, shard 20.

### Row contract (zero-based)

- 0–4: integer date YYYYMMDD, numeric game ID, team index, opponent index, home (1 home, 0 away). Opposite rows swap teams and invert home.
- 5–21: seconds, PTS, REB, AST, STL, BLK, FGM, FGA, 3PM, 3PA, FTM, FTA, OREB, DREB, TOV, PF, +/−. Percentages are computed.
- Team rows append opponent points at 22 and subject/opponent participation verification flags at 23/24 (1 means verified). Slot 21 is team margin.
- Games carry date and sides [away, home]. Each side's ids align with period rows by position; starts identifies starters, out holds nonparticipants. Full stats normally come from player logs; play-ins embed full on the side. Period index 0 is Q1, 4 is OT1.

Illustrative period for two aligned IDs (abridged, not a real game):

```json
[[360,0,1,0,0,0,0,1,0,0,0,0,0,1,0,0,null], null]
```

The first played six minutes, scored zero and has unknown differential. The second did not play that period. An absent period means no coverage. The player importer treats 2024-10-01 through 2026-06-30 as M.SS only when all relevant minute fractions in the group have at most two digits (31.4 → 31:40); otherwise it converts decimal fractions × 60. The incremental parser rounds decimal minutes × 60 to seconds.

## Persistence and failure boundaries

[Player CSV endpoint](https://www.kaggle.com/api/v1/datasets/download/eoinamoore/historical-nba-data-and-player-box-scores/PlayerStatistics.csv): progressively larger leading ranges (256 KiB through 64 MiB), 30 seconds per request. parseNew checks headers and row shape, drops the possibly cut last line and needs to reach the previous date boundary. An excessive gap, blocked request or invalid response can prevent refresh. Keep using saved logs; a failed database write leaves a session-only update. No same-date backfill.

Closing a tab drops memory (decoded groups, results, sort, object URLs). History in localStorage and IndexedDB updates normally survive reopening in the same profile and origin. Clearing HTTP cache differs from clearing site data: the latter can remove both stores. Moving the file, changing host/port, switching browsers or cloning elsewhere may start fresh. None changes Git files. Offline, use the bundle or local server; remote links, extra photos and downloads may fail.

## Complete rebuild, only when intended

Record Git SHA and status, preserve uncommitted work separately, copy the good portable file and processed data outside the build tree and use a clean separate checkout. Record provider snapshot dates. Builders write files directly: if any stage fails, retain the old set, correct inputs and rerun that stage and dependents. Never publish mixed snapshots.

Start with matching external Moore files and optional spelling list (omit last argument if unavailable). Run from the root:

```sh
python3 tools/build_data.py ../courtlog-team-cache/PlayerStatistics.csv ../courtlog-team-cache/Players.csv ../courtlog-team-cache/data.py
python3 tools/build_absences.py ../courtlog-season-cache --download
```

The evidence importer uses curl for sequential season CSV downloads, not per-game requests. Store the cache outside the repository. Existing CSVs are reused; rerun to resume, or omit `--download` to build entirely offline. To refresh a season, move its two cached files aside first (e.g. `game_rosters_2027.csv` and `player_boxscores_2027.csv` for 2026–27). Commit only the compact `data/absences.json` and `data/reserves.json` with the updated archive. Inspect coverage, counts and sample rows before replacing a known good build.

To rebuild just the team index, put Moore's **Games.csv**, **TeamStatistics.csv**, **PlayerStatistics.csv** from the matching snapshot and **player_boxscores_2022.csv** from the SportsDataverse cache together outside Git. Run this after updating the player archive, before packaging:

```sh
python3 tools/build_teams.py ../courtlog-team-cache
```

Keep only the compact data/teams.json from the team step, not its inputs. For evidence-only or team-only work skip unchanged upstream steps, not dependent validation.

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

Compare date boundaries, paired finals by type, absence coverage, shard counts and sample IDs against the baseline. Run the [regression checks](DEVELOPMENT_GUIDE.md) before adopting a replacement.
