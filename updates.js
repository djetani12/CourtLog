// Provider adapters and reconciliation. All persisted facts belong to one
// numeric NBA game ID. Neither a player row nor the local clock proves a final.
const Updates=(()=>{
  const types={2:'Regular Season',4:'Playoffs',5:'Play-in Tournament'};
  const base=1610612737;
  const team=id=>Number(id)-base;
  const validTeam=n=>Number.isInteger(n)&&n>=0&&n<30;
  const type=id=>types[Math.floor(id/1e7)];
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const num=x=>x==null || typeof x==='string' && !x.trim()?null:Number(x);
  const dateOf=x=>Number((x instanceof Date?x.toISOString():String(x)).slice(0,10).replaceAll('-',''));
  const season=d=>Math.floor(d/10000)+Number(d%10000>=901);
  const minute=60000;
  function eastern(now) {
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',
      day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now);
    const get=k=>parts.find(p=>p.type===k).value;
    return {date:Number(get('year')+get('month')+get('day')),hour:Number(get('hour'))};
  }
  function shift(d,n) {
    return dateOf(new Date(Date.UTC(Math.floor(d/10000),Math.floor(d/100)%100-1,d%100+n)).toISOString());
  }
  const active=({date,hour},days)=>!days ? hour>=18 || hour<3 :
    (days.includes(date) && hour>=12) || (hour<4 && days.includes(shift(date,-1)));
  function interval(state,now) {
    if (state.failures) return Math.min(180,5*2**Math.min(6,state.failures-1))*minute;
    return (active(eastern(now),state.days)?15:state.waiting?60:180)*minute;
  }
  function blank(id,date,away,home) {
    if (!Number.isInteger(id) || !type(id) || Math.floor(id/1e5)%100!==(season(date)-1)%100 ||
        !validTeam(away) || !validTeam(home) || away===home ||
        !(date>=20000101 && date<=20991231) || shift(date,0)!==date) throw Error('Invalid game identity');
    return {id,date,partial:true,names:{},sides:[away,home].map(team=>({team,ids:[],full:[],starts:[],out:{}}))};
  }
  function identity(a,b) {
    return a.id===b.id && a.date===b.date && a.sides.every((s,i)=>s.team===b.sides[i].team);
  }
  function final(g,scores,winner) {
    if (!scores.every(n=>Number.isSafeInteger(n)&&n>0) || scores[0]===scores[1] ||
        g.sides[Number(scores[1]>scores[0])].team!==winner) return false;
    g.sides.forEach((s,i)=>s.pts=scores[i]);
    g.partial=false;
    return true;
  }
  function validStats(a) {
    return a.length===17 && a.every((v,i)=>v==null || Number.isSafeInteger(v)&&(i===16||v>=0)) &&
      [[6,7],[8,9],[10,11],[8,6],[9,7]].every(([i,j])=>a[i]==null||a[j]==null||a[i]<=a[j]) &&
      ([1,6,8,10].some(i=>a[i]==null) || a[1]===2*a[6]+a[8]+a[10]) &&
      ([2,12,13].some(i=>a[i]==null) || a[2]===a[12]+a[13]);
  }
  function verify(g) {
    const [a,b]=g.sides;
    if (g.lines && g.lines[0]?.length===4 && Periods.linesOK(g.sides.map(s=>({pts:s.pts})),g.lines)) {
      for (const s of g.sides) if (s.total && (Math.abs(s.minutes-14400)<=60 ||
          s.full.length>=5 && s.full.every(r=>r[0]!=null) &&
          Math.abs(s.full.reduce((n,r)=>n+r[0],0)-14400)<=s.full.length)) s.total[0]=s.minutes=14400;
    }
    if (!a.total || !b.total || g.partial || !a.minutes || a.minutes!==b.minutes ||
        a.minutes<14400 || (a.minutes-14400)%1500 || g.sides.some((s,h)=>
          !validStats(s.total) || s.total[1]!==s.pts || s.total[16]!==s.pts-g.sides[1-h].pts)) {
      for (const s of g.sides) {delete s.total; delete s.minutes; delete s.extra;}
    }
    if (!Periods.linesOK(g.sides,g.lines)) delete g.lines;
    const played=new Set(g.sides.flatMap(s=>s.ids));
    for (const s of g.sides) {
      for (const p of played) delete s.out[p];
      if (s.inactive && !Object.values(s.out).includes('Inactive') && !s.reportedInactive?.some(p=>s.out[p]))
        delete s.inactive;
      if (s.unresolved) {
        s.unresolved=s.unresolved.filter(p=>!s.out[p] && !s.ids.includes(p));
        s.ambiguous=!!s.unresolved.length;
      }
      if (s.starts.length!==5 || s.starts.some(p=>!s.ids.includes(p))) s.starts=[];
      s.complete=Number(!!s.total && s.ids.length>=5 && !s.ambiguous && s.full.every(r=>r[0]!=null && r[0]<=s.minutes/5) &&
        Math.abs(s.full.reduce((n,r)=>n+r[0],0)-s.minutes)<=s.ids.length &&
        s.total.slice(1).every((_,j)=>{
          const i=j+1;
          return s.total[i]!=null && s.full.every(r=>r[i]!=null) &&
          s.full.reduce((n,r)=>n+r[i],0)===s.total[i]*(i===16?5:1);
        }));
    }
    return g;
  }
  function player(g,h,p,name,row,status,position) {
    if (!Number.isSafeInteger(p) || p<=0 || !name || !validStats(row)) throw Error('Invalid player box');
    const s=g.sides[h];
    g.names[p]=name;
    if (!row[0] && !row.some(Boolean)) {
      if (/^(DNP|DND|NWT|Inactive)(?:\b|_)/i.test(status)) s.out[p]=status;
      else (s.unresolved??=[]).push(p);
      return;
    }
    if (row[0]>7200 || g.sides[1-h].ids.includes(p)) throw Error('Conflicting appearance');
    const j=s.ids.indexOf(p);
    if (j>=0) {
      if (!same(row,s.full[j])) throw Error('Conflicting duplicate player');
      return;
    }
    s.ids.push(p);
    s.full.push(row);
    if (['F','G','C'].includes(position)) s.starts.push(p);
  }

  // Only accept complete CSV lines, including quoted commas and escaped quotes.
  function fields(line) {
    if (!line.includes('"')) return line.split(',');
    const values=[];
    let quoted=false, field='';
    for (let i=0;i<line.length;i++) {
      const c=line[i];
      if (c==='"') {
        if (quoted && line[i+1]==='"') {field+='"';i++;}
        else quoted=!quoted;
      } else if (!quoted && c===',') {values.push(field);field='';}
      else field+=c;
    }
    if (quoted) throw Error('Broken CSV quoting');
    return [...values,field];
  }
  const headers={
    Games: {0:'gameId',1:'gameDateTimeEst',4:'hometeamId',7:'awayteamId',8:'homeScore',9:'awayScore',10:'winner',11:'gameType',21:'officials'},
    TeamStatistics:{0:'gameId',1:'gameDateTimeEst',4:'teamId',7:'opponentTeamId',8:'home',10:'teamScore',11:'opponentScore',28:'turnovers',30:'numMinutes',31:'q1Points',48:'gameType',54:'turnoversTeam',55:'ot1Points'},
    PlayerStatistics:{2:'personId',3:'gameId',4:'gameDateTimeEst',14:'home',15:'numMinutes',16:'points',34:'plusMinusPoints',35:'playerteamId',36:'opponentteamId',37:'comment',38:'startingPosition'}
  };
  function parse(file,text,from,whole=false) {
    const lines=text.split(/\r?\n/), header=fields(lines.shift().replace(/^\uFEFF/,''));
    if (Object.entries(headers[file]).some(([i,k])=>header[i]!==k)) throw Error('Unexpected '+file+' header');
    if (!whole) lines.pop();
    const rows=[], index=file==='PlayerStatistics'?3:0;
    let boundary=false;
    for (const line of lines) {
      if (!line) continue;
      const r=fields(line), date=dateOf(r[index+1]);
      if (r.length!==header.length || !Number.isInteger(date) || date<19460101 || date>20991231)
        throw Error('Incomplete '+file+' row');
      if (date<from) {boundary=true;continue;}
      if (type(+r[index])) rows.push(r);
    }
    return boundary || whole && rows.length ? rows : null;
  }
  const kaggle='https://www.kaggle.com/api/v1/datasets/download/eoinamoore/historical-nba-data-and-player-box-scores/';
  const options=()=>({cache:'no-cache',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)});
  async function csv(file,from) {
    for (let length=file==='PlayerStatistics'?524288:65536;length<=67108864;length*=2) {
      const response=await fetch(kaggle+file+'.csv',{...options(),headers:{Range:'bytes=0-'+(length-1)}});
      if (response.status!==206 && !(response.ok && Number(response.headers.get('Content-Length'))>0 &&
          Number(response.headers.get('Content-Length'))<=length)) {
        await response.body?.cancel();
        throw Error('HTTP '+response.status+' or missing range');
      }
      const rows=parse(file,await response.text(),from,response.status===200);
      if (rows) return rows;
    }
    throw Error('Incomplete date range');
  }
  function moore({Games=[],TeamStatistics=[],PlayerStatistics=[]}) {
    const games={}, boxes={}, conflicts=new Set();
    // M.SS applies to a whole date group, never a lone short decimal.
    const decimalDates=new Set(PlayerStatistics.filter(r=>((r[15]||'').split('.')[1]||'').length>2).map(r=>dateOf(r[4])));
    for (const r of Games) {
      const id=+r[0];
      if (r[11]!==type(id)) continue;
      const g=blank(id,dateOf(r[1]),team(r[7]),team(r[4]));
      if (!final(g,[num(r[9]),num(r[8])],team(r[10]))) continue;
      if (games[id] && (!identity(games[id],g) || !same(games[id].sides,g.sides))) conflicts.add(id);
      g.arena=r.slice(18,21);
      if (r[21]) g.refs=r[21].split(', ');
      games[id]=g;
    }
    for (const r of TeamStatistics) {
      const g=games[+r[0]], h=+r[8];
      if (!g || !['0','1'].includes(r[8]) || dateOf(r[1])!==g.date || r[48] && r[48]!==type(g.id)) continue;
      const s=g.sides[h], opp=g.sides[1-h];
      if (team(r[4])!==s.team || team(r[7])!==opp.team || +r[10]!==s.pts || +r[11]!==opp.pts ||
          r[9]!==String(Number(s.pts>opp.pts))) continue;
      const pair=boxes[g.id]??=[];
      if (pair[h] && !same(pair[h],r)) conflicts.add(g.id);
      pair[h]=r;
    }
    for (const [id,pair] of Object.entries(boxes)) {
      if (!pair[0] || !pair[1]) continue;
      const g=games[id];
      g.lines=pair.map(r=>[...r.slice(31,35),...r.slice(55,57).filter(Boolean)].map(num));
      for (const [h,r] of pair.entries()) {
        const s=g.sides[h];
        s.minutes=num(r[30])==null?null:Math.round(+r[30])*60;
        if (type(g.id)==='Regular Season' && /^\d+$/.test(r[45]) && /^\d+$/.test(r[46]))
          s.gamesPlayed=Number(r[45])+Number(r[46]);
        s.total=[s.minutes,...[10,26,12,14,13,16,15,19,18,22,21,25,24,28,27,29].map(i=>num(r[i]))];
        // Some exports include non-player team rebounds only in REB.
        const teamBoards=num(r[53]), t=s.total;
        if (teamBoards>0 && t[12]!=null && t[13]!=null && t[2]===t[12]+t[13]+teamBoards)
          t[2]=t[12]+t[13];
        if (t[16]==null) t[16]=s.pts-g.sides[1-h].pts;
        if (s.minutes==null && Periods.linesOK(g.sides.map(x=>({pts:x.pts})),g.lines))
          s.minutes=t[0]=14400+1500*(g.lines[0].length-4);
        s.extra=[40,39,41,42,36,37,54].map(i=>num(r[i]));
        if (!s.extra.every(n=>n==null || Number.isInteger(n)&&n>=0)) delete s.extra;
      }
      if ([38,43].every(i=>pair[0][i]===pair[1][i] && Number.isInteger(num(pair[0][i]))))
        g.flow=[+pair[0][38],+pair[0][43]];
    }
    for (const r of PlayerStatistics) {
      const id=+r[3], date=dateOf(r[4]), h=+r[14], tm=team(r[35]), opp=team(r[36]);
      if (!['0','1'].includes(r[14]) || r[9]!==type(id)) continue;
      const g=games[id]??=blank(id,date,h?opp:tm,h?tm:opp);
      if (g.date!==date || g.sides[h].team!==tm || g.sides[1-h].team!==opp ||
          !g.partial && r[13]!==String(Number(g.sides[h].pts>g.sides[1-h].pts))) continue;
      const m=num(r[15]);
      const seconds=!Number.isFinite(m)?null:date>=20241001 && date<=20260630 && !decimalDates.has(date) ?
        Math.floor(m)*60+Math.round(m%1*100):Math.round(m*60);
      const row=[seconds,...[16,31,17,19,18,21,20,24,23,27,26,30,29,33,32,34].map(i=>num(r[i]))];
      player(g,h,+r[2],r.slice(0,2).join(' ').trim(),row,r[37].trim(),r[38].trim());
    }
    for (const g of Object.values(games)) {
      if (conflicts.has(g.id) || g.partial && !g.sides.some(s=>s.ids.length)) delete games[g.id];
      else verify(g);
    }
    return games;
  }

  // Match only NBA game, side and person IDs. A complete second box may
  // supply clocks/participants, not a scatter of unrelated counting stats.
  function reconcile(primary,other) {
    if (!other || !identity(primary,other) || primary.partial || other.partial ||
        primary.sides.some((s,h)=>s.pts!==other.sides[h].pts)) return primary;
    const candidate=structuredClone(primary);
    for (const [h,s] of candidate.sides.entries()) {
      const alt=other.sides[h];
      const conflicts=new Set();
      for (const [j,p] of s.ids.entries()) {
        const row=s.full[j], b=alt.full[alt.ids.indexOf(p)];
        if (!b) continue;
        for (let i=1;i<17;i++) if (row[i]!=null && b[i]!=null && row[i]!==b[i]) conflicts.add(i);
      }
      if (conflicts.size) s.conflicts=[...conflicts].sort((a,b)=>a-b);
    }
    if (!other.sides.every(s=>s.complete) || !candidate.sides.every((s,h)=>
        s.total && s.ids.every(p=>other.sides[h].ids.includes(p)))) return candidate;
    const filled=structuredClone(candidate);
    for (const [h,s] of filled.sides.entries()) {
      const alt=other.sides[h];
      for (const [i,p] of alt.ids.entries()) {
        const j=s.ids.indexOf(p);
        if (j<0) {
          if (s.periods) return candidate;
          player(filled,h,p,other.names[p],alt.full[i],'','');
        } else if (s.full[j][0]==null) s.full[j][0]=alt.full[i][0];
      }
      if (!s.starts.length) s.starts=alt.starts;
      Object.assign(s.out,alt.out);
    }
    return verify(filled).sides.every(s=>s.complete)?filled:candidate;
  }

  // Only repair a demonstrably broken margin. Validate the entire stint
  // graph against both finals, five-player clocks and individual scoring.
  function repairMargins(g,rows) {
    if (!rows?.length || g.partial || !g.sides.every(s=>s.total) ||
        !g.sides.some(s=>s.full.reduce((n,r)=>n+r[16],0)!==5*s.total[16])) return false;
    const copy=structuredClone(g), end=g.sides[0].minutes*2, changes=new Map(), edges=new Map();
    const totals=new Map();
    for (const [h,s] of copy.sides.entries()) for (const [j,p] of s.ids.entries())
      totals.set(p,{h,j,ticks:0,pts:0,pm:0});
    function edge(a,b,d) {
      if (!edges.has(a)) edges.set(a,[]);
      edges.get(a).push([b,d]);
    }
    for (const r of rows) {
      const p=Number(r.person_id), t=totals.get(p), a=Number(r.in_time_real), b=Number(r.out_time_real);
      if (!t || Number(r.game_id)!==g.id || team(r.team_id)!==g.sides[t.h].team || !r.rotation_complete ||
          ![r.in_time_real,r.out_time_real,r.player_pts,r.pt_diff].every(x=>num(x)!=null && Number.isInteger(Number(x))) ||
          a<0 || b<a || b>end || Number(r.player_pts)<0 || a===b && (Number(r.player_pts) || Number(r.pt_diff))) return false;
      t.ticks+=b-a;t.pts+=Number(r.player_pts);t.pm+=Number(r.pt_diff);
      const d=(t.h?-1:1)*Number(r.pt_diff);
      edge(a,b,d);edge(b,a,-d);
      if (a===b) continue;
      for (const time of [a,b]) {
        if (!changes.has(time)) changes.set(time,[]);
        changes.get(time).push([p,time===a]);
      }
    }
    const active=new Set(), margins=new Map([[0,0]]);
    if (!changes.has(0) || !changes.has(end)) return false;
    for (const time of [...changes.keys()].sort((a,b)=>a-b)) {
      for (const [p,on] of changes.get(time).sort((a,b)=>a[1]-b[1])) {
        if (active.has(p)===on) return false;
        if (on) active.add(p); else active.delete(p);
      }
      if (g.sides.some(s=>s.ids.filter(p=>active.has(p)).length!==(time===end?0:5))) return false;
    }
    for (const [a,m] of margins) for (const [b,d] of edges.get(a)||[]) {
      if (margins.has(b) && margins.get(b)!==m+d) return false;
      margins.set(b,m+d);
    }
    if (margins.size!==edges.size || margins.get(end)!==g.sides[0].total[16]) return false;
    for (const {h,j,ticks,pts,pm} of totals.values()) {
      const s=copy.sides[h], row=s.full[j];
      if (!ticks || Math.abs(ticks/10-row[0])>1 || pts!==row[1]) return false;
      if (row[16]!==pm) {
        row[16]=pm;
        for (const q of s.periods||[]) if (q[j]) q[j][16]=null;
      }
    }
    if (!verify(copy).sides.every(s=>s.complete)) return false;
    g.sides=copy.sides;
    g.marginSource='Verified rotation margins';
    return true;
  }

  // Keep a better section when a provider lags. A complete corrected player
  // box replaces the entire participant set, not just the people still listed.
  function merge(old,g) {
    if (!old || same(old,g)) return g;
    if (!identity(old,g)) return old.partial && !g.partial && old.sides.every((s,h)=>s.team===g.sides[h].team)?g:old;
    const ready=g.sides.every(s=>s.complete), had=old.sides.every(s=>s.complete);
    // Never regress verified numbers when a later snapshot has blank cells.
    if (!old.partial && !g.partial && old.sides.some((s,h)=>s.pts!==g.sides[h].pts) &&
        (had && !ready || !g.sides[0].total && old.sides[0].total)) return old;
    const result={...old,...g,partial:!!old.partial && !!g.partial,names:{...old.names,...g.names},
      ...(old.jersey || g.jersey?{jersey:{...old.jersey,...g.jersey}}:{})};
    if (!g.arena?.some(Boolean) && old.arena) result.arena=old.arena;
    const played=new Set();
    result.sides=g.sides.map((next,h)=>{
      const prev=old.sides[h];
      const s={...prev,...next,out:{...prev.out,...next.out}};
      for (const [p,status] of Object.entries(prev.out)) if (status==='Inactive') s.out[p]=status;
      if (prev.extra && next.extra) s.extra=next.extra.map((v,i)=>v??prev.extra[i]);
      if (!ready && had) {
        Object.assign(s,{ids:prev.ids,full:prev.full,starts:prev.starts,complete:1});
        delete s.unresolved;
        delete s.ambiguous;
        Object.assign(s,{total:prev.total,minutes:prev.minutes,extra:prev.extra});
      } else if (!ready) {
        const rows=new Map(prev.ids.map((p,i)=>[p,prev.full[i]]));
        next.ids.forEach((p,i)=>{
          const prior=rows.get(p);
          const row=next.full[i];
          // Avoid building a hybrid line when an incomplete revision
          // contradicts known counts. Only fill compatible omissions.
          const conflict=prior && row.some((v,j)=>v!=null && prior[j]!=null && v!==prior[j]);
          rows.set(p,conflict && row.includes(null)?prior:row.map((v,j)=>v??prior?.[j]??null));
        });
        s.ids=[...rows.keys()];s.full=[...rows.values()];
      }
      if (!s.starts.length && prev.starts.every(p=>s.ids.includes(p))) s.starts=prev.starts;
      if (s.complete && !s.unresolved?.length) delete s.ambiguous;
      if (prev.inactive) s.inactive=true;
      if (prev.reportedInactive || next.reportedInactive)
        s.reportedInactive=[...new Set([...(prev.reportedInactive||[]),...(next.reportedInactive||[])])];
      if (s.record && old.sides.some((side,i)=>side.pts!==result.sides[i].pts)) delete s.record;
      if (prev.periods && !next.periods) {
        if (s.ids.length===prev.ids.length && s.ids.every((p,i)=>same(s.full[i],prev.full[prev.ids.indexOf(p)])) &&
            same(old.lines,result.lines)) s.periods=prev.periods.map(period=>s.ids.map(p=>period[prev.ids.indexOf(p)]));
        else delete s.periods;
      }
      for (const p of s.ids) played.add(p);
      return s;
    });
    if (played.size!==result.sides[0].ids.length+result.sides[1].ids.length) return old;
    if (result.sides.some(s=>!s.periods)) {
      for (const s of result.sides) delete s.periods;
      delete result.verifiedRotation;
      delete result.rotation;
      for (const s of result.sides) delete s.exact;
    }
    if (!result.partial) {delete result.live;delete result.scheduled;}
    return verify(result);
  }

  function legacy(cache,through) {
    const games={};
    for (const [pid,rows] of Object.entries(cache.logs||{})) for (const [date,id,tm,opp,h,...row] of rows) {
      if (date<through || !type(id) || !validStats(row)) continue;
      const g=games[id]??=blank(id,date,h?opp:tm,h?tm:opp);
      if (g.date===date && g.sides[h]?.team===tm && g.sides[1-h].team===opp && !g.sides[h].ids.includes(+pid))
        player(g,h,+pid,cache.names?.[pid]||'Player '+pid,row,'','');
    }
    for (const [pid,rows] of Object.entries(cache.absences||{})) for (const [id,tm] of rows) {
      const g=games[id], s=g?.sides.find(s=>s.team===tm);
      if (!s?.ids.length) continue;
      s.out[pid]='Did not play / inactive';
      if (cache.reserves?.[pid]) g.names[pid]=cache.reserves[pid][1];
    }
    for (const g of Object.values(games)) verify(g);
    return games;
  }
  const espnIds=[null,0,1,3,4,2,5,6,28,7,8,17,9,10,11,12,13,14,15,16,18,19,20,21,22,23,25,27,24,26,29];
  function broadcast(games,rows) {
    const key=(d,a,b,x,y)=>[d,a,b,x,y].join(':');
    const map=new Map(Object.values(games).map(g=>{
      const [a,b]=g.sides;
      return [key(g.date,a.team,b.team,a.pts,b.pts),g];
    }));
    for (const r of rows) {
      if (r.status_type_completed!==true) continue;
      const g=map.get(key(dateOf(r.game_date),espnIds[r.away_id],espnIds[r.home_id],r.away_score,r.home_score));
      if (!g) continue;
      if (r.broadcast) g.tv=r.broadcast;
      if (r.neutral_site) g.neutral=true;
      const lines=[r.away_linescores,r.home_linescores].map(x=>Array.from(String(x).matchAll(/'value': (\d+)\./g),m=>+m[1]));
      if (Periods.linesOK(g.sides,lines)) g.lines??=lines;
    }
  }
  const statKeys=('points rebounds_total assists steals blocks field_goals_made field_goals_attempted '+
    'three_pointers_made three_pointers_attempted free_throws_made free_throws_attempted rebounds_offensive '+
    'rebounds_defensive turnovers fouls_personal plus_minus_points').split(' ');
  function hoopRow(r) {
    // NBA season exports occasionally round the seconds component to 60.
    // Carry it to the next minute; the side still has to pass clock checks.
    const clock=/^(\d+):([0-5]\d|60)$/.exec(r.minutes);
    return [clock?+clock[1]*60 + +clock[2]:null,...statKeys.map(k=>num(r[k]))];
  }
  function schedule(rows,from,today,pending,days,through=today,known={}) {
    const games={};
    if (!rows.length || !('home_wl' in rows[0]) || !rows.some(r=>type(Number(r.game_id)))) throw Error('Unexpected schedule');
    for (const r of rows) {
      const id=Number(r.game_id), date=dateOf(r.game_date);
      if (!type(id)) continue;
      if (date>=shift(today,-1) && date<=shift(today,2)) days.add(date);
      if (date<from && !pending.has(id) && (date<=through || known[id])) continue;
      const g=blank(id,date,team(r.away_team_id),team(r.home_team_id));
      if (date>today) {if (pending.has(id)) games[id]=g;continue;}
      if (['W','L'].includes(r.home_wl) && r.away_wl===(r.home_wl==='W'?'L':'W'))
        final(g,[num(r.away_pts),num(r.home_pts)],g.sides[Number(r.home_wl==='W')].team);
      if (games[id] && (!identity(games[id],g) || !same(games[id].sides,g.sides))) throw Error('Conflicting schedule entries');
      games[id]=g;
    }
    return games;
  }
  function sports(games,teams,players,rosters) {
    for (const [kind,rows] of [['team',teams],['player',players],['inactive',rosters]]) for (const r of rows) {
      const g=games[Number(r.game_id)];
      if (!g || g.partial) continue;
      const h=g.sides.findIndex(s=>s.team===team(r.team_id)), s=g.sides[h];
      if (!s || kind!=='inactive' && r.side!==(h?'home':'away')) continue;
      if (kind==='team') {
        s.total=hoopRow(r);s.minutes=s.total[0];
        continue;
      }
      const p=Number(r.person_id??r.player_id);
      if (!Number.isSafeInteger(p) || p<=0) continue;
      const name=[r.first_name,r.family_name??r.last_name].join(' ').trim();
      if (kind==='inactive') {
        if (g.sides.some(x=>x.ids.includes(p))) continue;
        if (!s.out[p]) s.out[p]='Inactive';
        if (s.out[p]!=='Inactive' && !s.reportedInactive?.includes(p)) (s.reportedInactive??=[]).push(p);
        g.names[p]=name;
        s.inactive=true;
      } else player(g,h,p,name,hoopRow(r),r.comment||'',r.position);
      const jersey=r.jersey_num?.trim();
      if (/^\d+$/.test(jersey)) (g.jersey??={})[p]=jersey;
    }
    for (const g of Object.values(games)) verify(g);
  }
  // The provider's running game count guards against holes. Outcomes come
  // from paired local finals, not the provider's possibly stale win column.
  function record(g,s,rows) {
    if (g.partial || type(g.id)!=='Regular Season' || !s.gamesPlayed) return;
    const results=new Map();
    for (const row of rows) {
      const [date,id,team]=row, pts=row[6], opp=row[22];
      if (team!==s.team || Math.floor(id/1e5)!==Math.floor(g.id/1e5) || date>g.date ||
          date===g.date && id>g.id) continue;
      if (!Number.isInteger(pts) || !Number.isInteger(opp) || pts===opp) return;
      results.set(id,pts>opp);
    }
    if (!results.has(g.id) || results.size!==s.gamesPlayed) return;
    const wins=[...results.values()].filter(Boolean).length;
    return wins+'-'+(results.size-wins);
  }
  function applyPeriods(g,result) {
    // Both replays use this same full box and ID order. Don't combine
    // conflicting participation or lose a known cell to a weaker replay.
    for (const [h,s] of g.sides.entries()) if (s.periods) {
      const next=result.sides[h].periods;
      if (next.length!==s.periods.length) return;
      if (!same(g.lines,result.lines)) return;
      for (const [q,period] of s.periods.entries()) for (const [j,row] of period.entries()) {
        const incoming=next[q][j];
        if (!!row!==!!incoming) return;
        if (!row) continue;
        for (const [i,value] of row.entries()) {
          // Verified stint margins supersede event attribution at the
          // same clock tick. Keep the pair intact on a later stale retry.
          if (i===16 && s.exact && !result.sides[h].exact && !result.verifiedRotation) incoming[i]=value;
          else if (i===16 && !g.verifiedRotation && result.sides[h].exact && !s.exact) continue;
          else if ((i===0 || i===16) && g.verifiedRotation && !result.verifiedRotation) incoming[i]=value;
          else if (incoming[i]==null) incoming[i]=value;
          else if (value!=null && value!==incoming[i] && !(result.verifiedRotation && (i===0 || i===16))) return;
        }
      }
    }
    delete g.periodReason;
    if (result.verifiedRotation) {
      g.verifiedRotation=true;
      g.rotation=result.rotation;
    }
    g.lines=result.lines;
    result.sides.forEach((s,h)=>Object.assign(g.sides[h],s));
    return true;
  }
  function category(g) {
    if (g.partial) return g.scheduled?'Scheduled':g.live?'Last reported in progress':'Awaiting provider confirmation';
    return g.sides.every(s=>s.total && s.complete)?'Partial supplementary statistics':'Missing essential statistics';
  }
  function missing(g) {
    const list=[];
    if (g.partial) list.push('final');
    if (!g.sides.every(s=>s.total)) list.push('team boxes');
    if (!g.sides.every(s=>s.complete)) list.push('verified player boxes');
    if (!g.sides.every(s=>s.starts.length===5)) list.push('starters');
    if (!g.lines) list.push('line scores');
    if (!g.sides.every(s=>s.periods)) list.push('individual quarters');
    else {
      const rows=g.sides.flatMap(s=>s.periods.flat()).filter(Boolean);
      const fields=['minutes','points','rebounds','assists','steals','blocks','FGM','FGA','3PM','3PA',
        'FTM','FTA','offensive rebounds','defensive rebounds','turnovers','fouls','plus/minus'];
      fields.forEach((field,i)=>{if (rows.some(r=>r[i]==null)) list.push('quarter '+field);});
    }
    if (!g.sides.every(s=>s.inactive || Object.values(s.out).includes('Inactive'))) list.push('inactive reports');
    return list;
  }

  const raw='https://raw.githubusercontent.com/sportsdataverse/';
  const files={schedule:'schedules/parquet/nba_schedule',team:'team_boxscores/parquet/team_boxscores',
    player:'player_boxscores/parquet/player_boxscores',roster:'game_rosters/parquet/game_rosters',
    plays:'pbp/parquet/nba_play_by_play',rotations:'game_rotations/parquet/game_rotations'};
  // ESPN's web scoreboard uses ESPN team IDs, not NBA IDs. It can confirm
  // a scheduled game, never create an identity or a team-stat row.
  function scoreboard(batch,date,events) {
    for (const e of events) {
      const c=e.competitions?.[0], status=e.status?.type;
      if (!c || !Number.isFinite(Date.parse(e.date)) || eastern(Date.parse(e.date)).date!==date) continue;
      const pair=['away','home'].map(side=>c.competitors.find(t=>t.homeAway===side));
      const matches=Object.values(batch).filter(g=>g.date===date && g.partial &&
        pair.every((t,h)=>t && espnIds[t.id]===g.sides[h].team));
      if (matches.length!==1) continue;
      const [g]=matches;
      if (!status?.completed) {
        g.live=status?.state==='in';
        g.scheduled=status?.state==='pre';
        continue;
      }
      const scores=pair.map(t=>num(t.score));
      if (status.completed!==true || status.state!=='post' || !pair.every((t,h)=>t.winner===(scores[h]>scores[1-h])) ||
          !final(g,scores,g.sides[Number(scores[1]>scores[0])].team)) continue;
      const lines=pair.map(t=>t.linescores?.map((q,i)=>q.period===i+1?q.value:null)??[]);
      if (Periods.linesOK(g.sides,lines)) g.lines=lines;
    }
  }

  async function publicJSON(endpoint,key,revision='main') {
    const url=endpoint==='revision'?'https://api.github.com/repos/sportsdataverse/hoopR-nba-stats-raw/git/ref/heads/main':
      endpoint==='scoreboard'?
      'https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates='+key:
      raw+'hoopR-nba-stats-raw/'+revision+'/nba_stats/json/'+endpoint+'/'+season(key.date)+'/'+String(key.id).padStart(10,'0')+'.json';
    const res=await fetch(url,{...options(),signal:AbortSignal.timeout(10000)});
    if (res.status===404) return null; // not yet committed upstream
    if (!res.ok || Number(res.headers.get('Content-Length'))>2000000) throw Error('HTTP '+res.status);
    const body=await res.text();
    if (body.length>2000000) throw Error('Unexpected game size');
    return JSON.parse(body);
  }

  function gameRotations(g,data) {
    if (Number(data.parameters?.GameID)!==g.id || data.resultSets?.length!==2) throw Error('Rotation identity mismatch');
    return ['AwayTeam','HomeTeam'].flatMap((name,h)=>{
      const set=data.resultSets.find(x=>x.name===name);
      if (!set?.rowSet?.length) throw Error('Incomplete rotation');
      const keys=['GAME_ID','TEAM_ID','PERSON_ID','IN_TIME_REAL','OUT_TIME_REAL','PT_DIFF'];
      return set.rowSet.map(row=>{
        const r=Object.fromEntries(keys.map(k=>[k.toLowerCase(),row[set.headers.indexOf(k)]]));
        if (Number(r.game_id)!==g.id || team(r.team_id)!==g.sides[h].team ||
            keys.some(k=>r[k.toLowerCase()]==null)) throw Error('Invalid rotation row');
        return {...r,player_pts:row[set.headers.indexOf('PLAYER_PTS')],rotation_complete:true};
      });
    });
  }

  function summary(g,data) {
    const x=data.boxScoreSummary, pair=[x?.awayTeam,x?.homeTeam];
    if (g.partial || x?.gameStatus!==3 || Number(x.gameId)!==g.id || x.gameCode?.split('/')[0]!==String(g.date) ||
        !pair.every((t,h)=>team(t?.teamId)===g.sides[h].team && t.score===g.sides[h].pts))
      throw Error('Conflicting game summary');
    const lines=pair.map(t=>t.periods.map((q,i)=>q.period===i+1?q.score:null));
    if (!Periods.linesOK(g.sides,lines) || g.lines && !same(g.lines,lines)) throw Error('Conflicting period scores');
    const rows=[], seen=new Set(g.sides.flatMap(s=>s.ids));
    for (const t of pair) for (const p of t.inactives??[]) {
      if (!Number.isSafeInteger(p.personId) || p.personId<=0 || seen.has(p.personId) || !p.familyName)
        throw Error('Conflicting inactive report');
      seen.add(p.personId);
      rows.push({game_id:g.id,team_id:t.teamId,player_id:p.personId,first_name:p.firstName,
        last_name:p.familyName,jersey_num:p.jerseyNum});
    }
    g.lines??=lines;
    sports({[g.id]:g},[],[],rows);
  }

  function traditional(g,data) {
    const x=data.boxScoreTraditional, teams=[], players=[];
    if (g.partial || Number(x?.gameId)!==g.id) throw Error('Box identity mismatch');
    for (const [h,t] of [x.awayTeam,x.homeTeam].entries()) {
      if (team(t.teamId)!==g.sides[h].team || t.statistics.points!==g.sides[h].pts) throw Error('Box score mismatch');
      function row(stats) {
        const r={game_id:g.id,team_id:t.teamId,side:h?'home':'away',minutes:stats.minutes};
        for (const k of statKeys) r[k]=stats[k.replace(/_(.)/g,(_,c)=>c.toUpperCase())];
        return r;
      }
      teams.push(row(t.statistics));
      for (const p of t.players) players.push({...row(p.statistics),person_id:p.personId,position:p.position,
        first_name:p.firstName,family_name:p.familyName,comment:p.comment,jersey_num:p.jerseyNum});
    }
    const box=blank(g.id,g.date,...g.sides.map(s=>s.team));
    final(box,g.sides.map(s=>s.pts),g.sides[Number(g.sides[1].pts>g.sides[0].pts)].team);
    sports({[g.id]:box},teams,players,[]);
    if (!box.sides.every(s=>s.complete)) throw Error('Unreconciled game box');
    return supplementBox(g,box);
  }

  function supplementBox(g,box) {
    // Targeted retries may complete an existing revision, not silently
    // swap a verified box for another internally consistent revision.
    const candidate=reconcile(g,box);
    if (candidate.sides.every(s=>s.complete)) return merge(box,candidate);
    return merge(g,box);
  }

  // Targeted retries don't advance the automatic cursor or fetch Moore's
  // newest-first ranges back to a historical date. Keep one season of bytes
  // briefly, transferring a copy to each worker.
  const cachedFiles=new Map();
  async function seasonFile(name,year,reuse) {
    const key=name+year, old=cachedFiles.get(key);
    if (reuse && old?.until>Date.now()) return old.file.slice(0);
    const path=name==='tv'?'hoopR-nba-data/main/nba/schedules/parquet/nba_schedule':
      'hoopR-nba-stats-data/main/nba_stats/'+files[name];
    const res=await fetch(raw+path+'_'+year+'.parquet',options());
    if (!res.ok || Number(res.headers.get('Content-Length'))>64000000) throw Error('HTTP '+res.status);
    const file=await res.arrayBuffer();
    if (file.byteLength>64000000) throw Error('Unexpected download size');
    if (reuse || name==='plays') {
      for (const [k,v] of cachedFiles) if (v.year!==year || v.until<Date.now()) cachedFiles.delete(k);
      const entry={year,file:file.slice(0),until:Date.now()+10*minute};
      cachedFiles.set(key,entry);
      setTimeout(()=>{if (cachedFiles.get(key)===entry) cachedFiles.delete(key);},10*minute);
    }
    return file;
  }
  async function repair(original,{json=publicJSON,table=parquet,publish=async()=>{},progress=()=>{}}={}) {
    const {id,date}=original, errors=[];
    const year=Math.floor(id/100000)%100+2001;
    if (date>eastern(Date.now()).date || original.scheduled && date===eastern(Date.now()).date || original.live)
      return {changed:false,errors,reason:'Awaiting final confirmation'};
    let g=structuredClone(original);
    g.names??={};
    for (const s of g.sides) if (Object.values(s.out).includes('Inactive')) s.inactive=true;
    const read=(name,params)=>table(name,year,{...params,reuse:true});
    async function attempt(name,fn) {
      progress(name);
      try {return await fn();}
      catch (e) {errors.push(name+': '+e.message);}
    }
    async function rawGame(endpoint,apply) {
      return attempt(endpoint,async()=>{
        const data=await json(endpoint,g);
        if (!data) throw Error('Source unavailable for this game');
        return apply(data);
      });
    }
    let saved=structuredClone(g), changed=false;
    if (g.partial) {
      const scheduled=await attempt('schedule',async()=>schedule(await read('schedule'),date,date,new Set([id]),new Set())[id]);
      if (!scheduled || scheduled.partial || !identity(g,scheduled))
        return {errors,reason:errors.join('; ')||'Awaiting final confirmation',changed:false};
      g=merge(g,scheduled);
    }
    // Never replace a known result with a partial or conflicting box, or
    // discard an already published side's period rows.
    if (g.sides.some(s=>!s.complete || !s.total || s.starts.length!==5)) {
      let next=await rawGame('boxscoretraditionalv3',data=>traditional(g,data));
      if (!next) next=await attempt('Season boxes',async()=>{
        const box=blank(id,date,...g.sides.map(s=>s.team));
        final(box,g.sides.map(s=>s.pts),g.sides[Number(g.sides[1].pts>g.sides[0].pts)].team);
        const [teams,players]=await Promise.all([read('team'),read('player')]);
        sports({[id]:box},teams,players,[]);
        if (!box.sides.every(s=>s.complete)) throw Error('Incomplete or unreconciled season box');
        return supplementBox(g,box);
      });
      if (next && next.sides.every((s,h)=>{
        const prev=original.sides[h];
        return s.complete && (!prev.periods || s.periods) &&
          (!prev.starts.length || prev.starts.every(p=>s.starts.includes(p))) &&
          prev.ids.every((p,j)=>s.ids.includes(p) && (!prev.complete ||
            same(prev.full[j],s.full[s.ids.indexOf(p)]))) && (!prev.total || same(s.total,prev.total));
      })) g=next;
      else if (next) errors.push('Validation conflict with existing box');
    }

    async function commit() {
      if (g.partial || original.partial && !g.sides.every(s=>s.complete)) return;
      const before=missing(saved), after=missing(g);
      if (after.some(k=>!before.includes(k) && !(k.startsWith('quarter ') && before.includes('individual quarters')))) return;
      if (!before.some(k=>!after.includes(k)) && !g.sides.some((s,h)=>
        s.inactive && !saved.sides[h].inactive && !Object.values(saved.sides[h].out).includes('Inactive') ||
        s.periods && (!saved.sides[h].periods || s.periods.some((q,i)=>q.some((row,j)=>
          row?.some((v,k)=>v!=null && saved.sides[h].periods[i]?.[j]?.[k]==null)))))) return;
      saved=structuredClone(g);
      await publish({[id]:saved});
      changed=true;
    }
    if (g.sides.some(s=>!s.complete && s.total && s.full.reduce((n,r)=>n+r[16],0)!==5*s.total[16])) {
      const rows=await rawGame('gamerotation',data=>gameRotations(g,data)) ||
        await attempt('Season rotations',async()=>(await read('rotations')).filter(r=>Number(r.game_id)===id));
      repairMargins(g,rows);
    }
    await commit();
    if (!g.lines || g.sides.some(s=>!s.inactive)) {
      await rawGame('boxscoresummaryv3',data=>{
        const copy=structuredClone(g);
        summary(copy,data);
        g.lines=copy.lines;
        g.names=copy.names;
        g.jersey=copy.jersey;
        copy.sides.forEach((s,h)=>{
          if (!s.inactive) return;
          const side=g.sides[h];
          side.inactive=true;
          if (s.reportedInactive) side.reportedInactive=s.reportedInactive;
          for (const [pid,value] of Object.entries(s.out)) {
            if (value==='Inactive' && !side.out[pid]?.startsWith('Inactive -')) side.out[pid]=value;
          }
        });
        verify(g);
      });
      await commit();
    }
    if (g.sides.every(s=>s.complete) && missing(g).some(k=>/quarter|starter|line score/.test(k))) {
      const rows=await rawGame('gamerotation',data=>gameRotations(g,data)) ||
        await attempt('Season rotations',async()=>(await read('rotations')).filter(r=>Number(r.game_id)===id));
      if (rows && !g.verifiedRotation && g.sides.every(s=>s.periods)) {
        const rotation=Periods.upgrade(g,rows);
        if (rotation) {g.rotation=rotation;g.verifiedRotation=true;await commit();}
      }
      if (missing(g).some(k=>/quarter|starter|line score/.test(k))) {
        const results=await attempt('plays',()=>read('plays',{games:{[id]:g},rotations:{[id]:rows||[]}}));
        const result=results?.[id];
        if (result?.sides) {
          if (!applyPeriods(g,result)) errors.push('Validation conflict with saved periods');
          await commit();
        } else if (results) errors.push(result?.reason?'Validation failed: '+result.reason:'Source unavailable: no events in season file');
      }
    }
    const unresolved=missing(saved);
    if (unresolved.includes('verified player boxes') && !errors.length) errors.push('Validation failed: full boxes not reconciled');
    const reason=!unresolved.length?'Complete and verified':changed?'Partial recovery · '+unresolved.join(', '):
      errors.length?'Unchanged · '+errors.join('; '):'No additional verified values published';
    return {changed,errors,unresolved,reason};
  }

  async function parquet(name,year,{reuse=false,...params}={}) {
    const file=await seasonFile(name,year,reuse);
    const embedded=document.getElementById('feedWorker');
    const url=embedded?URL.createObjectURL(new Blob([embedded.textContent],{type:'text/javascript'})):null;
    const worker=new Worker(url||'feed-worker.js');
    let timer;
    try {
      return await new Promise((resolve,reject)=>{
        timer=setTimeout(()=>reject(Error('Decode timeout')),60000);
        worker.onerror=()=>reject(Error('Season reader unavailable'));
        worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.value);
        worker.postMessage({file,...params},[file]);
      });
    } finally {
      worker.terminate();clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    }
  }
  async function matchesBundle(g,hashes) {
    if (!hashes?.[g.id] || !globalThis.crypto?.subtle) return false;
    const key=[g.date,...g.sides.map(s=>[s.team,s.total,
      s.ids.map((p,i)=>[p,s.full[i]]).sort((a,b)=>a[0]-b[0])])];
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(key)));
    return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')===hashes[g.id];
  }

  // The watermark is a completed discovery pass, not the newest appearance.
  // Always revisit the last week, plus unresolved IDs in older season files.
  async function refresh({games,state,through,baseGame,hashes,publish,mode='auto',now=Date.now(),table=parquet,download=csv,json=table===parquet?publicJSON:null}) {
    const {date:today}=eastern(now), recent=shift(today,-7);
    const from=Math.min(state.scanned||through,recent);
    const manual=mode!=='auto';
    const sweep=manual || !state.sweep || now-state.sweep>=24*60*minute;
    const previouslyComplete=new Set(Object.values(games).filter(g=>g.sides.every(s=>s.complete)).map(g=>g.id));
    const pending=new Set(Object.values(games).filter(g=>(g.date>=recent || sweep && !g.targeted) && missing(g).length).map(g=>g.id));
    const years=new Set(), days=new Set(), errors=[], upcoming=[], sources={...state.sources};
    const checks={...state.checks};
    for (let y=season(today);y>=season(from);y--) years.add(y);
    for (const id of pending) years.add(season(games[id].date));
    async function attempt(label,task,fallback) {
      try {return await task();}
      catch (e) {errors.push(label+': '+e.message);return fallback;}
    }
    const absent=Object.fromEntries(Object.entries(state.absent||{}).filter(([,v])=>now-v.time<180*minute));
    const coverage={...state.coverage}, supplement={...state.supplement};
    const due=manual || !state.detail || now-state.detail>=3*60*minute;
    // A cheap final list gates the larger ranges between correction sweeps.
    let start=from;
    const needsCore=g=>(!g.partial || g.sides.some(s=>s.ids.length)) && !g.sides.every(s=>s.complete);
    for (const id of pending) if (needsCore(games[id])) start=Math.min(start,games[id].date);
    const csvData={}, changed={}, deep={...state.deep}, retries={...state.retries};
    async function request(key,task) {
      const prior=retries[key];
      if (!manual && prior?.after>now) {
        errors.push(prior.message);
        return null;
      }
      try {
        const value=await task();
        delete retries[key];
        return value;
      } catch (e) {
        const failures=(prior?.failures||0)+1, message=key+': '+e.message;
        retries[key]={failures,message,after:now+interval({failures},now)};
        errors.push(message);
        return null;
      }
    }
    const getFile=async file=>{csvData[file]=(await request(file,()=>download(file,start)))??undefined;};
    await getFile('Games');
    const newFinal=csvData.Games?.some(r=>+r[10] && dateOf(r[1])>through && (dateOf(r[1])>=from || pending.has(+r[0])) &&
      (!games[+r[0]]?.sides.every(s=>s.complete) || games[+r[0]].sides[0].pts!==+r[9] || games[+r[0]].sides[1].pts!==+r[8]));
    const details=due || newFinal || [...pending].some(id=>needsCore(games[id]));
    if (details) await Promise.all(['TeamStatistics','PlayerStatistics'].map(getFile));
    const fresh=await attempt('Moore',()=>moore(csvData),null) ||
      await attempt('Moore finals',()=>moore({...csvData,PlayerStatistics:[]}),{});
    function observed(key,g) {
      if (!g.partial) sources[key]=Math.max(sources[key]||0,g.date);
    }
    for (const g of Object.values(fresh)) observed('Moore',g);
    let scheduleOK=true, found=false;
    function stage(g) {
      if (same(g,games[g.id])) return;
      games[g.id]=g;
      changed[g.id]=g;
    }
    async function flush() {
      if (!Object.keys(changed).length) return;
      found=true;
      await publish({...changed});
      for (const id of Object.keys(changed)) delete changed[id];
    }
    for (const year of years) {
      const read=(name,params)=>request(name+' '+year,()=>table(name,year,params));
      const rows=await read('schedule');
      const scheduled=rows && await attempt('Schedule '+year,()=>schedule(rows,from,today,pending,days,through,games),null);
      if (!scheduled) scheduleOK=false;
      else for (const r of rows) {
        const date=dateOf(r.game_date), id=Number(r.game_id);
        if (type(id) && date>today && date<=shift(today,7) && validTeam(team(r.away_team_id)) && validTeam(team(r.home_team_id)))
          upcoming.push([id,date,team(r.away_team_id),team(r.home_team_id)]);
      }
      const batch=scheduled||{};
      for (const g of Object.values(batch)) observed('NBA schedule',g);
      const selected=Object.values(fresh).filter(g=>season(g.date)===year && (g.date>=from || pending.has(g.id)) && g.date<=today);
      if (json) for (const date of [shift(today,-1),today]) {
        if (!Object.values(batch).some(g=>g.date===date && g.partial && (!fresh[g.id] || fresh[g.id].partial) &&
            (!games[g.id] || games[g.id].partial))) continue;
        const board=await request('Scoreboard '+date,()=>json('scoreboard',date));
        if (board) {
          const pending=Object.values(batch).filter(g=>g.partial && g.date===date);
          await attempt('Scoreboard '+date,()=>scoreboard(batch,date,board.events));
          for (const g of pending) observed('ESPN',g);
        }
      }
      const needBoxes=Object.values(batch).some(g=>!g.partial && !fresh[g.id]?.sides.every(s=>s.complete) &&
        (g.date>through && !games[g.id]?.sides.every(s=>s.complete) || due));
      const enrich=details || needBoxes;
      // For blank reserve rows, game-day evidence is a core dependency.
      // Read it once so reconciliation doesn't choose a different revision
      // just because the roster normally arrives in the enrichment pass.
      let reports;
      if (needBoxes) {
        const [t,p]=await Promise.all([read('team'),read('player')]);
        if (selected.some(g=>g.sides.some(s=>s.unresolved?.length))) reports=await read('roster');
        const fallback=structuredClone(batch);
        const valid=await attempt('Box scores '+year,()=>{
          sports(fallback,t||[],p||[],reports||[]);
          return true;
        },false);
        if (valid) Object.assign(batch,fallback);
      }
      for (const g of selected) {
        const alt=batch[g.id];
        if (alt && !alt.partial && !g.partial && (!identity(alt,g) || alt.sides.some((s,h)=>s.pts!==g.sides[h].pts))) {
          errors.push('Conflicting finals for '+String(g.id).padStart(10,'0'));
          if (games[g.id]) batch[g.id]=games[g.id];
          else delete batch[g.id];
          continue;
        }
        if (alt && identity(alt,g)) {
          const joined=merge(alt,reconcile(g,alt));
          for (const [h,s] of g.sides.entries()) if (s.unresolved?.length)
            joined.sides[h].unresolved=[...new Set([...(joined.sides[h].unresolved||[]),...s.unresolved])];
          batch[g.id]=verify(joined);
        } else batch[g.id]=g;
      }
      for (const id of pending) if (season(games[id].date)===year) batch[id]??=games[id];
      const work={};
      for (const g of Object.values(batch)) {
        checks[g.id]=now;
        let old=games[g.id];
        if (!old && g.date<=through) {
          // Never shadow a bundled final with discovery or player-only data.
          if (!g.sides.every(s=>s.complete)) continue;
          if (await matchesBundle(g,hashes)) continue;
          old=await baseGame(g.id);
          if (old) {
            if (!identity(old,g)) continue;
            if (old.sides.every((s,h)=>s.periods && s.complete && same(s.total,g.sides[h].total) &&
                s.ids.length===g.sides[h].ids.length &&
                s.ids.every((p,i)=>same(s.full[i],g.sides[h].full[g.sides[h].ids.indexOf(p)])))) continue;
          }
        }
        if (old?.partial && g.partial && !identity(old,g) && !old.sides.some(s=>s.ids.length)) old=null;
        // Do not let a different, unversioned mirror undo an adjudicated
        // box just because it was fetched later. Keep compatible enrichment.
        const protect=old && (old.marginSource || old.sides.some(s=>s.conflicts?.length)) &&
          old.sides.every((s,h)=>s.complete && s.pts===g.sides[h].pts);
        const next=protect?merge(g,old):merge(old,g);
        stage(next);
        if (!next.partial && (mode!=='retry' || missing(next).length || !old)) work[g.id]=next;
      }
      await flush(); // Finals and full boxes need not wait for event data.
      if (!Object.keys(work).length) continue;
      const extras=structuredClone(work);
      const recentGames=Object.values(extras).filter(g=>g.date>=recent).sort((a,b)=>b.date-a.date);
      const probe=manual || !supplement[year] || now-supplement[year]>=30*minute ||
        recentGames.some(g=>!previouslyComplete.has(g.id) && g.sides.every(s=>s.complete));
      const gaps=recentGames.some(g=>!g.verifiedRotation || g.sides.some(s=>!s.inactive));
      const small=enrich || probe && gaps;
      const rotations={};
      if (small) {
        const [roster,stints]=await Promise.all([reports===undefined?read('roster'):reports,read('rotations')]);
        const dateById=new Map((rows||[]).map(r=>[Number(r.game_id),dateOf(r.game_date)]));
        for (const [key,data] of [['roster',roster],['rotations',stints]]) for (const r of data||[]) {
          const date=dateById.get(Number(r.game_id));
          if (date && date<=today) coverage[key]=Math.max(coverage[key]||0,date);
        }
        if (roster) await attempt('Inactive reports',()=>sports(extras,[],[],roster));
        for (const r of stints||[]) {
          const id=Number(r.game_id);
          if (extras[id]) (rotations[id]??=[]).push(r);
        }
        if (enrich) {
          const tv=await read('tv');
          if (tv) await attempt('Broadcast',()=>broadcast(extras,tv));
        }
        supplement[year]=now;
      }
      // The upstream JSON repo changes independently of the season mirror.
      // Pin a batch to one revision. Remember 404s only for that revision;
      // a failed or rate-limited ref lookup must never disable direct reads.
      let revision, failures=0;
      if (json && probe && gaps && json===publicJSON) {
        try {
          const ref=await publicJSON('revision');
          if (/^[0-9a-f]{40}$/.test(ref?.object?.sha)) revision=ref.object.sha;
        } catch { /* main remains available without the GitHub API */ }
      }
      async function load(endpoint,g,apply) {
        const key=endpoint+' '+g.id;
        if (failures>=3 || !manual && revision && absent[key]?.revision===revision) return;
        const data=await request(key,async()=>{
          const value=await json(endpoint,g,revision);
          if (!value && revision) absent[key]={revision,time:now};
          else delete absent[key];
          return value;
        });
        if (retries[key]?.after>now && retries[key]!==state.retries?.[key]) failures++;
        if (data) return attempt(key,()=>{const result=apply(data);observed('NBA JSON',g);return result;});
      }
      async function pairs(list,task) {
        for (let i=0;i<list.length;i+=2) await Promise.all(list.slice(i,i+2).map(task));
      }
      if (json && probe) await pairs(recentGames.filter(g=>g.sides.some(s=>!s.inactive || !s.complete)).slice(0,24),async g=>{
        if (!g.sides.every(s=>s.inactive)) await load('boxscoresummaryv3',g,data=>summary(g,data));
        if (!g.sides.every(s=>s.complete))
          extras[g.id]=await load('boxscoretraditionalv3',g,data=>traditional(g,data)) || g;
      });
      for (const g of Object.values(extras)) repairMargins(g,rotations[g.id]);
      const eligible=Object.values(extras).filter(g=>g.sides.every(s=>s.complete) &&
        (g.date>=recent || manual || g.sides.some(s=>!s.periods || s.periods.some(q=>q.some(r=>r?.includes(null))))));
      if (json && probe) {
        const holes=eligible.filter(g=>g.date>=recent && !g.verifiedRotation && !rotations[g.id])
          .sort((a,b)=>Number(!a.sides[0].periods)-Number(!b.sides[0].periods) || b.date-a.date);
        await pairs(holes.slice(0,24),async g=>{
          rotations[g.id]=await load('gamerotation',g,data=>gameRotations(g,data));
        });
      }
      for (const g of eligible) {
        const rows=rotations[g.id];
        if (!g.verifiedRotation && rows?.length && g.sides[0].periods) {
          const result=Periods.upgrade(g,rows);
          if (result) {
            g.verifiedRotation=true;
            g.rotation=result;
            delete g.periodReason;
          } else g.periodReason='Rotation conflicts with verified clocks or margins';
        }
      }
      // Persist new availability and rotation upgrades even if event decoding stalls.
      for (const g of Object.values(extras)) if (!same(g,games[g.id])) stage(structuredClone(g));
      await flush();
      const targets=Object.fromEntries(eligible.filter(g=>manual || !deep[year] || now-deep[year]>=360*minute ||
        !g.sides[0].periods && (now-deep[year]>=60*minute || !previouslyComplete.has(g.id) || rotations[g.id]?.length && probe))
        .map(g=>[g.id,g]));
      if (Object.keys(targets).length) {
        const periods=await read('plays',{games:targets,rotations});
        if (periods) deep[year]=now;
        for (const [id,g] of Object.entries(targets)) {
          const result=periods?.[id];
          if (result?.sides) {applyPeriods(g,result);observed('Periods',g);}
          else if (!g.sides[0].periods) g.periodReason=result?.reason ||
            (periods?'No published events in this snapshot':'Event download or decoding failed');
        }
      }
      for (const g of Object.values(extras)) {
        if (g.sides.some(s=>s.inactive)) coverage.roster=Math.max(coverage.roster||0,g.date);
        if (rotations[g.id]?.length) coverage.rotations=Math.max(coverage.rotations||0,g.date);
        if (missing(g).includes('quarter plus/minus') && (probe || small)) g.periodReason=retries['gamerotation '+g.id]?
          'Rotation source unavailable':rotations[g.id]?.length?
          'Rotation conflicts with verified clocks or margins':'Awaiting verified rotations';
        stage(g);
      }
      await flush();
    }
    const checked=scheduleOK || !!csvData.Games && !errors.some(e=>e.startsWith('Moore'));
    const waiting=Object.values(games).some(g=>!g.scheduled && g.date<today && g.date>=recent && missing(g).length);
    const playerSlice=!!csvData.PlayerStatistics && !errors.some(e=>e.startsWith('Moore'));
    for (const id of Object.keys(checks)) if (!games[id] || !missing(games[id]).length) delete checks[id];
    const next={...state,checks,attempt:now,sweep:sweep?now:state.sweep,failed:!checked,days:scheduleOK?[...days]:undefined,
      errors,waiting,deep,retries,coverage,supplement,absent,sources,upcoming:scheduleOK?upcoming:state.upcoming,
      failures:checked?0:(state.failures||0)+1,
      checked:checked?now:state.checked,scanned:scheduleOK?today:state.scanned,
      detail:details && csvData.PlayerStatistics && csvData.TeamStatistics?now:state.detail};
    return {state:next,changed:found,checked,playerSlice};
  }
  return {repairMargins,reconcile,repair,refresh,scoreboard,summary,traditional,gameRotations,matchesBundle,legacy,moore,parse,merge,missing,category,record,applyPeriods,schedule,sports,eastern,interval,shift,identity,verify};
})();
if (typeof module!=='undefined') module.exports=Updates;
