# Search engine and statistical rules

[Stats](../stats.js) is deterministic JavaScript, not an AI service. Queries stay on device. Start with the subject; add qualifiers, then repeat a keyword for each additional person.

| Intent | Example |
|---|---|
| Basic player / team | `Steph Curry` · `LAL record` |
| Custom count / career | `Joker last 137 games` · `LeBron James career` |
| Regular / postseason / play-in | `Luka regular season` · `Celtics playoffs` · `Stephen Curry play-in` |
| Home / road | `Lakers last 25 at home` · `KD past 12 road games` |
| Opposing team / player | `Luka against Warriors` · `Luka vs Stephen Curry` |
| Specific team and opponent | `Luka vs GSW vs Stephen Curry` |
| Teammate plays / sits | `Steph with Draymond Green` · `Steph without Draymond Green` |
| Opponent plays / sits | `Lakers vs Warriors with Stephen Curry` · `Lakers vs GSW without Stephen Curry` |
| Both sides | `Lakers without Luka Doncic vs Warriors with Stephen Curry` |
| Quarters | `Steph Q1` · `Steph 2Q` · `Steph third quarter` · `Steph 4th quarter` |
| Halves and filters | `Luka first half playoffs` · `Luka 2H with Austin Reaves vs Warriors without Stephen Curry` |

Examples specify selection rules, not guaranteed matches.

## From words to IDs

1. parse removes one period phrase before counting numbers. Q1/1Q, H1/1H, ordinal words and full game are recognized. A single positive safe integer sets N; career or all games means no count limit. Multiple counts, count plus career, conflicting venues or multiple periods yield errors. “All game types” sets eligibility, not count.
2. It extracts season and venue terms, removes filler such as stats, last and games, and splits at vs/versus/against, with or without. The first matchup switches subsequent conditions to the opponent. “vs” does not mean home in input; in output vs means home and @ means away.
3. normalize lowercases, decomposes accents, folds letters such as ł and ø, and strips nonalphanumerics. find checks names, archive aliases and ID-based shortcuts (LBJ, Joker, SGA, Steph). Exact outranks prefix then substring; recency and appearance count help rank ties. teamMatches checks exact or prefix keys including current locations, nicknames and codes, plus full historical names. Use LAL or LAC rather than LA. Clubs are not merged across relocations.
4. resolve compares team and player candidates; resolveTeam handles club subjects. An exact team can take priority in a matchup. Ambiguous slots offer up to six choices; pick a specific Curry rather than assuming a surname. A pick binds one slot without losing other terms. The resolved query uses id for players or subject for teams, team for an opposing club and opponent for a direct opposing player. Conditions carry player ID, kind and side; older single absences use absent and side.

| Subject | Default count | Default types |
|---|---:|---|
| Full player, no matchup | 50 | Regular (002) |
| Full player with matchup | 50 | Regular + playoffs (004) |
| Player quarter or half | 50 | 002 + 004 + play-in (005) |
| Team | All qualifying | 002 + 004 + 005 |

Explicit menu choices override defaults and survive period switches. Use regular, playoffs/postseason, both, play-in or all game types. Play-in plus just one other type is invalid. Career removes N, not the season filter. No team split logs, OT-only player search, arbitrary stat thresholds, date ranges or general basketball question answering. Use at most one direct opposing club and one direct opposing player; don't repeat a player in conflicting roles.

## Eligibility, not inference

[Archive](../archive.js) merges eligible play-ins by game ID. Stats.selectTeam checks type, venue, club and every condition on the same game before taking N. Match on game ID and date; require the same teams and venue for teammates or reversed teams and opposite venue for opponents. A direct opposing player must play. This does not establish shared court time.

| Evidence example | Consequence |
|---|---|
| Green listed inactive for Golden State, no appearance | Confirmed without on that side; a recorded appearance wins over conflicting evidence |
| Verified Lakers side lacks a player between their first and last archived games, even before a trade | Team-only **Did not play for team** can match; even playing for the other side can qualify. Not evidence of injury or membership. |
| No box row and no explicit status | Not confirmed absent. An unverified side also fails the broader test. |
| Six minutes, zero points | Appearance counts, including for with |
| Played Q2, null Q1 row | Does not qualify for Q1; qualifies for 1H if both boxes exist |
| Q1 present, Q2 box missing | No verified 1H; report missing coverage, not a scoreless half |

Availability remains whole-game even in split logs. For player selection, scan newest qualifying candidates across trades and seasons until N usable appearances or exhaustion. A missing split is skipped separately from verified nonparticipation. New and reopened logs start newest first. Sorting (including team RESULT by margin) only reorders this sample. History stores resolved filters and count, not sorted rows; CSV follows the table with its summary rows.

## Math

- **MIN** = summed seconds / 60. Average divides by appearances before rounding. **PTS** is recorded scoring, **REB** recorded total rebounds (OREB offensive, DREB defensive), **AST** credited assists. Use the supplied counts, not estimates from other fields. STL, BLK and PF are steals, blocks and personal fouls.
- **FG%, 3P%, FT%** = 100 × summed makes / summed attempts for that shot type. One game at 1/1 and another at 1/9 give 2/10 = 20%, not the unweighted 55.6%. **TS%** = 100 × ΣPTS / (2 × (ΣFGA + 0.44 × ΣFTA)). Zero attempts for a rate's denominator give —; 0/4 gives 0.0%.
- **+/−** is recorded scoring differential while the player was on court, not necessarily the final margin. Team margin is points for minus against. Positive margins count as wins; losses = selected games minus wins. Winning percentage is wins / games shown as a three-decimal fraction (15/25 → .600), undefined for no games.
- **TOV** in player rows excludes separate team-only turnovers. Don't force summed player turnovers to equal Team Stats. Use official team boxes for full games.
- **1H** adds Q1 and Q2; **2H** adds Q3 and Q4. Ignore a verified nonappearance, propagate an unknown field from a played quarter, then recompute rates. Full games include OT; game boxes can show OT separately.
- **summarize** sums the 17 inputs and propagates any missing value through that field's total, average and dependent rates. Team trailing fields are not stats. **periodSummary** instead divides each known sum by its own known count; no known values means —. Each rate uses only rows complete for all its inputs. Average and Total share aggregate rates. **format** rounds ordinary counts and minutes to integers, averages and percentages to one decimal; missing/nonfinite values display —. Provider placeholders may still look like genuine zeros.
