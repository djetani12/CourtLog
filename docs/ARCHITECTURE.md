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
  Feed[Optional online player CSV] --> Archive
```

## Layers and dependencies

| Layer | Components | Internet |
|---|---|---|
| Runtime | HTML, CSS, plain JavaScript, DOM, promises, Fetch, Blob/object URLs, Base64, gzip DecompressionStream, browser storage | No for local logs; optional for Kaggle updates, missing NBA photos and external links |
| Distribution | Python 3.10+ standard library for packaging or loopback http.server | No after checkout |
| Data preparation | Python CSV, JSON, gzip, Base64 and other standard modules; curl for season downloads; DuckDB for first Parquet extraction | Providers needed for new inputs, not cached processing |
| Verification | Node.js 20+ built-in tests; Playwright and Chromium for browser flows | Installation may need network, snapshot tests do not need live providers |
| Optional workflow | Git for version control, npm for temporary Playwright setup, VS Code for editing | Remote sync and downloads only |

## Execution order

[index.html](../index.html) provides controls and view containers; [style.css](../style.css) handles layout, scrolling and sticky cells. Classic scripts execute in this order:

1. [stats.js](../stats.js) defines Stats: normalization, parsing, resolution, selection, columns, rates, summaries and formatting. Also exported for Node tests.
2. [archive.js](../archive.js) defines Archive, detects embedded JSON and manages data, artwork and updates. See [data guide](DATA_GUIDE.md) for each builder and schema.
3. [game.js](../game.js) defines GamePage: hash resolution and rendering Summary, team and period boxes.
4. [app.js](../app.js) wires events, loads history, and calls start. It disables input during Archive.init, reads metadata, reserves and picture inventory, tries the saved delta, builds the roster, reports coverage, registers hashchange and calls route. Without a game hash, showHome displays recent searches without running one.

## Trace a search

**Stephen Curry last 25 games first quarter at home without Draymond Green**

1. search sends text to Stats.parse. Extracting the period first prevents the quarter number from becoming a count. Result: 1Q, home, 25, implicit all types, subject-side without.
2. Stats.resolve uses roster keys and any menu picks. Curry is 201939, Green 203110. This single absence uses the compatible absent/side form; Archive.playerSelection converts it to a condition.
3. run assigns a request token. Archive.games reads the primary log, merging browser rows by game ID. All types also loads the team index for play-ins. Green's log and absence evidence establish full-game status.
4. Stats.selectTeam runs on Curry's appearance rows with n set to null. Reject road games and those without confirmed teammate absence. No first-quarter Green test is made.
5. Scan newest candidates in batches of up to 64. Check game date and both teams, then use Stats.periodStats on Curry's aligned row. Skip missing coverage and nonappearances separately. Stop at 25 qualifying rows or exhaustion.
6. run reverses chronological selection for display, computes Stats.stats and Stats.periodSummary, calls renderProfile and renderTable for nonempty results and records the resolved query. Fewer than 25 is valid. Empty selections clear previous rows.

## State, routing and concurrency

- Team subjects (including index zero) take Archive.teamSelection, which unpacks one club and relevant players, caps evidence at the team snapshot and uses Stats.record. Ordinary full player rows bypass period reads.
- A newer request invalidates stale completions; player scans check activity between batches. If Archive.through changes during selection, run retries. Concurrent update clicks are guarded. A changed update reruns an idle current log without adding history. Online automatic checks occur on non-game startup after more than six hours, not on a continuous timer.
- saveHistory keeps up to 15 recent resolved queries under localStorage key courtlog-searches. Sorting changes displayed rows, not the selected sample. playerCSV and teamCSV format that order plus Average and Total. Clear all clears history, not the IndexedDB courtlog database (updates store keyed by bundled through date).
- Normal new-tab noopener links carry a padded hash. route clears current query state, resolves the ID, awaits Archive.game and checks the token before GamePage.render. It can report unknown IDs or load failures without needing an opener. Game hydration matches date, ID, sides and venue; mismatched totals or missing expected rows fail rather than fabricate a box. Player-only deltas can produce partial views. Period tab switches reuse loaded data.

## Two paths to the same bytes

Source mode fetches JSON on demand and caches player chunks, indexes and game requests. gameGroup caches up to 64 shards and 24 inflated groups. The portable file still has to be read per tab: lazy decompression does not mean a small download.

[package.py](../tools/package.py) replaces literal stylesheet and script tags, embeds fonts and mark as data URLs, includes the font license, combines player maps, checks log count and embeds artwork as Base64. It places 64 inert games-N JSON blocks and the archive block before Archive runs. The latter is parsed at startup; game shards are parsed on demand. asset creates reusable Blob URLs. Keep tag spelling, order and paths synchronized and verify both modes after edits.
