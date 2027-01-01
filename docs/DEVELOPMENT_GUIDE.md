# Development guide

## Restoring CourtLog on a New Computer

Use Git and a current desktop browser. Python 3.10+ is the documented packaging baseline; Node.js 20+ is for tests, not the app. These are shell examples for macOS/Linux. VS Code is optional. Check installed commands first:

```sh
git --version
python3 --version
node --version
git clone --branch main https://github.com/djetani12/CourtLog.git
cd CourtLog
git status --short --branch
git log -1 --oneline
```

Open the folder in VS Code (File → Open Folder or optional `code .`). A source ZIP also works for packaging but lacks Git history. The clone restores HTML/CSS/JS, [tools](../tools), [tests](../tests), documentation, processed [data](../data) including game shards, and [media](../media). No runtime package installation, provider download or archive rebuild is required.

Recreate local tools as needed. Git does **not** restore the generated HTML, browser profile (recent searches and incremental updates), Python environment or external season CSV/Parquet/event caches. Regenerate HTML below; use the original profile/origin for saved state where available. A fresh check can fetch eligible newer rows, not reconstruct arbitrary lost history. Restore matching raw inputs separately only for [data work](DATA_GUIDE.md).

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

## Verify application changes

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

With Playwright available and the server running, isolate the portable file like this:

```sh
isolated=$(mktemp -d)
cp CourtLog.html "$isolated/"
COURTLOG_FILE="$isolated/CourtLog.html" node tests/browser.cjs
```

## Update verification

Run from the project root after packaging, with Playwright configured as above:

```sh
node tests/browser-updates.cjs
# Separate opt-in network integration; not part of deterministic CI:
node tests/live-updates.cjs
```

The first uses fictional fixtures, blocks external traffic and opens standalone tabs in disposable Chrome contexts. Check Web Locks, persisted peer updates, delayed period arrival, retained sort/scroll/history, rollback and denied IndexedDB. The second seeds an old-format player row, uses real public sources for game 0022600476 and compares the final, line scores and scoring plays with ESPN event 401910225. It also checks both Dec 27 regressions, all six Dec 30 games (both inactive lists, player and period margins), and Dec 31 ESPN finals. It repeats the check and reopens offline, including opponent absence filters and quarter/half CSV margins. Set COURTLOG_FILE to the isolated copy for the live run. This live checkpoint assumes the December 29 bundle and available public files; failure is not evidence a deterministic test passed. Never point tests at a personal profile. For release checks also compare recent roster status, individual fields, missing categories and the two team records. Preserve a newer bundle when updating date-sensitive tests.

[recent.py](../tools/recent.py) can regenerate just the recent signatures from an existing matching snapshot: `python3 tools/recent.py`. The game builder calls it automatically. Ordinary packaging needs no npm download. To reproduce the local worker reader after reviewing dependency changes, run `sh tools/vendor-reader.sh` (pinned MIT hyparquet 1.35.4 and fzstd 0.1.1, esbuild 0.28.2, temporary npm directory). Review licenses and diff, then rebuild and run all checks.

## Change checklist

1. Read [AGENTS](../AGENTS.md), [handoff](PROJECT_HANDOFF.md) and the relevant guide. Inspect status and diff. Identify a reproducible query or game and expected rows before editing.
2. Work in source. For a filter, follow parsing, IDs, selection, controls, history, refresh and CSV. For new assets check exact packager substitutions. Keep fixtures outside production.
3. For application changes run Node checks, rebuild, then check source, packaged bytes and real file as above. Compare another player, custom count, playoff availability, newest-first reopening, sticky columns at narrow widths and CSV summaries. For game changes check the isolated copy, original tab, reload, Summary ties, both boxes, OT, missing fields and search from game. Report selection, math, storage and offline impact.
4. Update the relevant guide and [changelog](CHANGELOG.md) for major features. Documentation-only work needs link, command and diff review, not packaging or browser runs.

## Review and publish

Run from the root. Stage explicit paths (example below); inspect both tracked and untracked status. Only commit and push with authorization and on the intended branch.

```sh
git status --short --branch
git diff
git add -- README.md docs/PROJECT_HANDOFF.md
git diff --cached --stat
git diff --cached
git diff --cached --check
git commit -m "docs: refresh project handoff"
git push origin main
git rev-parse HEAD
git ls-remote origin refs/heads/main
```

Compare the last two hashes. If the remote moved, fetch and review divergence; never force-push or discard unrelated edits.

## Troubleshooting

| Symptom | Check |
|---|---|
| No CourtLog.html after clone | Expected ignored output. Pass the explicit filename; otherwise the packager defaults to the parent directory. |
| Blank archive opening index.html | Use HTTP for source. For file restrictions, open the actual generated file in a current browser, not an editor preview. Storage restrictions may prevent persistence. |
| Missing Python or Node | Check PATH with `command -v python3` and `command -v node`; install the required tool from its official distribution and reopen the terminal. |
| Playwright module or browser missing | Use the temporary setup above in the same shell; check NODE_PATH and Chromium or CHROME_BIN. |
| Port occupied | Stop your own server or use another port for manual viewing. Restore 3000 for the standard browser check. |
| Missing years or splits | Compare snapshot date, game type, recorded club and verification rules in the data guide. A gap is not a zero. |
| Update looks stale | Check online status, provider lag, profile, site storage and the help menu check. Inspect pending IDs and use Retry missing data; a feed can lag the final or withhold a field. Don't clear saved data as a first step. |
| Git authentication fails | Check `git remote -v`, account write access and credential manager or SSH setup. Never embed tokens in URLs or docs. |
| Agent session interrupted | Reopen the project, read the handoff, inspect status, staged and unstaged diffs and last commit. Confirm which checks completed; rerun uncertain checks before publishing. |

Keep dependency searches inside this project or dedicated CourtLog test directories. No broad system access or editor configuration changes are needed.
