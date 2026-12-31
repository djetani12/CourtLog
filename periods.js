// SportsDataverse's possession annotations give the opening ten, not a
// reliable lineup after every action. Replay explicit substitutions in order.
const Periods = (() => {
  const plain = s => String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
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
    const intervals=[];
    for (const r of rows) {
      const p=Number(r.person_id), h=side.get(p);
      const a=Number(r.in_time_real), b=Number(r.out_time_real), d=Number(r.pt_diff);
      if (!r.rotation_complete || r.pt_diff==null || !Number.isInteger(d) || h==null ||
          Number(r.team_id)!==1610612737+game.sides[h].team || !(0<=a && a<=b && b<=bounds.at(-1))) return;
      link(a,b,h?-d:d);
      link(b,a,h?d:-d);
      intervals.push([p,a,b,d]);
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
      const pm=a===start && b===end?d:(margins.get(b)-margins.get(a))*(side.get(p)?-1:1);
      if (!Number.isFinite(pm)) return;
      const [ticks,margin]=resolved[i].get(p)||[0,0];
      resolved[i].set(p,[ticks+b-a,margin+pm]);
    }
    for (const [h,s] of game.sides.entries()) {
      for (const [i,m] of resolved.entries()) {
        const values=s.ids.map(p=>m.get(p)||[0,0]);
        if (sum(values,0)!==50*length(i+1) || sum(values,1)!==5*(lines[h][i]-lines[1-h][i])) return;
      }
      for (const [j,p] of s.ids.entries()) {
        const values=resolved.map(m=>m.get(p)||[0,0]);
        if (sum(values,1)!==s.full[j][16] || Math.abs(sum(values,0)/10-s.full[j][0])>4 ||
            values.some(([ticks],i)=>!ticks && box[i].get(p)?.[0])) return;
      }
    }
    for (const [i,m] of resolved.entries()) for (const [p,[ticks,pm]] of m) {
      box[i].get(p)[0]=ticks/10;
      box[i].get(p)[16]=pm;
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
      alias(p,game.names?.[p]?.split(' ').at(-1));
      const parts=game.names?.[p]?.split(' ');
      if (parts?.length>1) alias(p,parts[0][0]+'. '+parts.at(-1));
    }));
    for (const r of events) alias(Number(r.person_id),r.player_name);
    const box=[], lines=[[],[]], fouls=[[0,0],[0,0]];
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
      a[1]+=points;
      lines[h][q-1]+=points;
      for (const pid of lineup) period.get(pid)[16]+=side.get(pid)===h?points:-points;
    }
    if (!ended || !linesOK(sides,lines) || game.lines && JSON.stringify(lines)!==JSON.stringify(game.lines)) return reject('Incomplete or conflicting period scores');
    const verifiedRotation=!!rotations(intervals,side,lines,box,game);
    const result=[];
    for (const [h,s] of sides.entries()) {
      const periods=box.map(m=>s.ids.map(p=>m.get(p)||null));
      for (const [i,period] of periods.entries()) {
        const active=period.filter(Boolean);
        if (Math.abs(sum(active,0)-5*length(i+1))>0.01 || sum(active,1)!==lines[h][i]) return reject('Team minutes or scoring mismatch');
        if (sum(active,16)!==5*(lines[h][i]-lines[1-h][i])) for (const r of active) r[16]=null;
        for (const r of active) r[0]=Math.round(r[0]*10)/10;
      }
      for (const [j,full] of s.full.entries()) {
        const rows=periods.map(period=>period[j]).filter(Boolean);
        if (!rows.length || Math.abs(sum(rows,0)-full[0])>4) return reject('Player minutes mismatch: '+s.ids[j]);
        if (sum(rows,1)!==full[1]) return reject('Player scoring mismatch: '+s.ids[j]);
        for (let i=2;i<17;i++) if (full[i]==null || rows.some(r=>r[i]==null) || sum(rows,i)!==full[i])
          for (const row of rows) row[i]=null;
      }
      const starts=s.ids.filter(p=>opening.has(p));
      if (s.starts.length && s.starts.some(p=>!opening.has(p))) return reject('Opening five disagree with starters');
      result.push({periods,starts,...(validFouls?{fouls:fouls[h]}:{})});
    }
    return {lines,sides:result,verifiedRotation};
  }
  return {replay,linesOK};
})();
if (typeof module!=='undefined') module.exports=Periods;
