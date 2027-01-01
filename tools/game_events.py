"""Extract small game-specific facts, never package the event stream."""
import csv
import gzip
import unicodedata
from collections import defaultdict
from itertools import groupby


def extract(folder):
    import duckdb
    # Cache only the rows needed for fouls, jersey numbers and final checks.
    db = duckdb.connect()
    db.execute("set threads=3")
    db.read_parquet(str(folder/'PlayByPlay.parquet')).create_view('plays')
    db.sql("""
        select distinct gameId, coalesce(playerteamId, teamId), personId, jerseyNumber,
          case when lower(trim(actionType))='foul' then lower(concat(subType,' ',descriptor)) end,
          period, scoreHome, scoreAway, actionNumber
        from plays where jerseyNumber is not null or
          (lower(trim(actionType))='period' and lower(trim(subType))='end') or
          (lower(trim(actionType))='foul' and
            regexp_matches(lower(concat(subType,' ',descriptor)), 'technical|flagrant|defense 3'))
    """).write_csv(str(folder/'events.csv'),header=False)


def extras(folder, games):
    if not (folder/'events.csv').exists():
        extract(folder)
    finals, fouls = set(), defaultdict(list)
    with (folder/'events.csv').open() as f:
        for game, team, player, jersey, foul, period, home, away, action in csv.reader(f):
            g = games.get(int(game))
            if not g:
                continue
            if (away, home) == tuple(str(s['pts']) for s in g['sides']) and int(period)>=4:
                finals.add(game)
            if jersey.isdigit() and player.isdigit():
                g.setdefault('jersey',{})[int(player)] = jersey
            if foul:
                fouls[game].append((team, player, foul))
    for game in finals:
        g = games[int(game)]
        counts = [[0,0],[0,0]]
        for team, player, foul in fouls[game]:
            match = [i for i,s in enumerate(g['sides']) if team==s['tid'] or
                     (player.isdigit() and int(player) in s['ids'])]
            if len(match)!=1 or 'double' in foul:
                break
            counts[match[0]][int('flagrant' in foul)] += 1
        else:
            for s, pair in zip(g['sides'],counts):
                s['fouls'] = pair


def plain(name):
    name = name.casefold().translate(str.maketrans('đøł', 'dol'))
    return ''.join(c for c in unicodedata.normalize('NFKD', name) if c.isascii() and c.isalnum())


def aliases(name):
    yield name
    parts = name.split()
    suffix = parts.pop() if parts and plain(parts[-1]) in {'jr','sr','ii','iii','iv','v','vi'} else ''
    if len(parts) < 2:
        return
    first = parts[0]
    for last in {' '.join(parts[1:]), parts[-1]}:
        for tail in {'', suffix}:
            yield from (last+tail, first+last+tail, first[0]+last+tail, last+tail+first, last+first+tail)


def recent(folder, games, stints, roster):
    """Fill publication lag using NBA events with on-court IDs after each substitution."""
    with gzip.open(folder/'pbp.gz','rt') as f:
        for key, events in groupby(csv.DictReader(f),lambda r:int(r['game_id'])):
            if key not in games or key in stints:
                continue
            sides = games[key]['sides']
            side = {pid:i for i,s in enumerate(sides) for pid in s['ids']}
            rows = list(events)
            # Assists in this feed use a display name, scoped to the verified side.
            names = defaultdict(set)
            for pid,h in side.items():
                if pid in roster:
                    for alias in aliases(roster[pid]):
                        names[h,plain(alias)].add(pid)
            for r in rows:
                pid = int(r['person_id'] or 0)
                if pid in side and r['player_name']:
                    names[side[pid],plain(r['player_name'])].add(pid)
            box = defaultdict(lambda:defaultdict(lambda:[0]*17))
            previous, valid = {}, True
            last = {}
            for r in rows:
                q = int(r['period'])
                clock = float(r['seconds_remaining'])
                elapsed = previous.get(q,720 if q<=4 else 300)-clock
                previous[q] = clock
                if q not in last:
                    last[q] = {int(r[f'{role}_player_{i}'] or 0) for role in ('off','def') for i in range(1,6)}
                lineup = last[q]
                if elapsed < 0 or len(lineup)!=10 or not lineup<=side.keys() or sum(side[p] for p in lineup)!=5:
                    valid = False
                    break
                for p in lineup:
                    box[p][q][0] += elapsed
                pid = int(r['person_id'] or 0)
                if r['is_substitution']=='true':
                    incoming = plain(r['description'].removeprefix('SUB: ').partition(' FOR ')[0])
                    candidates = names[side.get(pid),incoming]-lineup
                    if pid not in lineup or len(candidates)!=1:
                        valid = False
                        break
                    lineup.remove(pid)
                    lineup.update(candidates)
                    continue
                if pid not in side:
                    continue
                a = box[pid][q]
                points = 0
                if r['is_field_goal']=='1':
                    three = r['shot_value']=='3'
                    made = int(r['shot_result']=='Made')
                    a[6]+=made
                    a[7]+=1
                    a[8]+=made*three
                    a[9]+=three
                    points = (2+three)*made
                    assists = names[side[pid],plain(r['assist_player_name'])] & lineup
                    if made and len(assists)==1:
                        box[next(iter(assists))][q][3]+=1
                elif r['is_free_throw']=='true':
                    points = int(not r['description'].startswith('MISS'))
                    a[10]+=points
                    a[11]+=1
                elif r['is_rebound']=='true':
                    a[2]+=1
                    a[12 if r['is_offensive_rebound']=='true' else 13]+=1
                elif r['is_steal']=='true':
                    a[4]+=1
                elif r['is_block']=='true':
                    a[5]+=1
                elif r['is_turnover']=='true':
                    a[14]+=1
                elif r['is_foul']=='true' and r['is_technical']!='true':
                    a[15]+=1
                if points:
                    a[1]+=points
                    for p in lineup:
                        box[p][q][16]+=points if side[p]==side[pid] else -points
            if valid:
                stints[key] = box


