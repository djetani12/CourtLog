"""Build the game -> participants index and verified period boxes. See README."""
import base64
import csv
import gzip
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from build_absences import OUT
from build_data import compact, source_minutes
from build_teams import DATA, records, schedule
from game_events import extras, recent, rotations, apply_rotations


def unpack(s):
    return json.loads(gzip.decompress(base64.b64decode(s)))


def read(name):
    return json.loads((DATA/f'{name}.json').read_text())


def index_games(folder, meta):
    games = {}
    dates = schedule(folder, meta['through'])
    for packed in read('teams')['logs'].values():
        for d, gid, tm, opp, home, sec, pts, *stats in unpack(packed):
            day, h, a, hid, aid, hp, ap = dates[gid]
            assert (day,(a,h)[home],(h,a)[home],(ap,hp)[home]) == (d,tm,opp,pts)
            g = games.setdefault(gid,dict(date=d,sides=[None,None]))
            g['sides'][home] = dict(team=tm,tid=(aid,hid)[home],pts=pts,ids={},out={},starts=[],
                                    complete=stats[-2],minutes=sec)
    for part in range(meta['parts']):
        for pid, packed in read(part).items():
            for d,gid,tm,opp,home,*row in unpack(packed):
                if gid not in games:
                    sides = [dict(team=i,ids={},out={},starts=[],complete=0,pts=None,tid='',minutes=None)
                             for i in ((opp,tm) if home else (tm,opp))]
                    games[gid] = dict(date=d,sides=sides,partial=True)
                g = games[gid]
                assert g['date']==d and [s['team'] for s in g['sides']]==([opp,tm] if home else [tm,opp])
                g['sides'][home]['ids'][int(pid)] = row
    for pid, packed in read('absences')['logs'].items():
        for gid,tm in unpack(packed):
            for s in games[gid]['sides']:
                if s['team']==tm and int(pid) not in s['ids']:
                    s['out'][int(pid)] = 'Did not play / inactive'
    print('Indexed',len(games),'games;',sum(bool(g.get('partial')) for g in games.values()),'player-only')
    return games


def line_ok(sides, lines):
    if not lines or len(lines[0])<4 or len(lines[0])!=len(lines[1]):
        return False
    return (all(sum(line)==s['pts'] and min(line)>=0 for s,line in zip(sides,lines))
            and all(sum(lines[0][:q])==sum(lines[1][:q]) for q in range(4,len(lines[0]))))


