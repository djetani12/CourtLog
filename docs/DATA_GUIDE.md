# Data guide

[Handoff](PROJECT_HANDOFF.md) · [Runtime](ARCHITECTURE.md) · [Stat definitions](SEARCH_ENGINE.md)

A clone is a processed snapshot. Packaging copies disk data, not browser updates.

## Source and refresh map

| Input and purpose | Automatic or manual browser check | Disk builder → output and dependents |
|---|---|---|
| Moore Players.csv, PlayerStatistics.csv, optional nba_api spellings; team directory in importer | Recent appearances, IDs, names, starters and explicit comments for 002/004/005 | [build_data.py](../tools/build_data.py) → index and player chunks; rebuild downstream archives |
| SportsDataverse inactive lists and box comments | Season inactive rosters plus explicit game-specific comments; still partial | [build_absences.py](../tools/build_absences.py) → absences and reserves; refresh game inputs too |
| Moore games, team and player boxes plus SportsDataverse 2022 player boxes | Paired boxes and schedule finals | [build_teams.py](../tools/build_teams.py) → team finals, verification flags and play-in evidence; rebuild games |
| Moore games, boxes and Parquet; SportsDataverse season feeds below | Season schedules, play-by-play, rotations and supplemental metadata | [fetch_game_seasons.py](../tools/fetch_game_seasons.py), [build_games.py](../tools/build_games.py), [game_events.py](../tools/game_events.py) → game shards including lines, starters, OT, periods and metadata |
| NBA CDN and Inter | Optional remote photo display only | Maintain [media](../media) and photos.json manually; players by ID (PNG), current teams by code (SVG), mark.svg and two WOFF2 files |
| Standalone file | Never rewritten | [package.py](../tools/package.py) after shipped changes |