def rotations(file):
    by_game = defaultdict(list)
    if file.exists():
        with file.open() as f:
            for r in csv.DictReader(f):
                if r['rotation_complete']=='true' and r['pt_diff']:
                    by_game[int(r['game_id'])].append((r['team_id'],int(r['person_id']),
                        int(float(r['in_time_real'])),int(float(r['out_time_real'])),int(float(r['pt_diff']))))
    return by_game


def apply_rotations(sides, lines, box, intervals):
    """Resolve substitution margins from official stint differentials.

    A substitution at the same clock as a foul shot can be ambiguous in PBP.
    Propagate from known period margins only; never prorate a crossing stint.
    Reject contradictory feeds and only replace timing and +/- as a unit.
    """
    if not intervals:
        return
    edges = defaultdict(list)
    margins = {0:0}
    boundaries = [0]
    for i,(a,b) in enumerate(zip(*lines)):
        end = boundaries[-1]+(7200 if i<4 else 3000)
        margins[end] = margins[boundaries[-1]]+a-b
        boundaries.append(end)
    signs = {s['tid']:1-2*h for h,s in enumerate(sides)}
    for tid,pid,start,end,diff in intervals:
        if tid not in signs or pid not in sides[int(signs[tid]<0)]['ids'] or not 0<=start<=end<=boundaries[-1]:
            return
        edges[start].append((end,diff*signs[tid]))
        edges[end].append((start,-diff*signs[tid]))
    pending = list(margins)
    while pending:
        t = pending.pop()
        for u,delta in edges[t]:
            score = margins[t]+delta
            if u not in margins:
                margins[u] = score
                pending.append(u)
            elif margins[u]!=score:
                return
    resolved = defaultdict(lambda:[0,0])
    for tid,pid,start,end,diff in intervals:
        for q,(left,right) in enumerate(zip(boundaries,boundaries[1:]),1):
            a,b = max(start,left),min(end,right)
            if a>=b:
                continue
            if a==start and b==end:
                pm = diff
            elif a in margins and b in margins:
                pm = (margins[b]-margins[a])*signs[tid]
            else:
                return
            resolved[pid,q][0] += b-a
            resolved[pid,q][1] += pm
    if any(pid not in box or q not in box[pid] for pid,q in resolved):
        return
    for s in sides:
        for pid,full in s['ids'].items():
            if sum(resolved[pid,q][1] for q in box[pid])!=full[16]:
                return
            for q,row in box[pid].items():
                if row[0] and not resolved[pid,q][0]:
                    return
        for q,(left,right) in enumerate(zip(boundaries,boundaries[1:]),1):
            if sum(resolved[p,q][0] for p in s['ids'])!=5*(right-left):
                return
    for pid,periods in box.items():
        for q,row in periods.items():
            ticks,row[16] = resolved[pid,q]
            row[0] = ticks/10
