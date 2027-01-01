"""Build the local NBA archive from the CC0 PlayerStatistics and Players files."""
import ast
import base64
import csv
import gzip
import itertools
import math
import json
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data"
TEAMS = """ATL Atlanta Hawks
BOS Boston Celtics
CLE Cleveland Cavaliers
NOP New Orleans Pelicans
CHI Chicago Bulls
DAL Dallas Mavericks
DEN Denver Nuggets
GSW Golden State Warriors
HOU Houston Rockets
LAC Los Angeles Clippers
LAL Los Angeles Lakers
MIA Miami Heat
MIL Milwaukee Bucks
MIN Minnesota Timberwolves
BKN Brooklyn Nets
NYK New York Knicks
ORL Orlando Magic
IND Indiana Pacers
PHI Philadelphia 76ers
PHX Phoenix Suns
POR Portland Trail Blazers
SAC Sacramento Kings
SAS San Antonio Spurs
OKC Oklahoma City Thunder
TOR Toronto Raptors
UTA Utah Jazz
MEM Memphis Grizzlies
WAS Washington Wizards
DET Detroit Pistons
CHA Charlotte Hornets
BAL Baltimore Bullets
BUF Buffalo Braves
CAP Capital Bullets
CHA Charlotte Bobcats
CHP Chicago Packers
CHZ Chicago Zephyrs
CIN Cincinnati Royals
FTW Ft. Wayne Zollner Pistons
KCK Kansas City Kings
KCO Kansas City-Omaha Kings
MLH Milwaukee Hawks
MNL Minneapolis Lakers
NJN New Jersey Nets
NOH New Orleans Hornets
NOJ New Orleans Jazz
NYN New York Nets
NOK Oklahoma City Hornets
PHW Philadelphia Warriors
ROC Rochester Royals
SDC San Diego Clippers
SDR San Diego Rockets
SFW San Francisco Warriors
SEA Seattle SuperSonics
STL St. Louis Hawks
SYR Syracuse Nationals
TRI Tri-Cities Blackhawks
VAN Vancouver Grizzlies
WSB Washington Bullets"""
teams = [line.split(" ", 1) for line in TEAMS.splitlines()]
indices = {name: i for i, (code, name) in enumerate(teams)}
indices['LA Clippers'] = indices['Los Angeles Clippers']


def load_bios(bios, names):
    # Extract literal records only. Never execute downloaded Python.
    accents = {}
    if names:
        for node in ast.parse(Path(names).read_text(encoding="utf-8")).body:
            if isinstance(node, ast.Assign) and getattr(node.targets[0], 'id', '') == 'players':
                accents = {str(rec[0]): rec[3] for rec in ast.literal_eval(node.value)}
    info = {}
    with open(bios, encoding='utf-8-sig', newline='') as f:
        for r in csv.DictReader(f):
            pid = r['personId']
            pos = '-'.join(p[0].upper() for p in ('guard','forward','center') if r[p]=='1')
            info[pid] = [accents.get(pid, ''), r['jersey'], pos]
    return info


def source_minutes(value):
    try:
        minutes = float(value)
    except (ValueError, TypeError):
        return None
    return minutes if math.isfinite(minutes) and minutes >= 0 else None


def parse_rows(rows):
    # Some seasons use M.SS (e.g. 31.4 = 31:40). Newer data is decimal minutes.
    rows = [r for r in rows if r[4] and r[3].zfill(10)[2] in '24']
    if not rows:
        return
    date = int(rows[0][4][:10].replace('-', ''))
    clock = 20241001 <= date <= 20260630 and all(len(r[15].partition('.')[2]) <= 2 for r in rows)
    # Older score sheets sometimes omit whole fields. Don't count missing columns as zeros.
    missing = set()
    if date < 19961001:
        missing.add(34)
        for ix in (15,17,20,26,29,31):
            if not any(float(r[ix] or 0) for r in rows):
                missing.add(ix)
        if 29 in missing:
            missing.add(30)
        if date < 19731001 or (date < 19831001 and not any(float(r[18])+float(r[19]) for r in rows)):
            missing.update([18,19])
        if date < 19771001:
            missing.add(33)
        if date < 19791001:
            missing.update([23,24])
    for r in rows:
        if not r[2]:
            continue
        minutes = source_minutes(r[15])
        # A comment cannot erase a recorded clock or a statistical event.
        # An all-zero explicit clock can mean a sub-minute game in rounded eras.
        if not minutes and not any(float(k or 0) for k in r[16:35]):
            if minutes is None or date >= 20241001 or r[37].strip().upper().startswith(('DNP','DND','NWT','INACTIVE')):
                continue
        seconds = None if minutes is None else int(minutes)*60 + round(minutes % 1 * (100 if clock else 60))
        team = indices[r[5]+' '+r[6]]
        opp = indices[r[7]+' '+r[8]]
        stats = [None if j in missing or not r[j] else int(float(r[j]))
                 for j in (16,31,17,19,18,21,20,24,23,27,26,30,29,33,32,34)]
        game = [date, int(r[3]), team, opp, int(r[14]), None if 15 in missing else seconds, *stats]
        yield r[2], (r[0]+' '+r[1]).strip(), game


def compact(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',',':'))


def build(stats, bios, names=None):
    info = load_bios(bios, names)
    games = defaultdict(list)
    aliases = {}
    with open(stats, encoding='utf-8-sig', newline='') as f:
        reader = csv.reader(f)
        header = next(reader)
        assert header[15] == 'numMinutes' and header[34] == 'plusMinusPoints'
        for _, group in itertools.groupby(reader, key=lambda r:r[3]):
            for pid, name, g in parse_rows(group):
                aliases.setdefault(pid, name)
                games[pid].append(g)
    chunks = [{} for _ in range(64)]
    players = []
    for pid, log in games.items():
        log.sort()
        name, jersey, pos = info.get(pid, ['', '', ''])
        alias = aliases[pid] if aliases[pid] != name else ''
        players.append([int(pid), name or alias, log[-1][2], jersey, pos,
                        log[0][0], log[-1][0], len(log), alias if name else ''])
        packed = gzip.compress(compact(log).encode(), compresslevel=6, mtime=0)
        chunks[int(pid) % len(chunks)][pid] = base64.b64encode(packed).decode()
    players.sort(key=lambda p:(p[6],p[7]),reverse=True)
    meta = dict(teams=teams, players=players, through=players[0][6], parts=len(chunks))
    OUT.mkdir(exist_ok=True)
    for i, chunk in enumerate(chunks):
        (OUT/f'{i}.json').write_text(compact(chunk), encoding='utf-8')
    (OUT/'index.json').write_text(compact(meta), encoding='utf-8')
    print(len(players), "players,", sum(len(log) for log in games.values()), "appearances through", meta['through'])


if __name__ == "__main__":
    build(*sys.argv[1:])
