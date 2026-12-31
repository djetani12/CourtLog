"""Join SportsDataverse NBA inactive lists and box scores to the local archive.

See README for attribution and cache instructions. Only explicit, game-specific
evidence is retained; no interpolation between appearances or roster stints.
"""
import argparse
import base64
import csv
import gzip
import json
import re
import subprocess
import time
from collections import defaultdict
from pathlib import Path

from build_data import ROOT, compact

DATA = ROOT / 'data'
BASE = 'https://github.com/sportsdataverse/sportsdataverse-data/releases/download/nba_stats_'
# Team IDs are franchise IDs. Resolve historical labels only within the actual
# game, never by assigning a player to the franchise they play for today.
FORMER = {'NJN': 'BKN', 'NOH': 'NOP', 'NOK': 'NOP', 'SEA': 'OKC',
          'VAN': 'MEM', 'WSB': 'WAS'}
OUT = re.compile(r'^(DNP|DND|NWT|DNT|Inactive|Injured|INJ|Did Not (Dress|Travel|Play)|'
                 r'Not With Team)(?:\b|_)', re.I)


def load_schedule(meta):
    codes = [t[0] for t in meta['teams']]
    franchises = {code: 1610612737 + i for i, code in enumerate(codes[:30])}
    games = {}
    for part in range(meta['parts']):
        chunk = json.loads((DATA / f'{part}.json').read_text())
        for pid, encoded in chunk.items():
            for date, gid, team, opp, *_ in json.loads(gzip.decompress(base64.b64decode(encoded))):
                if date < 19931001:
                    continue
                if gid not in games:
                    sides = {franchises.get(FORMER.get(codes[t], codes[t])): t for t in (team, opp)}
                    games[gid] = (sides, set(), date)
                games[gid][1].add(int(pid))
    return games


def source(cache, kind, year, download):
    path = cache / f'{kind}_{year}.csv'
    if not path.exists() and download:
        temp = path.with_suffix('.part')
        subprocess.run(['curl', '-fsSL', '--connect-timeout', '10', '--max-time', '60',
                        BASE + kind + '/' + path.name, '-o', temp], check=True)
        time.sleep(0.5)
        temp.replace(path)
    with path.open(encoding='utf-8-sig', newline='') as stream:
        rows = csv.DictReader(stream)
        fields = {'game_id', 'team_id', 'season'}
        fields.add('first_name')
        fields.update({'person_id', 'family_name', 'comment', 'minutes'} if kind == 'player_boxscores'
                      else {'player_id', 'last_name'})
        if not fields.issubset(rows.fieldnames or []):
            raise ValueError(f'Unexpected schema: {path}')
        for row in rows:
            game = row['game_id']
            if not re.fullmatch(r'00[24]\d{7}', game):
                continue
            if int(row['season']) != year or int(game[3:5]) != (year-1) % 100:
                raise ValueError(f'Unexpected game {game} in {path}')
            yield int(game), row


def build(cache, download):
    meta = json.loads((DATA / 'index.json').read_text())
    games = load_schedule(meta)
    players = {p[0] for p in meta['players']}
    known_names = {name.casefold() for p in meta['players'] for name in (p[1], p[8]) if name}
    last = meta['through'] // 10000 + (meta['through'] % 10000 >= 1001)
    evidence = defaultdict(list)
    names = {}
    for year in range(1994, last+1):
        missing = defaultdict(set)
        for kind in ('player_boxscores', 'game_rosters'):
            if kind == 'game_rosters' and year < 1997:
                continue
            for gid, row in source(cache, kind, year, download):
                if gid not in games:
                    continue
                sides, played, _ = games[gid]
                team = sides.get(int(row['team_id']))
                pid = int(row.get('person_id') or row.get('player_id') or 0)
                if team is None or pid <= 0:
                    continue
                if kind == 'player_boxscores':
                    if row['minutes'].strip():
                        played.add(pid)
                        continue
                    if not OUT.match(row['comment'].strip(' "')):
                        continue
                # game_rosters is BoxScoreSummaryV2.InactivePlayers, not a season roster.
                if pid not in players:
                    name = (row['first_name'] + ' ' + (row.get('family_name') or row.get('last_name') or '')).strip()
                    # A few historic lists use a different ID for a known name.
                    # Do not fabricate a second identity or merge by name.
                    if not name or name.casefold() in known_names:
                        continue
                    names.setdefault(pid, name)
                missing[gid, pid].add(team)
        for (gid, pid), teams in missing.items():
            if len(teams) == 1 and pid not in games[gid][1]:
                evidence[pid].append([gid, teams.pop()])
    if not evidence:
        raise ValueError('No matching absence evidence')
    dates = [games[g][2] for pairs in evidence.values() for g, _ in pairs]
    # A rookie can be listed as inactive before ever playing an NBA game.
    # These extra identities are not appearances and do not change data/index.json.
    reserves = []
    for pid, name in sorted(names.items()):
        if pid in evidence:
            entries = sorted((games[g][2], t) for g, t in evidence[pid])
            last, team = entries[-1]
            reserves.append([pid, name, team, '', '', entries[0][0], last, 0, ''])
    packed = {pid: base64.b64encode(gzip.compress(compact(sorted(pairs)).encode(),
              compresslevel=6, mtime=0)).decode() for pid, pairs in sorted(evidence.items())}
    output = DATA / 'absences.json'
    output.write_text(compact(dict(first=min(dates), through=max(dates), logs=packed)), encoding='utf-8')
    (DATA / 'reserves.json').write_text(compact(reserves), encoding='utf-8')
    print(len(dates), 'confirmed non-appearances for', len(packed), 'players,',
          min(dates), 'to', max(dates), '•', output.stat().st_size, 'bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path, help='External directory for season CSVs')
    parser.add_argument('--download', action='store_true', help='Fetch only missing files')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    build(args.cache, args.download)
