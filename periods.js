// SportsDataverse's possession annotations give the opening ten, not a
// reliable lineup after every action. Replay explicit substitutions in order.
const Periods = (() => {
  const plain = s => String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/đ/g,'d').replace(/ø/g,'o').replace(/ł/g,'l').replace(/[^a-z0-9]/g,'');
  const sum = (rows,i) => rows.reduce((n,r)=>n+r[i],0);
  const length = q => q<=4 ? 720 : 300;

  function linesOK(sides,lines) {
    if (!lines || lines.length!==2 || lines[0].length<4 || lines[0].length!==lines[1].length) return false;
    let diff=0;
    for (let i=0;i<lines[0].length;i++) {
      if (i>=4 && diff!==0) return false;
      diff+=lines[0][i]-lines[1][i];
    }
    return sides.every((s,h)=>lines[h].every(n=>Number.isInteger(n)&&n>=0) &&
      lines[h].reduce((a,b)=>a+b,0)===s.pts &&
      (!s.minutes || s.minutes===14400+1500*(lines[h].length-4)));
  }

  // Propagate official stint margins from known quarter boundaries only.
  // Never interpolate a margin at an unknown substitution time.
  function rotations(rows,side,lines,box,game) {
    if (!rows.length) return;
    const edges=new Map(), margins=new Map([[0,0]]), bounds=[0];
    for (let i=0;i<lines[0].length;i++) {
      const start=bounds[i], end=start+10*length(i+1);
      bounds.push(end);
      margins.set(end,margins.get(start)+lines[0][i]-lines[1][i]);
    }
    function link(a,b,d) {
      if (!edges.has(a)) edges.set(a,[]);
      edges.get(a).push([b,d]);
    }
    const intervals=[], totals=new Map();
    for (const r of rows) {
      const p=Number(r.person_id), h=side.get(p);
      const a=Number(r.in_time_real), b=Number(r.out_time_real), d=Number(r.pt_diff);
      if (Number(r.game_id??game.id)!==game.id || r.in_time_real==null || r.out_time_real==null ||
          !Number.isInteger(a) || !Number.isInteger(b) || !r.rotation_complete || r.pt_diff==null || !Number.isInteger(d) || h==null ||
          Number(r.team_id)!==1610612737+game.sides[h].team || !(0<=a && a<=b && b<=bounds.at(-1))) return;
      totals.set(p,(totals.get(p)||0)+d);
      intervals.push([p,a,b,d]);
    }
    // Quarantine one inconsistent player's differentials, not their clock.
    // All other stints must reconcile without using any of those edges.
    const bad=[];
    for (const s of game.sides) s.ids.forEach((p,j)=>{
      if (!totals.has(p) || totals.get(p)!==s.full[j][16]) bad.push(p);
    });
    if (bad.length>1 || bad.some(p=>!totals.has(p))) return;
    const active=new Set();
    const changes=intervals.flatMap(([p,a,b,d])=>{
      if (!bad.includes(p)) {
        link(a,b,side.get(p)?-d:d);
        link(b,a,side.get(p)?d:-d);
      }
      return a===b?[]:[[a,p,1],[b,p,-1]];
    }).sort((a,b)=>a[0]-b[0] || a[2]-b[2]);
    for (const [i,[t,p,dir]] of changes.entries()) {
      if (active.has(p)===(dir===1)) return;
      if (dir===1) active.add(p); else active.delete(p);
      if (changes[i+1]?.[0]>t && game.sides.some(s=>s.ids.filter(id=>active.has(id)).length!==5)) return;
    }
    for (const [t,m] of margins) for (const [u,d] of edges.get(t)||[]) {
      if (margins.has(u) && margins.get(u)!==m+d) return;
      margins.set(u,m+d);
    }
    const resolved=box.map(()=>new Map());
    for (const [p,start,end,d] of intervals) for (const [i,period] of box.entries()) {
      const a=Math.max(start,bounds[i]), b=Math.min(end,bounds[i+1]);
      if (a>=b) continue;
      if (!period.has(p)) return;
      const pm=bad.includes(p)?0:a===start && b===end?d:(margins.get(b)-margins.get(a))*(side.get(p)?-1:1);
      if (!Number.isFinite(pm)) return;
      const [ticks,margin]=resolved[i].get(p)||[0,0];
      resolved[i].set(p,[ticks+b-a,margin+pm]);
    }
    for (const [h,s] of game.sides.entries()) {
      for (const [i,m] of resolved.entries()) {
        const values=s.ids.map(p=>m.get(p)||[0,0]);
        const j=s.ids.indexOf(bad[0]);
        if (j>=0 && m.has(bad[0])) values[j][1]=5*(lines[h][i]-lines[1-h][i])-sum(values,1);
        if (sum(values,0)!==50*length(i+1) || sum(values,1)!==5*(lines[h][i]-lines[1-h][i])) return;
      }
      for (const [j,p] of s.ids.entries()) {
        const values=resolved.map(m=>m.get(p)||[0,0]);
        if (sum(values,1)!==s.full[j][16] || Math.abs(sum(values,0)/10-s.full[j][0])>4 ||
            values.some(([ticks,pm],i)=>Math.abs(ticks/10-(box[i].get(p)?.[0]??0))>4 ||
              !ticks && box[i].get(p)?.[0] || pm>lines[h][i] || pm< -lines[1-h][i])) return;
      }
    }
    for (const [i,m] of resolved.entries()) for (const [p,[ticks,pm]] of m) {
      box[i].get(p)[0]=ticks/10;
      box[i].get(p)[16]=pm;
    }
    return bad.length?'balanced':'verified';
  }

  // A substitution at a scoring clock may be listed on either side of a
  // basket. Bound the possible transfer between the two players by *all*
  // points at that tick. This deliberately allows more orders than the feed.
  // Only publish a margin invariant across every feasible flow.
  function reconcile(s,periods,swaps,lines) {
    const node=()=>({edges:[],balance:0});
    function link(a,b,lo,hi) {
      const edge={to:b,room:hi-lo}, back={to:a,room:0,reverse:edge};
      edge.reverse=back;
      a.edges.push(edge);
      b.edges.push(back);
      a.balance-=lo;
      b.balance+=lo;
      return edge;
    }
    const players=s.ids.map(node), cells=[];
    const quarters=periods.map((rows,q)=>rows.map((row,j)=>{
      if (!row) return;
      const cell=node();
      players[j].balance+=row[16];
      const limit=lines[0][q]+lines[1][q];
      const edge=link(cell,players[j],-limit-row[16],limit-row[16]);
      cells.push({row,edge,limit});
      return cell;
    }));
    players.forEach((p,j)=>p.balance-=s.full[j][16]);
    for (const {q,out,into,prior,points,h} of swaps) {
      const a=quarters[q][s.ids.indexOf(out)], b=quarters[q][s.ids.indexOf(into)];
      if (!a || !b) return;
      link(b,a,-points[1-h]-prior,points[h]-prior);
    }
    function path(start,goal,skip) {
      const queue=[start], via=new Map([[start,null]]);
      for (const u of queue) for (const edge of u.edges) {
        if (!edge.room || edge===skip || via.has(edge.to)) continue;
        via.set(edge.to,edge);
        if (edge.to===goal) {
          const route=[];
          for (let e=edge;e;e=via.get(e.reverse.to)) route.push(e);
          return route;
        }
        queue.push(edge.to);
      }
    }
    const source=node(),sink=node();
    for (const p of [...players,...quarters.flat().filter(Boolean)]) {
      if (p.balance>0) link(source,p,0,p.balance);
      if (p.balance<0) link(p,sink,0,-p.balance);
    }
    for (let route; (route=path(source,sink));) {
      const n=Math.min(...route.map(e=>e.room));
      for (const e of route) {e.room-=n;e.reverse.room+=n;}
    }
    if (source.edges.some(e=>e.room) || sink.edges.some(e=>e.reverse.room)) return;
    // An edge can change iff a residual cycle uses it (not its own reverse).
    for (const {row,edge,limit} of cells) {
      const variable=[edge,edge.reverse].some(e=>e.room && path(e.to,e.reverse.to,e.reverse));
      row[16]=variable?null:edge.reverse.room-limit;
    }
    return true;
  }

  // An official scoring correction can lag in the event stream. Only use
  // directly reported points from whole stints contained in one period.
  // Never distribute a spanning stint or guess which shot changed hands.
  function stintPoints(pid,full,box,intervals) {
    const stints=intervals.filter(r=>Number(r.person_id)===pid);
    if (stints.some(r=>r.player_pts==null || !Number.isSafeInteger(Number(r.player_pts)) ||
        Number(r.player_pts)<0 || Number(r.in_time_real)===Number(r.out_time_real) && Number(r.player_pts))) return false;
    if (stints.reduce((n,r)=>n+Number(r.player_pts),0)!==full[1]) return false;
    let start=0;
    for (const [i,period] of box.entries()) {
      const end=start+10*length(i+1), row=period.get(pid);
      const active=stints.filter(r=>Number(r.in_time_real)<end && Number(r.out_time_real)>start);
      if (row && active.length && active.every(r=>Number(r.in_time_real)>=start && Number(r.out_time_real)<=end)) {
        const pts=active.reduce((n,r)=>n+Number(r.player_pts),0);
        if (pts!==row[1]) {
          row[1]=pts;
          row.fill(null,6,12);
        }
      }
      start=end;
    }
    return true;
  }

  function replay(game,events,intervals=[],reject=()=>undefined) {
    const {sides,id}=game, side=new Map(), names=new Map();
    if (!events.length || sides.some(s=>!s.complete)) return reject('Missing events or full boxes');
    function alias(p,name) {
      if (!name || !side.has(p)) return;
      const key=side.get(p)+':'+plain(name);
      if (!names.has(key)) names.set(key,new Set());
      names.get(key).add(p);
    }
    sides.forEach((s,h)=>s.ids.forEach(p=>{
      side.set(p,h);
      // Only index aliases for an identified participant on this side.
      // Sets keep collisions ambiguous; never create a player from text.
      const name=game.names?.[p]?.trim();
      if (!name) return;
      alias(p,name);
      const parts=name.split(/\s+/);
      const suffix=/^(jr|sr|ii|iii|iv|v|vi)\.?$/i.test(parts.at(-1))?parts.pop():'';
      if (parts.length<2) return;
      const first=parts.shift(), family=parts.join(' ');
      for (const last of new Set([family,parts.at(-1)])) {
        for (const tail of new Set(['',suffix])) {
          alias(p,last+tail);
          alias(p,first+last+tail);
          alias(p,first[0]+last+tail);
          alias(p,last+tail+first);
          alias(p,last+first+tail);
        }
      }
    }));
    for (const r of events) alias(Number(r.person_id),r.player_name);
    const box=[], lines=[[],[]], fouls=[[0,0],[0,0]];
    const swaps=[[],[]];
    let tick,scored;
    let lineup, clock, ended=true, validFouls=true, opening;
    for (const r of events) {
      const q=Number(r.period), p=Number(r.person_id), h=side.get(p), time=r.seconds_remaining;
      if (Number(r.game_id)!==id || !Number.isFinite(time) || time<0) return reject('Invalid event identity or clock');
      if (q===box.length+1 && ended && r.is_period && r.sub_type==='start') {
        ended=false;
        clock=length(q);
        lineup=new Set(['off','def'].flatMap(role=>[1,2,3,4,5].map(i=>Number(r[role+'_player_'+i]))));
        if (lineup.size!==10 || sides.some(s=>s.ids.filter(p=>lineup.has(p)).length!==5)) return reject('Invalid opening lineup for period '+q);
        if (q===1) opening=new Set(lineup);
        box.push(new Map());
        for (const line of lines) line.push(0);
      }
      if (q!==box.length || ended || time>clock) return reject('Incomplete or unordered events in period '+q);
      const period=box.at(-1);
      for (const pid of lineup) {
        if (!period.has(pid)) period.set(pid,Array(17).fill(0));
        period.get(pid)[0]+=clock-time;
      }
      if (tick!==q+':'+time) {
        tick=q+':'+time;
        scored=[0,0];
      }
      clock=time;
      if (r.is_period && r.sub_type==='end') {
        if (time!==0 || Number(r.score_away)!==lines[0].reduce((a,b)=>a+b,0) ||
            Number(r.score_home)!==lines[1].reduce((a,b)=>a+b,0)) return reject('End score mismatch in period '+q);
        ended=true;
        continue;
      }
      const matches=name=>[...(names.get(h+':'+plain(name))||[])];
      if (r.is_substitution) {
        const candidates=matches(r.description.replace(/^SUB: /,'').split(' FOR ')[0]);
        // The opening annotation can already reflect a substitution at 12:00.
        // Require both official stints, including the outgoing zero-length one.
        if (time===length(q) && !lineup.has(p) && candidates.length===1 && lineup.has(candidates[0])) {
          const tick=10*(Math.min(q-1,4)*720+Math.max(q-5,0)*300);
          const starts=intervals.filter(x=>x.rotation_complete && Number(x.in_time_real)===tick &&
            Number(x.team_id)===1610612737+sides[h].team);
          if (starts.some(x=>Number(x.person_id)===p && Number(x.out_time_real)===tick && x.pt_diff!=null && Number(x.pt_diff)===0) &&
              starts.some(x=>Number(x.person_id)===candidates[0] && Number(x.out_time_real)>tick)) continue;
        }
        const incoming=candidates.filter(x=>!lineup.has(x));
        if (!lineup.delete(p) || incoming.length!==1) return reject('Unresolved substitution in period '+q+' at '+time+'s remaining');
        swaps[h].push({q:q-1,out:p,into:incoming[0],h,prior:scored[h]-scored[1-h],points:scored});
        lineup.add(incoming[0]);
        continue;
      }
      if (r.is_technical || r.is_flagrant) {
        const index=sides.findIndex(s=>s.team===Number(r.team_id)-1610612737);
        if (index<0 || /double/i.test(r.description)) validFouls=false;
        else fouls[index][Number(!!r.is_flagrant)]++;
      }
      if (h==null || r.is_team_play || r.is_technical && r.is_foul) continue;
      const a=period.get(p);
      if (!Number(r.is_field_goal) && !r.is_free_throw && !r.is_rebound && !r.is_steal &&
          !r.is_block && !r.is_turnover && !r.is_foul) continue;
      if (!a || !lineup.has(p)) return reject('Event outside verified lineup in period '+q);
      let points=0;
      if (Number(r.is_field_goal)) {
        const three=Number(r.shot_value)===3, made=Number(r.shot_result==='Made');
        a[6]+=made; a[7]++; a[8]+=made*three; a[9]+=Number(three);
        points=(2+three)*made;
        const assists=matches(r.assist_player_name).filter(x=>lineup.has(x));
        if (made && assists.length===1) period.get(assists[0])[3]++;
      } else if (r.is_free_throw) {
        points=Number(!r.description.startsWith('MISS'));
        a[10]+=points; a[11]++;
      } else if (r.is_rebound) {
        a[2]++; a[r.is_offensive_rebound?12:13]++;
      } else if (r.is_steal) a[4]++;
      else if (r.is_block) a[5]++;
      else if (r.is_turnover) a[14]++;
      else if (r.is_foul) a[15]++;
      scored[h]+=points;
      a[1]+=points;
      lines[h][q-1]+=points;
      for (const pid of lineup) period.get(pid)[16]+=side.get(pid)===h?points:-points;
    }
    if (!ended || !linesOK(sides,lines) || game.lines && JSON.stringify(lines)!==JSON.stringify(game.lines)) return reject('Incomplete or conflicting period scores');
    const rotation=rotations(intervals,side,lines,box,game);
    if (rotation) for (const s of sides) for (const [j,p] of s.ids.entries()) {
      const rows=box.map(m=>m.get(p)).filter(Boolean);
      if (sum(rows,1)!==s.full[j][1]) stintPoints(p,s.full[j],box,intervals);
    }
    const result=[];
    for (const [h,s] of sides.entries()) {
      const periods=box.map(m=>s.ids.map(p=>m.get(p)||null));
      for (const [i,period] of periods.entries()) {
        const active=period.filter(Boolean);
        if (Math.abs(sum(active,0)-5*length(i+1))>0.01 || sum(active,1)!==lines[h][i]) return reject('Team minutes or scoring mismatch');
        if (sum(active,16)!==5*(lines[h][i]-lines[1-h][i])) for (const r of active) r[16]=null;
        for (const r of active) r[0]=Math.round(r[0]*10)/10;
      }
      const exact=!rotation && swaps[h].some(x=>x.points[0] || x.points[1]) &&
        reconcile(s,periods,swaps[h],lines);
      for (const [j,full] of s.full.entries()) {
        const rows=periods.map(period=>period[j]).filter(Boolean);
        if (!rows.length || Math.abs(sum(rows,0)-full[0])>4) return reject('Player minutes mismatch: '+s.ids[j]);
        if (sum(rows,1)!==full[1]) return reject('Player scoring mismatch: '+s.ids[j]);
        for (let i=2;i<(exact?16:17);i++) if (full[i]==null || rows.some(r=>r[i]==null) || sum(rows,i)!==full[i])
          for (const row of rows) row[i]=null;
      }
      const starts=s.ids.filter(p=>opening.has(p));
      if (s.starts.length && s.starts.some(p=>!opening.has(p))) return reject('Opening five disagree with starters');
      result.push({periods,starts,...(exact?{exact:true}:{}),...(validFouls?{fouls:fouls[h]}:{})});
    }
    return {lines,sides:result,verifiedRotation:!!rotation,rotation};
  }
  // Upgrade an already verified event box without re-reading a season of plays.
  function upgrade(game,rows) {
    if (!linesOK(game.sides,game.lines) || !game.sides.every(s=>s.complete && s.periods?.length===game.lines[0].length)) return;
    const side=new Map(), box=game.lines[0].map(()=>new Map());
    game.sides.forEach((s,h)=>s.ids.forEach((p,j)=>{
      side.set(p,h);
      s.periods.forEach((period,i)=>{if (period[j]) box[i].set(p,period[j]);});
    }));
    return rotations(rows,side,game.lines,box,game);
  }
  return {replay,linesOK,upgrade};
})();
if (typeof module!=='undefined') module.exports=Periods;