Season downloads start at ending year 1997 for stints and officials, 2016 for rotations and assignments, 2002 for ESPN schedules, plus latest-season play-by-play. Requested seasons do not guarantee coverage. See [font license](../media/OFL.txt) and [NBA photo URL example](https://cdn.nba.com/headshots/nba/latest/260x190/201939.png).

## Snapshot, attribution and limitations

**Bundled coverage through December 29, 2026:**

- 71,891 IDs: 71,823 paired team finals, including 71,817 with player rows on both sides; 37,572 pass the stricter post-1996 participant checks on both sides. The other 68 IDs have appearances but no paired final. These and still-pending player-only updates show partial boxes without invented scores. Leaders require both sides verified and every participant's category known.
- 71,335 games with period scores; 38,202 with individual periods on both teams starting in 1996–97 (34,348 with no withheld period fields), one additional single-side box. 38,422 games have both starting fives. Earlier games can have only combined boxes. Some provider zero placeholders may be indistinguishable from true zeros.
- 23,795 regular-season games have both records verified from opening day against the provider's postgame records. No extrapolation past gaps. 32,228 games have venue or locality, including 1,829 with arena names; 30,421 have officials, 2,673 broadcast info and 32 a matched neutral-site marker. Crew chief uses the first announced assignment by league convention only when the ID is in the game officials list. 30,245 have technical/flagrant event counts. Missing fields do not imply a negative or zero.
- The 64 game shards add 47,262,864 bytes. The 7.1 portable file is about 118 MB. Each tab reads a larger HTML file, but the game shards stay inert until requested. Single game pages fetch one shard, the team index and relevant player chunks; only one group of up to 100 IDs, the two team logs and participating players are inflated. Single-game period changes use memory only. Player period logs scan newest batches first, caching up to 64 compressed shards and 24 inflated groups. No external event stream or live request is needed to view bundled games.

The supplied player archive includes 1,459,403 appearances by 4,971 players through December 29, 2026. The oldest records start in 1946. Coverage varies by era. Historical records can be incomplete, including entire games and categories that weren't tracked. Early seasons may have missing values encoded as zeros by the provider. A dash marks unavailable stats where identifiable, or shooting percentages with no attempts.

**Team archive.** Moore's Games.csv and TeamStatistics.csv provide 71,823 paired finals (143,646 team rows) from November 26, 1946 through December 29, 2026: 67,260 regular, 4,526 playoff and 37 play-in games (005, starting in 2020). Both boxes must agree with the final, winner, date, side and opponent. Team totals come from the team box, not summed players. Minutes use official team clocks in 240 + 25 per overtime increments or verified regulation period totals. Unreliable clocks and inconsistent historical splits are marked unavailable. This archive is not a complete history of all franchises.

PlayerStatistics.csv supplies play-in appearances and explicit play-in non-appearances separately from the player logs. Broader non-participation starts in 1996–97 and excludes unverified sides. The builder checks the participant IDs against the player archive for regular/playoffs, checks minutes allowing for rounding/truncation, and reconciles points, field goals, free throws and summed plus/minus with team boxes. Blank statuses can prevent verification; the 2021–22 file is cross-checked with SportsDataverse comments. The browser overlay extends these views together when the same evidence is available.

CourtLog uses the CC0 [NBA Dataset by Eoin A. Moore](https://www.kaggle.com/datasets/eoinamoore/historical-nba-data-and-player-box-scores), primarily PlayerStatistics.csv and Players.csv for player searches. Game ID prefixes 002 and 004 select regular-season and playoff games. This includes NBA Cup games counted in the regular season. Base player logs exclude Cup finals, preseason, play-ins, exhibitions and DNP records. All-game and play-in selections merge verified 005 appearances from the team index and game shards by ID. Some early rows have rounded minutes. The importer handles seasons that encode minutes as M.SS. Individual minutes are rounded for display after totals and averages are calculated. All shooting rates use aggregate makes and attempts. True shooting is points divided by twice the sum of field goal attempts and 0.44 times free throw attempts.

## Full-game reconciliation

**7.1 · January 1, 2027.** Same December 29 cutoff, no historical redownload. The comparison joins NBA game ID, date, teams in venue order, reciprocal final and NBA person ID. ESPN team IDs have a separate mapping; its scoreboard cannot create a player identity. No cross-provider name-only joins. Text aliases for events are confined to identified participants on the correct side, with punctuation, accents, initials, suffix and ordering variants; unresolved collisions stay ambiguous.

| 2026–27 regular season through Dec 29 | Before | After |
|---|---:|---:|
| Paired scores agreeing with Moore and the NBA schedule mirror | 490/490 | 490/490 |
| Player appearances | 10,794 | 10,800 |
| False zero clocks / missing appearances | 112 / 6 | 0 / 0 |
| Duplicate player-games / appearance in absence index | 0 / 0 | 0 / 0 |
| Games failing five times the final margin | 6 | 0 |
| Team sides with inclusive rebound totals and lost splits | 10 | 0 |
| Games with unverified participants | 13 | 1 |
| Games flagged for inactive coverage | 52 | 5 |
| Moore vs season player boxes, non-clock disagreements | 22 | 22 |
| Games missing at least one period box / partial period fields | 8 / 102 | 8 / 102 |

- **Clocks and rebounds.** In 0022600088, 0124, 0142, 0144 and 0432 (last four digits), Moore left player clocks blank. The second box has precise M:SS and both sides validate within one second of 240 minutes. The general check allows a second per participant for source rounding, 25 additional team minutes per OT and no individual longer than elapsed game time. The excess 8–15 boards equals the separately reported team rebounds exactly on every side. The published offensive and defensive splits agree with the traditional team boxes; use their sum only when this explicit definition explains the discrepancy. Do not infer team totals from players. Continue separating team-only turnovers.
- **Participants.** McNeeley (3:18), Nance (5:14), Bogdanović (8:53), Barnes (5:06) and Riley (4:08) have positive Moore clocks despite DNP comments; Howard (2:40) has a blank, otherwise empty Moore line. Each recovered clock is supported by the traditional player box and positive rotation time for that ID. No corresponding absence-index entries needed deletion. Positive play supersedes nonparticipation. Never treat a blank as zero. In 0022600365 the ten blank nonparticipants have independent inactive entries. In 0022600309 Jordan has only a 0:00 zero line and a zero-duration stint at 2877.1 seconds; neither participation nor absence is established.
- **Margins.** Four margin failures disappear with the additions. In 0022600206 Toronto summed to −88 instead of −80; in 0022600231 Denver and New Orleans summed to +75/−75 instead of +40/−40. Both box feeds shared these errors. Use recorded stint differentials only after checking both teams' continuous five-player occupancy, connected consistent margins from tip to final, individual clocks and scoring, and complete team sums. Denver's 168-minute source clock also contradicts regulation lines and 240 minutes of player time. No balancing residual assigned to any player. Withhold affected period margins. The repaired archive consequently differs from the alternative player boxes in **24** games: the original 22 disputes plus these two verified margin repairs.
- **Source policy.** Preserve a coherent known box unless stronger evidence resolves a specific conflict. Steal reassignments (0022600009), attempts (0022600091), and whole scoring/turnover revisions (0022600118) cannot be ranked by fetch time. The raw traditional JSON and season Parquet are related mirrors, not independent votes. Direct NBA CDN requests returned 403 and gamebook requests timed out. No reliable per-field correction timestamps established a newer revision. Retain LaVine's four turnovers: the alternate three belongs to a different revision with inconsistent Sacramento margins. Quarter turnovers remain unknown; a screenshot is not an input. Data Center identifies disputed fields separately from missing data.
- **Absences.** Retain official report provenance even when a specific DNP/injury description is displayed. All 4,328 roster entries and 2,357 comments match the absence index (not necessarily disjoint). Both teams' per-game summary lists are empty for 0022600122, 0123, 0124, 0126 and 0127. Individual evidence remains usable there. These are not five missing player boxes.
- **Updates.** The browser uses the same adapters, missing-clock and margin checks. Where blank rows require evidence, obtain game-day reports during box reconciliation. Older same-cutoff overlays are reconciled against the repaired season on read, without clearing storage; unrelated newer games and history remain. Missing evidence can still delay a complete box. An offline replay of cached provider tables through automatic and manual refresh matched all 10,800 full rows; this is separate from the live December 30 browser checkpoint.

### Repeat the bounded pass

After building the player, absence, team and game archives, use matching Moore CSVs and a dedicated cache of SportsDataverse nba_schedule, team_boxscores, player_boxscores, game_rosters and game_rotations Parquets (base names or suffixed with the ending year). From the root:

```sh
node tools/reconcile.cjs /cache/moore /cache/nba
python3 tools/build_games.py --reconcile /cache/moore /cache/nba
node tools/reconcile.cjs /cache/moore /cache/nba --replay
```

The Node invocation audits without writing; `--replay` also compares both refresh modes with the repaired player and team rows (no network or events); the Python wrapper applies the bounded regular/playoff pass and regenerates recent keys and the season directory. Use a baseline and review before packaging. No play-in rows are moved into base logs. This developer step is not needed for ordinary browser updates.

## Coverage diagnostics and recovery

**January 1, 2027.** The [season directory](../data/coverage.json) covers 71,891 IDs across 81 seasons. [coverage_index.py](../tools/coverage_index.py) runs after the game builder. It stores one gzip/Base64 block per NBA season end year (game ID season, including the delayed 2020 playoffs). Each record contains ID, date, partial-final flag, line-score flag, then away/home arrays: team index, flags (1 verified player box, 2 starters, 4 explicit inactive evidence, 8 periods, 16 participants, 32 individual absence evidence), period and full-player unknown-field bitmasks and an optional provider-disagreement mask in the 17-input order. A null appearance is not a missing field. Paired team boxes are guaranteed by the builder for nonpartial archive games. Only explicit inactive-list evidence counts, not generic DNP or injury comments. Period and full verification diagnostics start in 1996–97. Older aggregate records are not treated as failures of modern checks. Full fields encoded upstream as zeros cannot be diagnosed.

The scanner inflates one season, replaces records by game ID with browser facts and adds the upcoming schedule when known. Counts overlap. Player filtering uses recorded appearances, not inferred membership. Update history keeps 24 attempts and up to 128 recent individual retry outcomes in the existing sync record. Added and improved counts describe observed changes; a first overlay for an existing bundled game is not a new game. Freshness and source dates are observations, not completeness cursors. Scheduled games are not incomplete finals. The last known live status may be stale.

**Targeted retrieval.** Use Retry this game for a supported modern ID (2000–01 onward, current NBA team IDs). This runs under the sync lock without rewinding discovery or expanding the newest-first CSV range. It can check a schedule for a missing final, traditional JSON or paired season boxes, summary JSON for lines and inactives, then rotations and season play-by-play. It reuses downloaded season bytes for up to ten minutes in the same tab. Historical repairs don't enroll a whole season in automatic backfill. Valid changes publish to the shared game overlay before optional enrichment. Unavailable sources, unconfirmed games, conflicting clocks, player sums or lineups may require later upstream corrections. A 404 or an absent event run describes the checked source only.

**October 25, MEM 123 at SAC 112 (0022600118).** The original archive included the final, full boxes, starters and lines, but neither individual period box. Replaying the SportsDataverse NBA events reproduced a player scoring failure, not a missing event feed. [NBA plays](https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-stats-raw/main/nba_stats/json/playbyplayv3/2027/0022600118.json), the traditional JSON snapshot and [ESPN](https://www.espn.com/nba/playbyplay/_/gameId/401909867) showed Boozer 16, Coward 15. The bundled full boxes and [official rotation points](https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-stats-raw/main/nba_stats/json/gamerotation/2027/0022600118.json) agree on 14 and 17. The fourth-quarter stints are entirely inside Q4 and directly report 2 and 4 points, respectively. We cannot identify the disputed shot or prove the exact original import snapshot. Older bundled omissions were not in the browser retry queue.

Replay now permits direct whole-stint scoring only with verified rotation clocks and margins, explicit stint points totaling the full player score, and all existing team-period and player scoring checks. No spanning stint is apportioned. Disputed shooting and other unreconciled inputs remain null, including LaVine's turnovers. The rebuilt game has both teams' four periods; LaVine scored four in Q1. The December 27 OKC–HOU and UTA–SAC pairs also replayed successfully. Before 7.1, eight games still lack at least one side's periods, 13 have an unverified player box, 102 have partial period fields and 52 lack confirmed inactive evidence on at least one side. For ATL–OKC 0022600265 the cached substitution description at 6:44 of Q1 was blank; no player was guessed.

To repeat the **incremental** step on a pre-repair archive, run from the root with matching SportsDataverse season Parquets, Node 20+ and Python. [replay_games.cjs](../tools/replay_games.cjs) reuses the application verifier. Only IDs missing both period boxes and having complete full boxes qualify. Reapply after a full rebuild if needed; skip already recovered IDs.

```sh
python3 tools/build_games.py --repair /cache/nba_play_by_play_2027.parquet /cache/game_rotations_2027.parquet 22600118 22600446 22600451
```

## Automatic reconciliation

**Feature 6.2 (January 1, 2027, Eastern).** The same file can now read the [upstream NBA Stats JSON store](https://github.com/sportsdataverse/hoopR-nba-stats-raw) directly. No extra setup, scheduled job, proxy or release download. The data are published in batches, not guaranteed within two hours. Latest seen means at least one game, not complete coverage. Keep the same profile and file path; **Retry missing data** revisits saved gaps.

| Browser source | Use and observed latest coverage at the check |
|---|---|
| [Moore ranges](https://www.kaggle.com/api/v1/datasets/download/eoinamoore/historical-nba-data-and-player-box-scores/Games.csv) (also TeamStatistics.csv and PlayerStatistics.csv) | Dec 31 finals, both boxes, appearances, DNP/DND comments, corrections |
| [NBA season mirror](https://github.com/sportsdataverse/hoopR-nba-stats-data/tree/main/nba_stats) | Raw main under nba_stats: schedules/parquet/nba_schedule and pbp/parquet/nba_play_by_play through Dec 30 finals/events. game_rotations, game_rosters, team_boxscores and player_boxscores (each under NAME/parquet/NAME) through Dec 29. Append _YEAR.parquet with season end year. |
| [Per-game store](https://github.com/sportsdataverse/hoopR-nba-stats-raw/tree/main/nba_stats/json) | Raw GitHub path nba_stats/json/ENDPOINT/YEAR/PADDED_ID.json. gamerotation and boxscoresummaryv3 through Dec 30; boxscoretraditionalv3 can fill missing paired boxes. Match game, sides and scores. The apparent period endpoint returned zero points and near-zero minutes for complete quarters; **not used**. |
| [ESPN web scoreboard](https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261231) | Dec 31: all nine final. Only today and yesterday Eastern when schedule games are unresolved. Require one matched NBA schedule entry, both ESPN team IDs in venue order, completed postgame status, winner flags and valid final. No player or team box inferred. The other ESPN host (site.api) failed browser CORS. |

**Publication vs access.** Houston's [raw rotation commit](https://github.com/sportsdataverse/hoopR-nba-stats-raw/commit/d61496e6e501db938d94a69db0c086c16e40511d) was dated Dec 31 13:14 UTC. Season rotation and roster release assets updated around 15:09 UTC; Chrome file-origin reads of release downloads, including redirected API assets, failed CORS. The season repository's later commit updated plays but not those Parquets. This was not just a browser cache. NBA CDN still failed and the Stats rotation request timed out. A hosted relay would add maintenance and redistribution obligations without accelerating source publication. No such service is used.

**Retry.** Small supplementary checks are due after 30 minutes on the next normal check with recent gaps, or on newly verified boxes. The per-game fallback covers the recent window only (up to 24 games per pass per category, in pairs). An optional public GitHub main-ref read pins requests and suppresses repeat 404s for that revision for up to three hours. Manual retry bypasses suppression. The default branch still works without the ref API. Network errors back off separately. Apply rotations to cached verified quarter boxes without requiring another season of events. Save availability and these upgrades before event decoding. A named inactive requires an affirmative game/side entry, not merely a missing appearance or an empty list. A participant overrides conflicting absence; DNP, DND and NWT remain separate from official inactive coverage.

**Plus/minus.** Verify continuous five-player clocks, team identities, period participation, full minutes and margins including OT. If exactly one player's stint total conflicts with their verified box, exclude all of that player's margin edges. Require every other margin independently, then that player's only possible value in each participating period is five times team differential minus all the others. Require the full sum too. Never apportion a residual among multiple players. Without valid rotations, allow transfers only between substitution partners at scoring clocks, bounded by the points at that tick. A flow must satisfy the full player totals; transfers conserve the period total. Residual cycles flag cells that could differ across feasible assignments. Leave those unknown even if the original event order happened to match the full total. Verified stints supersede this weaker evidence.

**December 30 results.** Against the 6.1 event-only replay, NOP–DET, WAS–TOR, BOS–CHI, PHI–PHX, NYK–UTA and HOU–GSW respectively had 56, 63, 55, 55, 42 and 50 unknown player-period margins. All 321 filled with both inactive lists in Chrome. Other apparent values could also change: Jabari Smith Jr.'s first quarter was 0 by rotation, not the event-order +2. NYK–UTA ended 115–111 with Knicks quarter differentials +15, −5, −15, +9. Sensabaugh's last stint was marked −2 from 2.4 seconds left to the horn, despite the same-clock Bamba swap, final free throw and re-entry with no later score. His stints totaled +3, not the box +5. The other 19 players reconciled; the unique Utah residuals −3, +8, +3, −3 also agree with the event constraints. No specific ID is special-cased. Dec 31 had full boxes but still lacked events and official inactive lists at this check.

**Feature 6.1 (December 31, 2026).** Reload the rebuilt portable file at the same path and use **Retry missing data** online to revisit saved gaps immediately. No storage reset is needed. The panel separates verified finals from games without final confirmation. The season schedule has no reliable live status, so a blank result alone does not mean scheduled or in progress.

- In 0022600446 (OKC at HOU), “K. Williams” at 4:11 in the first quarter did not match a surname-only alias. Replay now checks first initial and surname within the team. In 0022600451 (UTA at SAC), the fourth-quarter opening five already included Achiuwa for Hunter. Accept this boundary event only with a matching zero-duration, zero-margin outgoing stint and a positive incoming stint. Both games passed the existing clock, score and player checks in the live portable test.
- For synchronized regular-season scoreboards, count unique paired finals through the game by team ID and NBA season code. Require the selected game and agreement with the running games-played count from Moore. Keep existing historical records; do not infer postseason records.
- The December 30 browser mirror still lacked rotations and inactive reports at this check. A separate replay of the cached newer release resolved quarter margins in five games including HOU at GSW; NYK at UTA had conflicting stint margins. This was not a browser download. Retry keeps verified rotation values over weaker event-only results and fills compatible gaps without dropping known fields. No estimates or proxy requests.

**Why it changed.** The original updater stopped at the first previously seen date in PlayerStatistics.csv, appended newer player rows and limited comments, and never updated the team or game indexes. A partially populated date could never recover. Only a non-game startup checked automatically, six hours after success. A game tab synthesized a participant view but had no independent final. That is why a player could have a game absent from both team logs and period searches.

**Sources used in the browser.** No user names, history or database contents are sent. These are public, credential-free reads, not live-game guarantees. No hosted dataset, proxy or local helper is required.

- Moore's [Kaggle dataset](https://www.kaggle.com/datasets/eoinamoore/historical-nba-data-and-player-box-scores) (CC0): newest-first Games, TeamStatistics and PlayerStatistics CSV ranges. Check headers, complete lines and the lower date boundary. Read inclusive dates and revisit IDs. Start at 64 KiB (512 KiB for players), double to 64 MiB per file when needed, 30-second request timeouts. Long gaps also use season schedules and season box files. A malformed or incomplete range is not a successful reconciliation.
- [SportsDataverse NBA Stats](https://github.com/sportsdataverse/hoopR-nba-stats-data/tree/main/nba_stats) (CC BY 4.0): raw GitHub season Parquet tables for schedules, team and player boxes, game rosters (inactive lists), rotations and play-by-play. [SportsDataverse ESPN schedules](https://github.com/sportsdataverse/hoopR-nba-data/tree/main/nba/schedules) provide broadcasts, neutral-site evidence and supplemental line scores only on a completed date, both sides and final-score match. Moore supplies arena, crew and extra team statistics. No season-ending or current-roster substitution.
- December 31, 2026 Chrome file-origin probes succeeded for Moore ranges and raw season files. NBA CDN scoreboard, schedule, box and event calls failed here (HTTP 403 in curl, protocol errors in Chrome); the NBA Stats period call timed out. ESPN site.api reads and GitHub release assets were blocked by browser CORS. The separate site.web integration above was added later. The raw mirror had Dec 30 events but Dec 29 rotations and inactive records. No assumption of two-hour availability: publication can lag overnight or longer. Direct per-game feeds would be smaller and faster if supported. A helper would add setup and uptime requirements, and a scheduled hosted feed would add publishing, maintenance and quota obligations; neither is used.

**Timing.** Online open (including game routes), focus, visibility, reconnect and a one-minute timer check whether work is due. During scheduled windows (noon Eastern onward or before 4 a.m. following a game day) target 15 minutes; otherwise one hour with recent gaps or three hours idle. If schedules fail, use an evening/overnight fallback. Browser throttling, suspension or sleep can delay checks. Nothing runs while closed. A manual check bypasses timers; Retry missing data focuses the supplemental pass on unresolved games. Each failed resource backs off from five minutes exponentially to three hours. Normally at most two downloads run together. The small schedule and final list gate full box reads; revisit details every three hours or for new/incomplete cores, event data for new games, hourly for missing periods or six-hourly for corrections. Browser cache revalidation can avoid retransferring unchanged bytes. The event file is a compressed season, not one request per game (about 8.3 MB in the December test). The worker reads ID runs and selected columns by row group; it returns boxes, not the raw event stream.

**Selection and recovery.** The last schedule pass, not the latest player date, determines catch-up. On reopening after a gap, inspect every intervening season, including at least the previous seven Eastern dates and today. A scheduled game stays unconfirmed until final evidence appears. Use the official date even across midnight; retain pending IDs for reschedules and delayed data. Older gaps get a daily sweep and manual retries. Schedule W/L or a matching Moore winner confirms a non-tied score; both official boxes must match for team log rows. Reconcile clock, counts, shots, rebounds, player turnovers and fivefold margin. Separate team-only turnovers remain extra. A whole corrected participant list replaces stale rows, including departures, by ID. Scores never come from summing appearances. Full boxes publish before event enrichment. Recheck opening fives, substitutions, elapsed time, period end scores, OT ties, margins and player sums; rotations can resolve substitution margins. Reject ambiguous replay, and withhold unreconciled fields, not zeroes. Half selection still requires both quarters and excludes OT. Absence reports remain partial; no entry does not prove someone was active. Pending inactive reports can persist even when a team had no listed inactive player. Some historical periods, game-specific records, jerseys, officials and other extras may remain unavailable.

### Game-day absence evidence

CourtLog adapts [SportsDataverse / hoopR NBA Stats](https://github.com/sportsdataverse/hoopR-nba-stats-data) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The importer combines [NBA inactive lists](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_game_rosters) (BoxScoreSummaryV2 InactivePlayers) with [player box scores](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_player_boxscores) carrying explicit non-appearance comments, including DNP, DND and NWT. It checks game, team and player IDs against the archive, excludes conflicting sides and recorded appearances, and compresses the remaining game/team pairs by player. No membership is inferred between dates. A separate small roster lets you search for listed players before a first recorded appearance.

This snapshot has evidence from November 1, 1996 through December 29, 2026. Coverage is partial, especially before 2005–06 and for some playoff games. A zero-result absence search does not prove a player never sat out. New browser updates can add explicit non-appearance rows, but the feed can omit inactive players. Older player-only caches can be enriched when online data becomes available. Closing gaps requires additional verified game-day reports, not just a season roster.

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
| recent.json | Snapshot coverage dates and comparison hashes for the final eight calendar dates. [recent.py](../tools/recent.py) derives these from processed logs and games, not downloads. |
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

The first played six minutes, scored zero and has unknown differential. The second did not play that period. An absent period means no coverage. The player importer treats 2024-10-01 through 2026-06-30 as M.SS only when all relevant minute fractions in the group have at most two digits (31.4 → 31:40); otherwise it converts decimal fractions × 60. The incremental parser uses the same date-group distinction.

## Persistence and failure boundaries

The IndexedDB database remains **courtlog**, store **updates**. Numeric snapshot keys are read as legacy player-only caches (including explicit side-linked absence evidence); they are not deleted or treated as complete games. Versioned string keys **game:2:ID** hold canonical updates; **sync:2** holds attempts, checks, retry times and snapshot watermark. Matched bundled rows give way to validated corrections, with better existing sections preserved. When the bundled through date changes, reset discovery state, retain newer games, and prefer overlapping verified bundle coverage, merging compatible cached periods when the bundle lacks them. Replacing HTML does not carry browser data to another device.

Open **Data Center** for the latest observed dates, unresolved matchups, storage mode and provider errors. A successful check indicates discovery, not complete coverage. If offline, reconnect; for lag or outage retry later. For memory-only updates, keep the tab open, check site storage permissions and free space, and check again in a persistent profile. Do not clear a working cache to force a refresh. Rebuild only for new software or a deliberate snapshot replacement. No background agent is installed.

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
