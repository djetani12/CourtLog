# Architecture

CourtLog is a static browser application. There is no application server, framework, model service, package bundler or remote query database. Two delivery modes share one implementation.

```mermaid
flowchart TD
  Providers[Moore and SportsDataverse] --> Builders[Python archive builders]
  Builders --> Data[Processed JSON]
  Data --> HTTP[Loopback HTTP]
  Data --> Pack[Python packager]
  Source[HTML CSS JS and media] --> HTTP
  Source --> Pack
  Pack --> File[Portable HTML]
  File --> UI[Browser app]
  HTTP --> UI
  UI --> Stats[Stats: parse and calculate]
  UI --> Archive[Archive: select and load]
  Archive --> Stats
  Archive --> Local[Embedded data or local HTTP]
  Archive <--> DB[IndexedDB updates]
  UI <--> History[localStorage history]
  UI --> Game[GamePage]
  UI --> CSV[CSV download]
  Feed[Moore CSV + SportsDataverse Parquet and JSON + ESPN scoreboard] --> Updates
  Updates --> Worker[Local Parquet worker + period replay]
  Worker --> Updates
  Updates --> Archive
```

## Layers and dependencies

| Layer | Components | Internet |
|---|---|---|
| Runtime | HTML, CSS, plain JavaScript, DOM, promises, Fetch, Blob/object URLs, Base64, gzip DecompressionStream, browser storage | No for local logs; optional for Kaggle, SportsDataverse and ESPN updates, missing NBA photos and external links |
| Distribution | Python 3.10+ standard library for packaging or loopback http.server | No after checkout |
| Data preparation | Python CSV, JSON, gzip, Base64 and other standard modules; curl for season downloads; DuckDB for first Parquet extraction | Providers needed for new inputs, not cached processing |
| Verification | Node.js 20+ built-in tests; Playwright and Chromium for browser flows | Installation may need network, snapshot tests do not need live providers |
| Optional workflow | Git for version control, npm for temporary Playwright setup, VS Code for editing | Remote sync and downloads only |

## Execution order

[index.html](../index.html) provides controls and view containers; [style.css](../style.css) handles layout, scrolling and sticky cells. Classic scripts execute in this order:

1. [stats.js](../stats.js) defines Stats: normalization, parsing, resolution, selection, columns, rates, summaries and formatting. Also exported for Node tests.
2. [periods.js](../periods.js) checks line scores, lineups and period sums. [updates.js](../updates.js) adapts provider formats, discovers games and reconciles independent sections. [feed-worker.js](../feed-worker.js) uses the checked-in [Parquet reader](../vendor/parquet.js) to decode season files off the UI thread.
3. [archive.js](../archive.js) defines Archive, detects embedded JSON and manages data, artwork and updates. See [data guide](DATA_GUIDE.md) for each builder and schema.
4. [game.js](../game.js) defines GamePage: hash resolution and rendering Summary, team and period boxes.
5. [center.js](../center.js) decodes coverage flags, combines per-season rows with the canonical overlay and renders Data Center and search diagnostics. The seasonal directory is an inert JSON script in the portable file and fetched only on demand in source mode.
6. [app.js](../app.js) wires events, loads history, and calls start. It disables input during Archive.init, reads metadata, reserves and picture inventory, tries the saved delta, builds the roster, reports coverage, registers hashchange and calls route. The #data and #data/ID routes open diagnostics. With no route, showHome displays recent searches without running one.

## Trace a search

**Stephen Curry last 25 games first quarter at home without Draymond Green**

1. search sends text to Stats.parse. Extracting the period first prevents the quarter number from becoming a count. Result: 1Q, home, 25, implicit all types, subject-side without.
2. Stats.resolve uses roster keys and any menu picks. Curry is 201939, Green 203110. This single absence uses the compatible absent/side form; Archive.playerSelection converts it to a condition.
3. run assigns a request token. Archive.games reads the primary log, merging browser rows by game ID. All types also loads the team index for play-ins. Green's log and absence evidence establish full-game status.
4. Stats.selectTeam runs on Curry's appearance rows with n set to null. Reject road games and those without confirmed teammate absence. No first-quarter Green test is made.
5. Scan newest candidates in batches of up to 64. Check game date and both teams, then use Stats.periodStats on Curry's aligned row. Skip missing coverage and nonappearances separately. Stop at 25 qualifying rows or exhaustion.
6. run reverses chronological selection for display, computes Stats.stats and Stats.periodSummary, calls renderProfile and renderTable for nonempty results and records the resolved query. Fewer than 25 is valid. Empty selections clear previous rows.

## State, routing and concurrency

- Team subjects (including index zero) take Archive.teamSelection, which unpacks one club and relevant players, projects both paired team rows from each verified overlay game and uses Stats.record. Ordinary full player rows bypass period reads.
- A newer request invalidates stale completions. An archive revision, not a date, invalidates in-flight selections. Same-date corrections and period enrichment refresh the current selection without creating history or resetting sort. Game refresh keeps the same selected club, period and horizontal positions; navigating to a different ID starts at Summary.
- After rendering, each tab checks staleness on a one-minute timer, activation and reconnect. When supported, a Web Lock serializes writers and rechecks freshness inside the lock. BroadcastChannel notifies peer tabs to reread committed state. These facilities depend on browser origin and storage policy; separate profiles cannot coordinate. Each publish writes changed game IDs and state together. The final discovery cursor advances only after schedule processing.
- saveHistory keeps up to 15 recent resolved queries under localStorage key courtlog-searches. Sorting changes displayed rows, not the selected sample. playerCSV and teamCSV format that order plus Average and Total. Clear all clears history, not the IndexedDB courtlog database (updates store: legacy numeric keys, sync:2 state and game:2:ID values).
- Normal new-tab noopener links carry a padded hash. route clears current query state, resolves the ID, awaits Archive.game and checks the token before GamePage.render. It can report unknown IDs or load failures without needing an opener. Game hydration matches date, ID, sides and venue; mismatched totals or missing expected rows fail rather than fabricate a box. Legacy and incomplete updates show partial views. Only final evidence can set scores; paired team stats require both boxes. Period tab switches reuse loaded data.

## Incremental data flow

The updater joins current ESPN results to scheduled NBA identities, then reconciles Moore and SportsDataverse boxes. Small game-specific summary and rotation reads fill holes in season tables. The worker replays plays; the same period verifier can upgrade saved boxes directly on the main thread. The publisher passes whole games to Archive. It rebuilds small in-memory player, team, availability and identity indexes from those games, never appending to old query results. An overlay ID supersedes the matching bundled rows, including old participation and play-in evidence. Otherwise selection reads the unchanged historical shards. The recent comparison keys avoid hydrating unchanged recent games from all player chunks. When a corrected full box disagrees with its splits, stale splits are withheld pending replay. Read the [provider and retry rules](DATA_GUIDE.md#automatic-reconciliation).

## Two paths to the same bytes

Source mode fetches JSON on demand and caches player chunks, indexes and game requests. gameGroup caches up to 64 shards and 24 inflated groups. The portable file still has to be read per tab: lazy decompression does not mean a small download.

[package.py](../tools/package.py) replaces literal stylesheet and script tags, embeds fonts and mark as data URLs, includes the font license, combines player maps, checks log count and embeds artwork as Base64. It places 64 inert games-N JSON blocks and the archive block before Archive runs. The latter is parsed at startup; game shards are parsed on demand. asset creates reusable Blob URLs. In source mode the worker imports local scripts; packaging embeds those same bytes as inert text to create a Blob worker offline without file cross-origin reads. Keep tag spelling, order and paths synchronized and verify both modes after edits.
