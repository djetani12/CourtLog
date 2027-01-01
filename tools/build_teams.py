"""Build team logs from Moore's Games, TeamStatistics and PlayerStatistics CSVs."""
import base64
import csv
import gzip
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

from build_absences import OUT
from build_data import ROOT, compact, indices, teams, source_minutes

DATA = ROOT / 'data'
TYPES = {2: 'Regular Season', 4: 'Playoffs', 5: 'Play-in Tournament'}


def date(row):
    return int(row[1][:10].replace('-', ''))


def team(city, name):
    return indices.get(city+' '+name)


def records(folder, file, header):
    with (folder / (file+'.csv')).open(encoding='utf-8-sig', newline='') as f:
        reader = csv.reader(f)
        fields = next(reader)
        assert all(fields[i] == name for i, name in header.items())
        yield from reader


def schedule(folder, through):
    games = {}
    for r in records(folder, 'Games', {0:'gameId', 10:'winner', 11:'gameType'}):
        gid = int(r[0])
        if TYPES.get(gid//10**7) != r[11] or not r[1] or date(r)>through:
            continue
        home, away = team(*r[2:4]), team(*r[5:7])
        h, a = (int(x or 0) for x in r[8:10])
        if None in (home, away) or home == away or min(h,a)<=0 or h == a:
            continue
        if r[10] != (r[4] if h>a else r[7]) or r[4] == r[7]:
            continue
        assert gid not in games
        games[gid] = (date(r), home, away, r[4], r[7], h, a)
    return games


def boxes(folder, games):
    pairs = defaultdict(list)
    for r in records(folder, 'TeamStatistics', {0:'gameId', 10:'teamScore', 30:'numMinutes', 48:'gameType'}):
        gid = int(r[0])
        if gid not in games:
            continue
        d, tm, opp, tid, oid, pts, allowed = games[gid]
        if r[8]=='0':
            tm, opp, tid, oid, pts, allowed = opp, tm, oid, tid, allowed, pts
        if (r[8] not in ('0','1') or date(r)!=d or r[48] and r[48]!=TYPES[gid//10**7]
                or (team(*r[2:4]), team(*r[5:7]), r[4], r[7]) != (tm, opp, tid, oid)
                or r[9:12] != [str(int(pts>allowed)), str(pts), str(allowed)]):
            continue
        minutes = round(float(r[30] or 0))
        # Some published minutes are sums of rounded or incomplete clocks.
        # If all four periods account for the final, no overtime is needed.
        regulation = all(r[31:35]) and sum(map(int,r[31:35]))==pts
        seconds = minutes*60 if minutes>=240 and (minutes-240)%25==0 else None
        # Early boxes encode untracked categories as zero.
        missing = set()
        if d < 19791001:
            missing.update((18,19))
        if d < 19771001:
            missing.add(28)
        if d < 19731001:
            missing.update((13,14,24,25))
        if d < 19961001 and r[12]=='0':
            missing.add(12)
        if d < 19961001 and not any(int(r[i] or 0) for i in (13,14,28)):
            missing.update((13,14,28))
        if not int(r[15] or 0):
            missing.update((15,12,13,14,24,25,26,28))
        if not int(r[26] or 0):
            missing.update((24,25,26))
        if int(r[24] or 0)+int(r[25] or 0)!=int(r[26] or 0):
            if all(r[i] for i in (24,25,26,53)) and int(r[24])+int(r[25])+int(r[53])==int(r[26]):
                r[26] = str(int(r[24])+int(r[25]))
            else:
                missing.update((24,25))
        for made,attempts in ((16,15),(19,18),(22,21)):
            if int(r[made] or 0)>int(r[attempts] or 0):
                missing.add(attempts)
        # Keep verified final scores, but don't publish contradictory scoring splits.
        if 2*int(r[16] or 0)+int(r[19] or 0)+int(r[22] or 0)!=pts:
            missing.update((16,19,22))
        stats = [None if i in missing or not r[i] else int(r[i])
                 for i in (26,12,14,13,16,15,19,18,22,21,25,24,28,27)]
        pairs[gid].append([d,gid,tm,opp,int(r[8]),seconds,pts,*stats,pts-allowed,allowed,regulation])
    verified = {}
    for gid,pair in pairs.items():
        if len(pair)!=2 or pair[0][4]==pair[1][4]:
            continue
        clocks = {r[5] for r in pair if r[5]}
        regulation = all(r[-1] for r in pair)
        for r in pair:
            r.pop()
            r[5] = 240*60 if regulation else next(iter(clocks)) if len(clocks)==1 else None
        verified[gid] = sorted(pair, key=lambda r:r[4])
    return verified


def participation(folder, pairs, meta):
    # Verify the published participant list against the IDs used by browser searches.
    ids = defaultdict(set)
    for i in range(meta['parts']):
        for pid, packed in json.loads((DATA/f'{i}.json').read_text()).items():
            for d,gid,tm,opp,home,*_ in json.loads(gzip.decompress(base64.b64decode(packed))):
                if gid in pairs and pairs[gid][home][:5]==[d,gid,tm,opp,home]:
                    ids[gid,home].add(int(pid))
    totals = defaultdict(Counter)
    played, missed = defaultdict(list), defaultdict(list)
    # Moore's 2021–22 export leaves comments blank even for listed DNPs.
    # Require an independent explicit status before ignoring such a row.
    documented = set()
    evidence = DATA/'absences.json'
    if evidence.exists():
        for pid, packed in json.loads(evidence.read_text())['logs'].items():
            for gid, tm in json.loads(gzip.decompress(base64.b64decode(packed))):
                if gid in pairs:
                    documented.add((gid, tm, int(pid)))
    with (folder/'player_boxscores_2022.csv').open(encoding='utf-8-sig', newline='') as f:
        for r in csv.DictReader(f):
            if not r['minutes'] and OUT.match(r['comment']):
                documented.add((int(r['game_id']),team(r['team_city'],r['team_name']),int(r['person_id'])))
    for r in records(folder, 'PlayerStatistics', {3:'gameId',15:'numMinutes',37:'comment'}):
        gid = int(r[3])
        if gid not in pairs or not r[2] or r[14] not in ('0','1'):
            continue
        home, pid = int(r[14]), int(r[2])
        box = pairs[gid][home]
        key = gid,home
        sums = totals[key]
        if [int(r[4][:10].replace('-','')),gid,team(*r[5:7]),team(*r[7:9]),home]!=box[:5]:
            sums['bad'] = True
            continue
        minutes = source_minutes(r[15])
        if not minutes and OUT.match(r[37].strip()) and not any(float(x or 0) for x in r[16:35]):
            if gid//10**7==5:
                missed[pid].append([gid,box[2]])
            continue
        if minutes is None and not any(float(x or 0) for x in r[16:35]):
            if (gid,box[2],pid) not in documented:
                sums['bad'] = True
            continue
        if gid//10**7==5:
            played[pid].append(box[:5])
        elif pid not in ids[key]:
            sums['bad'] = True
        else:
            ids[key].remove(pid)
        sums['players'] += 1
        if minutes is None:
            sums['bad'] = True
            continue
        if 20241001<=box[0]<=20260630 and len(r[15].partition('.')[2])<=2:
            minutes = int(minutes)+round(minutes%1*100)/60
        sums['minutes'] += minutes
        for i in (16,20,21,26,27,34):
            sums[i] += int(float(r[i] or 0))
    for gid,pair in pairs.items():
        for home,box in enumerate(pair):
            s = totals[gid,home]
            # Some feeds truncate each clock to whole minutes rather than rounding.
            complete = (box[0]>=19961001 and not s['bad'] and not ids[gid,home]
                        and s['players']>=5 and box[5] is not None
                        and -s['players'] < s['minutes']-box[5]/60 <= s['players']/2
                        and [s[i] for i in (16,20,21,26,27,34)] ==
                        [box[6],box[12],box[11],box[16],box[15],5*box[21]])
            box.append(int(complete))
        for box in pair:
            box.append(pair[1-box[4]][23])
    return played, missed


def build(folder):
    meta = json.loads((DATA/'index.json').read_text())
    assert meta['teams']==teams
    games = schedule(folder, meta['through'])
    pairs = boxes(folder, games)
    print('Excluded:', sorted(games.keys()-pairs.keys())[:10])
    print(len(games), 'finals;', len(pairs), 'paired;', Counter(g//10**7 for g in pairs))
    played, missed = participation(folder, pairs, meta)
    logs = defaultdict(list)
    for pair in pairs.values():
        for row in pair:
            logs[row[2]].append(row)
    dates = [pair[0][0] for pair in pairs.values()]
    assert max(dates)==meta['through'] and all(logs[i] for i in range(30))
    print(min(dates),max(dates),Counter(r[23] for log in logs.values() for r in log if r[0]>=20181001))
    packed = {i:base64.b64encode(gzip.compress(compact(sorted(log)).encode(), mtime=0)).decode()
              for i,log in sorted(logs.items())}
    result = dict(first=min(dates),through=max(dates),logs=packed,played=played,missed=missed)
    (DATA/'teams.json').write_text(compact(result))


if __name__=='__main__':
    build(Path(sys.argv[1]))
