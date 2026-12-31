# CourtLog milestones

Git author dates, oldest first. These are development checkpoints, not numbered releases. [Current handoff](PROJECT_HANDOFF.md)

| Date | Commit | Milestone and limits |
|---|---|---|
| 2026-12-30 | [0a0a1b9](https://github.com/djetani12/CourtLog/commit/0a0a1b946e00b75c7c2d602bff93157e0cf2d137) | **Initial NBA application.** Static UI, shared statistics and archive modules, player importer, processed logs, artwork, browser updates, portable packaging and tests. Player history varies by era. |
| 2026-12-30 | [02ddc5a](https://github.com/djetani12/CourtLog/commit/02ddc5a320777a431395d46533924361c96f304d) | **1 · Advanced player filters.** Added venue, matchup and absence selection, evidence builder, absence and reserve indexes and packaging support. Missing reports cannot prove absence. |
| 2026-12-30 | [12e0fdb](https://github.com/djetani12/CourtLog/commit/12e0fdb054f799013a9662104a06abb766cb338c) | **2 · Team statistics.** Added team resolution, records, logs and availability modes; new team builder and compressed paired finals with play-in evidence. Player updates cannot extend team coverage. |
| 2026-12-30 | [d4f63c0](https://github.com/djetani12/CourtLog/commit/d4f63c07e21b5ea5cd6e6f00f2086b472de4c589) | **3 · Homepage and ordering.** Changed markup, styling and UI state to open on recent searches and reset logs newest first. No archive change. History depends on browser storage. |
| 2026-12-31 | [ec3b16f](https://github.com/djetani12/CourtLog/commit/ec3b16f123464946308a82ea9fad4d73e9284fb6) | **4 · Internal games.** Added game renderer, hash navigation, season fetcher, event processing, game builder and embedded shards for summary and period boxes. Unverified lineups and splits stay unavailable. |
| 2026-12-31 | [2411b72](https://github.com/djetani12/CourtLog/commit/2411b72744de6d657a2a1d4da514812eb6c23f88) | **5 · Player quarter and half logs.** Extended parser, selection, controls, summary math, history and export. Reused existing game data without new datasets. Partial coverage; regulation halves exclude OT. |
| 2026-12-31 | Feature 6 | **6 · Unified automatic NBA updates.** Replaced date-only player appends with game-keyed discovery, validated paired team and player boxes, replayed period splits, absence reports, corrections and retries. Migrates older player-only browser caches, coordinates tabs and reports coverage in Data Updates. Public season mirrors may lag, fields can remain unknown, and closed files do not update. |
| 2026-12-31 | Feature 6.1 | **Update reliability.** Recovered both December 27 quarter boxes via verified replay, restored synchronized regular-season records and separated final and supplementary gaps from unconfirmed games. [Provider limits](DATA_GUIDE.md#automatic-reconciliation). |