def moore(folder, games):
    for r in records(folder,'Games',{18:'arenaName',21:'officials'}):
        g = games.get(int(r[0]))
        if g and r[1][:10].replace('-','')==str(g['date']):
            g['arena'] = r[18:21]
            g['refs'] = r[21].split(', ') if r[21] else []
    standings = defaultdict(list)
    for r in records(folder,'TeamStatistics',{31:'q1Points',54:'turnoversTeam',55:'ot1Points'}):
        gid = int(r[0])
        g = games.get(gid)
        if not g or g.get('partial') or r[8] not in ('0','1'):
            continue
        s = g['sides'][int(r[8])]
        if s['tid']!=r[4] or s['pts']!=int(r[10]) or g['date']!=int(r[1][:10].replace('-','')):
            continue
        s['line'] = [int(x) for x in r[31:35]+r[55:57] if x] if all(r[31:35]) else []
        if gid//10**7==2:
            standings[r[4],gid//100000].append((g['date'],gid,s,int(r[9]),r[45:47]))
        if g['date']>=19961001:
            s['extra'] = [int(r[i]) if r[i] else None for i in (40,39,41,42,36,37,54)]
            if g['date']<20001001 and not s['extra'][0]:
                s['extra'][0] = None  # historical feed has entire seasons of zeros
            s['flow'] = [int(r[i]) if r[i] else None for i in (38,43)]
    # Older feeds repeat end-of-season records. Require a running record starting at game one.
    for season in standings.values():
        wins = 0
        for n,(_,_,s,win,rec) in enumerate(sorted(season),1):
            wins += win
            if rec!=[str(wins),str(n-wins)]:
                break
            s['record'] = '-'.join(rec)
    for g in games.values():
        a,b = g['sides']
        if a.get('flow')==b.get('flow') and a.get('flow') and any(a['extra'][:6]+b['extra'][:6]):
            g['flow'] = a['flow']
        elif not any(a.get('extra',[])[:6]+b.get('extra',[])[:6]):
            for s in (a,b):
                s.pop('extra',None)
        lines = [s.pop('line',[]) for s in (a,b)]
        if line_ok((a,b),lines):
            g['lines'] = lines
    for r in records(folder,'PlayerStatistics',{38:'startingPosition'}):
        gid = int(r[3])
        if gid not in games or not r[2] or r[14] not in ('0','1'):
            continue
        g = games[gid]
        s = g['sides'][int(r[14])]
        pid = int(r[2])
        if s['tid']!=r[35] or g['date']!=int(r[4][:10].replace('-','')):
            continue
        if gid//10**7==5 and (source_minutes(r[15]) or any(float(x or 0) for x in r[16:35])):
            minutes = source_minutes(r[15])
            clock = 20241001<=g['date']<=20260630 and len(r[15].partition('.')[2])<=2
            seconds = None if minutes is None else int(minutes)*60+round(minutes%1*(100 if clock else 60))
            s['ids'][pid] = [seconds]+[int(float(r[i])) if r[i] else None
                for i in (16,31,17,19,18,21,20,24,23,27,26,30,29,33,32,34)]
            g.setdefault('names',{})[pid] = ' '.join(r[:2])
        if pid in s['ids']:
            if r[38].strip() in ('F','G','C'):
                s['starts'].append(pid)
        elif OUT.match(r[37].strip()) and (pid in s['out'] or gid//10**7==5):
            s['out'][pid] = r[37].strip()
            if gid//10**7==5:
                g.setdefault('names',{})[pid] = ' '.join(r[:2])


# ESPN franchise ID -> NBA franchise ID offset, not a match on team names.
ESPN = [None,0,1,3,4,2,5,6,28,7,8,17,9,10,11,12,13,14,15,16,18,19,20,21,22,23,25,27,24,26,29]


def metadata(folder, games):
    lookup = {(g['date'],a['tid'],b['tid'],a['pts'],b['pts']):g
              for g in games.values() for a,b in [g['sides']] if not g.get('partial')}
    for file in sorted(folder.glob('espn_*.csv')):
        with file.open() as f:
            for r in csv.DictReader(f):
                if r['status_type_completed']!='true':
                    continue
                try:
                    ids = [str(1610612737+ESPN[int(r[k+'_id'])]) for k in ('away','home')]
                    key = (int(r['game_date'].replace('-','')),*ids,int(r['away_score']),int(r['home_score']))
                except (ValueError,IndexError,TypeError):
                    continue
                g = lookup.get(key)
                if not g:
                    continue
                if r.get('broadcast'):
                    g['tv'] = r['broadcast']
                if r['neutral_site']=='true':
                    g['neutral'] = True
                # ESPN retroactively renames arenas. Only retain the locality.
                if not g.get('arena',['',''])[1] and r.get('venue_address_city'):
                    g['arena'] = [g.get('arena',[''])[0],r['venue_address_city'],r.get('venue_address_state')]
                lines = [[int(x) for x in re.findall(r"'value': (\d+)\.",r.get(k+'_linescores',''))]
                         for k in ('away','home')]
                if line_ok(g['sides'],lines):
                    g.setdefault('lines',lines)
    chief = {}
    for file in sorted(folder.glob('referee_assignments_*.csv')):
        with file.open() as f:
            for r in csv.DictReader(f):
                gid = int(r['game_id'])
                if gid in games and r['crew_position']=='1' and [s['tid'] for s in games[gid]['sides']]==[r['away_team_id'],r['home_team_id']]:
                    chief[gid] = r['official_id']
    crews = defaultdict(dict)
    for file in sorted(folder.glob('officials_*.csv')):
        with file.open() as f:
            for r in csv.DictReader(f):
                gid = int(r['game_id'])
                if gid in games:
                    num = r['jersey_num'].strip()
                    name = ('#'+num+' ' if num else '')+r['first_name']+' '+r['last_name']
                    crews[gid][r['official_id']] = name+(' · Crew chief' if chief.get(gid)==r['official_id'] else '')
    for gid,crew in crews.items():
        games[gid]['refs'] = sorted(crew.values(), key=lambda n:'Crew chief' not in n)


def lineups(cache, games):
    for file in sorted(cache.glob('player_boxscores_*.csv')):
        with file.open(encoding='utf-8-sig') as f:
            rows = csv.reader(f)
            fields = next(rows)
            assert fields[11:15]==['position','comment','jersey_num','minutes'] and fields[34]=='game_id'
            for r in rows:
                gid = int(r[34])
                if gid not in games or not r[6]:
                    continue
                g = games[gid]
                s = g['sides'][int(r[5]=='home')]
                pid = int(r[6])
                if s['tid']!=r[0]:
                    continue
                if pid in s['ids'] and r[14]:
                    if r[11] in ('F','C','G') and pid not in s['starts']:
                        s['starts'].append(pid)
                    if r[13].strip().isdigit():
                        g.setdefault('jersey',{})[pid] = r[13].strip()
                elif pid in s['out'] and not r[14] and OUT.match(r[12]):
                    s['out'][pid] = r[12]
    for file in sorted(cache.glob('game_rosters_*.csv')):
        with file.open(encoding='utf-8-sig') as f:
            for r in csv.DictReader(f):
                gid,pid = int(r['game_id']),int(r['player_id'] or 0)
                if gid not in games:
                    continue
                for s in games[gid]['sides']:
                    if s['tid']==r['team_id'] and pid in s['out']:
                        s['inactive'] = True
                        if s['out'][pid]=='Did not play / inactive':
                            s['out'][pid] = 'Inactive'
                        else:
                            s.setdefault('reportedInactive', []).append(pid)
                        if r['jersey_num'].strip().isdigit():
                            games[gid].setdefault('jersey',{})[pid] = r['jersey_num'].strip()


def load_stints(file, games):
    data = defaultdict(lambda:defaultdict(lambda:defaultdict(lambda:[0]*17)))
    with file.open() as f:
        rows = csv.reader(f)
        fields = next(rows)
        assert fields[15:]== 'plus_minus points fgm fga fg3m fg3a ftm fta oreb dreb reb ast stl blk tov pf'.split()
        for r in rows:
            gid = int(r[1])
            if gid not in games:
                continue
            pid = int(r[4])
            if not any(s['tid']==r[2] and pid in s['ids'] for s in games[gid]['sides']):
                continue
            if r[6]=='1' and float(r[7])==720 and float(r[9])>0:
                for s in games[gid]['sides']:
                    if s['tid']==r[2]:
                        s.setdefault('opening',set()).add(pid)
            a = data[gid][pid][int(r[6])]
            a[0] += float(r[9])
            for i,j in enumerate((16,25,26,27,28,17,18,19,20,21,22,23,24,29,30,15),1):
                a[i] += int(r[j])
    return data


def reconcile(g, box, intervals):
    sides = g['sides']
    n = max((q for player in box.values() for q in player),default=0)
    if n<4 or any(set(s['ids'])-box.keys() for s in sides):
        return
    lines = [[sum(box[p].get(q,[0,0])[1] for p in s['ids']) for q in range(1,n+1)] for s in sides]
    if not line_ok(sides,lines) or lines!=g.get('lines',lines):
        return
    apply_rotations(sides,lines,box,intervals)
    g['lines'] = lines
    for h,s in enumerate(sides):
        periods = [[box[p].get(q) for p in s['ids']] for q in range(1,n+1)]
        for i,period in enumerate(periods):
            active = [r for r in period if r]
            length = 720 if i<4 else 300
            if (any(not 0<=r[0]<=length+0.01 for r in active) or
                    abs(sum(r[0] for r in active)-5*length)>1):
                return
            if sum(r[16] for r in active)!=5*(lines[h][i]-lines[1-h][i]):
                for r in active:
                    r[16] = None
        for pid,full in s['ids'].items():
            rows = list(box[pid].values())
            for i,want in enumerate(full):
                vals = [r[i] for r in rows]
                # Allow second rounding and older whole-minute truncation, never adjust counts.
                tol = (60 if want is not None and want%60==0 else 4) if i==0 else 0
                if want is None or None in vals or abs(sum(vals)-want)>tol:
                    if i==1:
                        return
                    for r in rows:
                        r[i] = None
            for r in rows:
                if r[0] is not None:
                    r[0] = round(r[0])
        s['periods'] = periods


def build(folder, cache):
    meta = read('index')
    games = index_games(folder,meta)
    moore(folder,games)
    lineups(cache,games)
    metadata(folder,games)
    extras(folder,games)
    for file in sorted(folder.glob('nba_game_stints_*.csv')):
        data = load_stints(file,games)
        if file.stem.endswith(str(meta['through']//10000+int(meta['through']%10000>=1001))):
            recent(folder,games,data,{p[0]:p[1] for p in meta['players']})
        times = rotations(folder/file.name.replace("nba_game_stints","game_rotations"))
        for gid, box in data.items():
            reconcile(games[gid],box,times.get(gid))
        print(file.stem,len(data),sum(all('periods' in s for s in games[k]['sides']) for k in data))
    counts = Counter()
    groups = defaultdict(dict)
    for gid,g in sorted(games.items()):
        sides = g['sides']
        for s in sides:
            s.pop('tid')
            s.pop('flow',None)
            if gid//10**7==5:
                s['full'] = list(s['ids'].values())
            s['ids'] = list(s['ids'])
            opening = s.pop('opening',set())
            # Some old boxes mark reserves with positions too. Require five
            # opening stints corroborated by game-specific position fields.
            if len(opening)==5 and opening.issubset(s['starts']):
                s['starts'] = sorted(opening)
            elif len(s['starts'])!=5 or len(set(s['starts']))!=5 or (len(opening)==5 and opening!=set(s['starts'])):
                s['starts'] = []
        for k in ('lines','arena','tv','refs','neutral','jersey','partial'):
            counts[k]+=bool(any(g[k]) if k=='arena' and k in g else g.get(k))
        for k in ('ids','complete','starts','periods','fouls','record'):
            counts[k]+=all(bool(s.get(k)) for s in sides)
        groups[gid//100][gid] = g
    shards = [dict() for _ in range(64)]
    for group, chunk in groups.items():
        shards[group%64][group] = base64.b64encode(gzip.compress(compact(chunk).encode(),compresslevel=6,mtime=0)).decode()
    out = DATA/'games'
    out.mkdir(exist_ok=True)
    for i,part in enumerate(shards):
        (out/f'{i}.json').write_text(compact(part))
    print(counts)
    from recent import build as build_recent
    build_recent()


def repair(plays, rotations_file, *ids):
    """Incremental replay of missing pairs only, using the same verifier as Retry."""
    import subprocess
    result = json.loads(subprocess.check_output(
        ['node', 'tools/replay_games.cjs', plays, rotations_file, *ids]))
    shards = {}
    for key in ids:
        box = result.get(key, {})
        if not box.get('sides'):
            continue
        group = int(key)//100
        part = group % 64
        if part not in shards:
            shards[part] = read(f'games/{part}')
        shard = shards[part]
        games = unpack(shard[str(group)])
        g = games[key]
        assert line_ok(g['sides'], box['lines']) and g.get('lines', box['lines']) == box['lines']
        g['lines'] = box['lines']
        for s, verified in zip(g['sides'], box['sides'], strict=True):
            assert not s.get('periods') and s['complete']
            s['periods'] = verified['periods']
            if not s['starts']:
                s['starts'] = verified['starts']
        if box.get('verifiedRotation'):
            g.update(verifiedRotation=True, rotation=box['rotation'])
        shard[str(group)] = base64.b64encode(gzip.compress(compact(games).encode(), compresslevel=6, mtime=0)).decode()
    for part, shard in shards.items():
        (DATA/f'games/{part}.json').write_text(compact(shard))
    from recent import build as build_recent
    build_recent()


if __name__=='__main__':
    if sys.argv[1] == '--reconcile':
        import subprocess
        from recent import build as build_recent
        subprocess.run(['node', 'tools/reconcile.cjs', sys.argv[2], sys.argv[3], '--write'], check=True)
        build_recent()
    elif sys.argv[1] == '--repair':
        repair(*sys.argv[2:])
    else:
        build(Path(sys.argv[1]),Path(sys.argv[2]))
    from coverage_index import build as build_coverage
    build_coverage()
