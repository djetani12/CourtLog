// Bounded, offline current-season pass after build_games.py. Dry run by default.
const fs=require('node:fs'), vm=require('node:vm'), z=require('node:zlib'), assert=require('node:assert/strict');
global.Periods=require('../periods');
const U=require('../updates');
const [moore,cache,mode]=process.argv.slice(2);
const read=n=>JSON.parse(fs.readFileSync('data/'+n+'.json'));
const unpack=s=>JSON.parse(z.gunzipSync(Buffer.from(s,'base64')));
const pack=v=>z.gzipSync(JSON.stringify(v)).toString('base64');
const source=file=>fs.readFileSync(file,'utf8');
const decode=vm.runInNewContext(['vendor/parquet.js','periods.js','feed-worker.js'].map(source).join('\n')+
  ';decode',{self:{},TextDecoder,TextEncoder,structuredClone,ArrayBuffer,Uint8Array,DataView,console});
const meta=read('index'), teams=read('teams'), misses=read('absences');
const year=Math.floor(meta.through/10000)+Number(meta.through%10000>=901), from=(year-1)*10000+901;
function prefix(name) {
  const fd=fs.openSync(moore+'/'+name+'.csv','r');
  try {
    for (let size=262144;size<=16777216;size*=2) {
      const buf=Buffer.alloc(size), n=fs.readSync(fd,buf,0,size,0);
      const data=U.parse(name,buf.toString('utf8',0,n),from,n<size);
      if (data) return data.filter(r=>Number(r[name==='PlayerStatistics'?4:1].slice(0,10).replaceAll('-',''))<=meta.through);
    }
    throw Error('Season boundary missing: '+name);
  } finally {fs.closeSync(fd);}
}
async function table(name) {
  const path=cache+'/'+name;
  const file=new Uint8Array(fs.readFileSync(fs.existsSync(path+'_'+year+'.parquet')?path+'_'+year+'.parquet':path+'.parquet')).buffer;
  return decode({file});
}
async function audit() {
  const csv=Object.fromEntries(['Games','TeamStatistics','PlayerStatistics'].map(n=>[n,prefix(n)]));
  const schedule=await table('nba_schedule'), team=await table('team_boxscores'), stints=await table('game_rotations');
  const primary=U.moore(csv), other=U.schedule(schedule,from,meta.through,new Set(),new Set());
  const roster=await table('game_rosters'), boxes=await table('player_boxscores');
  U.sports(other,team,boxes,roster);
  const rotations={}, reports={};
  for (const r of stints) (rotations[Number(r.game_id)]??=[]).push(r);
  for (const r of roster) (reports[Number(r.game_id)]??=[]).push(r);
  const logs={}, parts={}, shards={}, teamLogs={}, absent={}, games={}, rows={}, dirty=new Set();
  const stats={finals:0,appearances:0,zeros:0,missing:0,duplicates:0,overlap:0,marginGames:0,
    reboundSides:0,unverified:0,inactiveGaps:0,disputed:0,providerGames:0,official:0,comments:0};
  for (const [tm,b] of Object.entries(teams.logs)) {
    teamLogs[tm]=unpack(b);
    for (const r of teamLogs[tm]) if (r[0]>=from && Math.floor(r[1]/1e7)!==5) (rows[r[1]]??=[])[r[4]]=r;
  }
  for (const [pid,b] of Object.entries(misses.logs)) for (const [id,t] of unpack(b))
    if (rows[id]) (absent[id]??={})[pid]=t;
  for (const [p,,,,,,last] of meta.players) if (last>=from) {
    const part=parts[p%meta.parts]??=read(p%meta.parts);
    logs[p]=unpack(part[p]);
    for (const r of logs[p]) if (r[0]>=from) {
      const map=games[r[1]]??={};
      if (map[p]) stats.duplicates++;
      map[p]=r;
      stats.appearances++;
      if (r[5]===0) stats.zeros++;
      if (absent[r[1]]?.[p]!=null) stats.overlap++;
    }
  }
  const groups={};
  for (const key of Object.keys(rows)) {
    const id=+key, group=Math.floor(id/100), shard=shards[group%64]??=read('games/'+group%64);
    const raw=(groups[group]??=unpack(shard[group]))[id], pair=rows[id], src=primary[id], alt=other[id];
    assert(src && alt && !src.partial && !alt.partial && U.identity(src,alt) && U.identity({...raw,id},src),key);
    assert(pair[0] && pair[1] && pair.every((r,h)=>r[0]===src.date && r[2]===src.sides[h].team && r[6]===alt.sides[h].pts &&
      r[6]===src.sides[h].pts && r[6]===raw.sides[h].pts && r[22]===pair[1-h][6]),key);
    stats.finals++;
    if (raw.sides.some(s=>!s.complete)) stats.unverified++;
    if (raw.sides.some(s=>!s.inactive && !Object.values(s.out).includes('Inactive'))) stats.inactiveGaps++;
    if (raw.sides.some((s,h)=>s.ids.reduce((n,p)=>n+games[id][p][21],0)!==5*pair[h][21])) stats.marginGames++;
    if (src.sides.some((s,h)=>s.ids.some((p,i)=>{
      const a=alt.sides[h], r=a.full[a.ids.indexOf(p)];
      return r && s.full[i].some((v,k)=>k && v!==r[k]);
    }))) stats.providerGames++;
    let fixed=U.reconcile(src,alt);
    U.sports({[id]:fixed},[],[],reports[id]||[]);
    U.repairMargins(fixed,rotations[id]);
    let disputed=false;
    for (const [h,s] of raw.sides.entries()) {
      const a=alt.sides[h], f=fixed.sides[h], t=pair[h], log=games[id];
      if (a.total && a.total[2]!==t[7] && t[17]==null) stats.reboundSides++;
      if (s.complete) {
        assert(Math.abs(s.ids.reduce((n,p)=>n+log[p][5],0)-t[5])<=s.ids.length,key);
        assert(s.ids.every(p=>log[p][5]!=null && log[p][5]<=t[5]/5),key);
      }
      assert.equal(new Set(s.ids).size,s.ids.length);
      assert.deepEqual(s.ids.slice().sort(),Object.keys(log).map(Number).filter(p=>log[p][4]===h).sort());
      if (a.inactive) {
        s.inactive=true;
        const documented=Object.keys(a.out).filter(p=>a.out[p]==='Inactive' && s.out[p]!=='Inactive' ||
          a.reportedInactive?.includes(Number(p))).map(Number);
        if (documented.length) s.reportedInactive=documented;
      }
      for (const p of a.ids) {
        if (!log[p]) stats.missing++;
        else if (a.full[a.ids.indexOf(p)].some((v,k)=>k && v!==log[p][5+k])) disputed=true;
      }
      if (f.conflicts) s.conflicts=f.conflicts;
      if (!s.complete && f.unresolved?.length) {s.unresolved=f.unresolved;s.ambiguous=true;}
      if (!f.complete) {
        if (!s.complete) console.log('Unverified',id,h,f.unresolved,f.full.filter(r=>r.includes(null)).length);
        continue;
      }
      if (s.complete && !fixed.marginSource) continue;
      delete s.unresolved;
      delete s.ambiguous;
      assert(s.ids.every(p=>f.ids.includes(p)),key);
      for (const [j,p] of f.ids.entries()) {
        const r=f.full[j], old=log[p];
        if (!old || old[5]===0 || old[5]==null) {
          const box=a.full[a.ids.indexOf(p)];
          assert(a.complete && box && box[0]===r[0] && r[0]>0,key);
          if (!old) {
            const stints=rotations[id].filter(x=>Number(x.person_id)===p && Number(x.team_id)===1610612737+s.team && x.rotation_complete);
            assert(Math.abs(stints.reduce((n,x)=>n+Number(x.out_time_real)-Number(x.in_time_real),0)/10-r[0])<=1,key);
            assert(!s.periods && absent[id]?.[p]==null && logs[p],key);
            s.ids.push(p);
            delete s.out[p];
            logs[p].push([...t.slice(0,5),...r]);
            dirty.add(p);
            continue;
          }
        }
        assert(old.slice(6,21).every((v,i)=>v===r[i+1]),key);
        if (old[5]!==r[0] || old[21]!==r[16]) {
          assert(old[5]===0 || old[5]==null || old[5]===r[0],key);
          if (old[21]!==r[16]) {
            assert(fixed.marginSource);
            for (const q of s.periods||[]) if (q[s.ids.indexOf(p)]) q[s.ids.indexOf(p)][16]=null;
          }
          old[5]=r[0];old[21]=r[16];dirty.add(p);
        }
      }
      if (fixed.marginSource) raw.marginSource=fixed.marginSource;
      if (t[7]!==f.total[2]) {
        assert(a.complete && [2,12,13].every(i=>a.total[i]===f.total[i]) && t[17]==null && t[18]==null);
        for (const i of [2,12,13]) t[5+i]=f.total[i];
      }
      assert.deepEqual(t.slice(5,22),f.total,key);
      s.complete=t[23]=pair[1-h][24]=1;
    }
    if (disputed) stats.disputed++;
  }
  for (const r of [...roster,...boxes]) {
    const id=Number(r.game_id), p=Number(r.person_id??r.player_id);
    if (!rows[id] || r.person_id && (r.minutes || !r.comment)) continue;
    assert.equal(absent[id]?.[p],Number(r.team_id)-1610612737,id+':'+p);
    stats[r.person_id?'comments':'official']++;
  }
  console.log(stats,'changed logs',dirty.size);
  if (mode==='--replay') {
    assert.equal(dirty.size,0,'Reconcile the bundle before replay');
    const feeds={schedule,team,player:boxes,roster,rotations:stints,tv:[],plays:{}};
    const d=meta.through, now=Date.UTC(Math.floor(d/10000),Math.floor(d/100)%100-1,d%100,22);
    const updated={};
    for (const pass of ['auto','manual']) {
      const result=await U.refresh({games:updated,state:{},through:from,now,mode:pass,
        baseGame:async()=>null,publish:async()=>{},download:async name=>csv[name],table:async name=>feeds[name]});
      assert.deepEqual(result.state.errors,[]);
      for (const [id,pair] of Object.entries(rows)) {
        const g=updated[id];
        assert(g && !g.partial,id);
        for (const [h,s] of g.sides.entries()) {
          const t=pair[h];
          assert.equal(s.team,t[2],id);
          assert.deepEqual(s.total,t.slice(5,22),id);
          assert.equal(s.complete,t[23],id);
          assert.equal(s.ids.length,Object.values(games[id]).filter(r=>r[4]===h).length,id);
          for (const [j,p] of s.ids.entries()) {
            assert.equal(games[id][p][4],h,id);
            assert.deepEqual(s.full[j],games[id][p].slice(5),id+':'+p);
            assert(!s.out[p],id);
          }
        }
      }
      console.log(pass,'cached full-game replay matched',stats.finals,'finals');
    }
  }
  if (mode!=='--write') return;
  assert(!stats.overlap && !stats.duplicates && stats.finals);
  const save=(n,v)=>fs.writeFileSync('data/'+n+'.json',JSON.stringify(v));
  for (const p of dirty) {
    const log=logs[p].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    parts[p%meta.parts][p]=pack(log);
    const entry=meta.players.find(r=>r[0]===p);
    entry[2]=log.at(-1)[2];
    entry[5]=log[0][0];entry[6]=log.at(-1)[0];entry[7]=log.length;
  }
  for (const i of new Set([...dirty].map(p=>p%meta.parts))) save(i,parts[i]);
  meta.reconciledFrom=from;
  save('index',meta);
  for (const [tm,log] of Object.entries(teamLogs)) if (log.at(-1)[0]>=from) teams.logs[tm]=pack(log);
  save('teams',teams);
  for (const [group,games] of Object.entries(groups)) shards[group%64][group]=pack(games);
  for (const [i,shard] of Object.entries(shards)) save('games/'+i,shard);
}
audit().catch(e=>{console.error(e);process.exitCode=1;});
