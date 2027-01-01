"""Small comparison keys so hosted correction checks don't fetch every player shard."""
import base64
import datetime
import gzip
import hashlib
import json
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / 'data'


def read(name):
    return json.loads((DATA / f'{name}.json').read_bytes())


def unpack(value):
    return json.loads(gzip.decompress(base64.b64decode(value)))


def build():
    index = read('index')
    through = index['through']
    start = datetime.datetime.strptime(str(through), '%Y%m%d') - datetime.timedelta(days=7)
    first = int(start.strftime('%Y%m%d'))
    teams = read('teams')
    games = {}
    for packed in teams['logs'].values():
        for date, gid, tm, opp, home, *rest in reversed(unpack(packed)):
            if date < first:
                break
            games.setdefault(gid, [date, None, None])[home+1] = [tm, rest[:17], []]
    for part in range(index['parts']):
        logs = read(part)
        for pid, _, _, _, _, _, last, *_ in index['players']:
            if pid % index['parts'] != part or last < first:
                continue
            for date, gid, tm, _, home, *stats in reversed(unpack(logs[str(pid)])):
                if date < first:
                    break
                if gid in games:
                    games[gid][home+1][2].append([pid, stats])
    hashes = {}
    boxes = periods = roster = rotations = 0
    for group in sorted({gid // 100 for gid in games}):
        shard = read(f'games/{group % 64}')
        for key, g in unpack(shard[str(group)]).items():
            gid = int(key)
            if gid not in games or not all(s.get('complete') for s in g['sides']):
                continue
            if any(s.get('inactive') or 'Inactive' in s['out'].values() for s in g['sides']):
                roster = max(roster, g['date'])
            if g.get('verifiedRotation'):
                rotations = max(rotations, g['date'])
            boxes = max(boxes, g['date'])
            if not all(s.get('periods') for s in g['sides']):
                continue
            periods = max(periods, g['date'])
            for h, side in enumerate(g['sides']):
                rows = games[gid][h+1][2]
                if 'full' in side:
                    rows[:] = zip(side['ids'], side['full'])
                rows.sort()
                assert [r[0] for r in rows] == sorted(side['ids'])
            payload = json.dumps(games[gid], separators=(',', ':')).encode()
            hashes[key] = hashlib.sha256(payload).hexdigest()
    result = dict(through=through, team=teams['through'], availability=read('absences')['through'],
                  boxes=boxes, periods=periods, roster=roster, rotations=rotations, hashes=hashes)
    (DATA / 'recent.json').write_text(json.dumps(result, separators=(',', ':'))+'\n')
    print('Recent comparison keys:', len(hashes), 'through', through)


if __name__ == '__main__':
    build()
