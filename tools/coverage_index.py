"""Season directory for local diagnostics. No player names, rows or remote reads."""
import base64
import gzip
import json
from collections import defaultdict
from build_games import read, unpack, DATA
from build_data import compact


def mask(row):
    return sum(1 << i for i, value in enumerate(row) if value is None)


def build():
    seasons = defaultdict(list)
    fields = defaultdict(int)
    for part in range(read('index')['parts']):
        for packed in read(part).values():
            for date, gid, team, opp, h, *row in unpack(packed):
                if date >= 19961001 and None in row:
                    fields[gid, h] |= mask(row)
    for part in range(64):
        for packed in read(f'games/{part}').values():
            for key, game in unpack(packed).items():
                gid = int(key)
                year = gid // 100000 % 100
                start = 2000 + year if year < 46 else 1900 + year
                sides = []
                for h, s in enumerate(game['sides']):
                    periods = s.get('periods', [])
                    flags = (int(bool(s['complete'])) + 2 * (len(s['starts']) == 5)
                             + 4 * bool(s.get('inactive') or 'Inactive' in s['out'].values())
                             + 8 * bool(periods and len(periods) == len(game['lines'][h]))
                             + 16 * bool(s['ids']) + 32 * bool(s['out']))
                    unknown = 0
                    for period in periods:
                        for row in period:
                            if row and None in row:
                                unknown |= mask(row)
                    full = fields.get((gid, h), 0)
                    for row in s.get('full', []):
                        full |= mask(row)
                    side = [s['team'], flags, unknown, full]
                    if s.get('conflicts'):
                        side.append(sum(1 << i for i in s['conflicts']))
                    sides.append(side)
                seasons[start+1].append([gid, game['date'], int(bool(game.get('partial'))),
                                         int(bool(game.get('lines'))), *sides])
    data = {year: base64.b64encode(gzip.compress(compact(sorted(rows)).encode(), mtime=0)).decode()
            for year, rows in sorted(seasons.items())}
    (DATA/'coverage.json').write_text(compact(data))
    print('Indexed', sum(map(len, seasons.values())), 'games in', len(data), 'seasons')


if __name__ == '__main__':
    build()
