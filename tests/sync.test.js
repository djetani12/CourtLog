const {test}=require('node:test');
const assert=require('node:assert/strict');
const Stats=require('../stats');
const Game=require('../game');
const Periods=require('../periods');
global.Periods=Periods;
const U=require('../updates');
const fixture=require('./sync-fixture.cjs');
const now=Date.parse('2026-12-31T05:35:00Z');
function box(f) {
  const batch=U.schedule([f.schedule],20261220,20261231,new Set(),new Set());
  U.sports(batch,f.team,f.player,f.roster);
  return batch[f.id];
}
function harness(fixtures) {
  const games={}, calls=[], changes=[];
  let state={};
  async function refresh(extra={}) {
    const result=await U.refresh({games,state,through:20261229,now,mode:'manual',baseGame:async()=>null,
      publish:async data=>changes.push(structuredClone(data)),download:async()=>[],
      table:async (name,year,params)=>{
        calls.push([name,year]);
        if (name==='plays') return Object.fromEntries(fixtures.filter(f=>params.games[f.id]).map(f=>
          [f.id,Periods.replay(params.games[f.id],f.events)]));
        return fixtures.flatMap(f=>f[name]||[]);
      },...extra});
    state=result.state;
    return result;
  }
  return {games,calls,changes,refresh};
}
test('same official date after midnight, scheduled → final → paired boxes → delayed periods, repeat idempotence',async()=>{
  assert.deepEqual(U.eastern(now),{date:20261231,hour:0});
  assert.equal(U.eastern(now-3600000).date,20261230);
  assert.equal(U.interval({days:[20261230]},now),900000);
  const f=fixture(), late=fixture(22609002);
  const batch=[f,{...late,schedule:{...late.schedule,home_wl:null,away_wl:null}}];
  const h=harness(batch);
  await h.refresh();
  assert.ok(h.games[f.id].sides[1].periods);
  assert.ok(h.games[late.id].partial);
  batch[1]={...late,team:[],events:[]};
  await h.refresh();
  assert.equal(h.games[late.id].partial,false);
  assert.equal(h.games[late.id].sides[0].total,undefined);
  batch[1]={...late,events:[]};
  await h.refresh();
  assert.ok(h.games[late.id].sides[0].complete);
  assert.equal(h.games[late.id].sides[0].periods,undefined);
  batch[1]=late;
  await h.refresh({now:now+12*86400000});
  assert.ok(h.games[late.id].sides[0].periods);
  assert.deepEqual(U.missing(h.games[late.id]),[]);
  assert.equal((await h.refresh({now:now+12*86400000})).changed,false);
  assert.equal(Object.keys(h.games).length,2);
});
test('older player caches, corrected box, explicit inactive, participant wins, weaker results cannot erase a box',()=>{
  const f=fixture(), g=box(f), p=9000001;
  const row=[g.date,g.id,0,1,0,...g.sides[0].full[0]];
  const old=U.legacy({logs:{[p]:[row,row]},names:{[p]:'New Player'},absences:{[p]:[[g.id,0]]}},20261229)[g.id];
  assert.ok(old.partial);
  assert.deepEqual(old.sides[0].ids,[p]);
  assert.deepEqual(old.sides[0].out,{});
  const upgraded=U.merge(old,g);
  assert.equal(upgraded.sides[0].out[9000020],'Inactive');
  assert.equal(upgraded.sides[0].ids.length,5);
  const periods=Periods.replay(g,f.events);
  upgraded.lines=periods.lines;
  upgraded.sides.forEach((s,i)=>s.periods=periods.sides[i].periods);
  assert.deepEqual(U.merge(upgraded,old).sides[0].periods,periods.sides[0].periods);
  f.player[1].assists=f.team[0].assists=1;
  const fixed=U.merge(upgraded,box(f));
  assert.equal(fixed.sides[0].full[1][3],1);
  assert.equal(fixed.sides[0].periods,undefined);
  assert.equal(upgraded.sides[0].full[1][3],0);
  f.player[1].assists=2;
  assert.equal(box(f).sides[0].complete,0);
  assert.equal(U.merge(fixed,box(f)).sides[0].full[1][3],1);
});
for (const [id,ot] of [[22609001,0],[42609001,1],[52609001,2],[22609002,3]]) {
  test('verified replay and regulation halves for '+id+' OT count '+ot,()=>{
    const f=fixture(id,ot),g=box(f), replay=Periods.replay(g,f.events);
    assert.equal(replay.lines[0].length,4+ot);
    assert.ok(Periods.linesOK(g.sides,replay.lines));
    assert.deepEqual(Game.leaders(g.sides,1).map(e=>e.id),[9000011]);
    const side={...g.sides[1],...replay.sides[1]};
    assert.equal(Stats.periodStats(side,9000011,'2H')[1],ot?4:5);
    assert.equal(Stats.periodStats(side,9000012,'1Q')[1],0);
    assert.equal(Stats.periodStats(side,9000012,'1Q')[0],720);
    assert.equal(side.periods.at(-1)[0][0],ot?300:720);
    assert.equal(Periods.replay(g,f.events.slice(0,-1)),undefined);
    const bad=structuredClone(f.events);
    bad[0].off_player_1=bad[0].def_player_1;
    assert.equal(Periods.replay(g,bad),undefined);
    bad[0]=f.events[0];
    bad[1].game_id=1;
    assert.equal(Periods.replay(g,bad),undefined);
  });
}
test('event replay follows substitutions, rejects ambiguity and does not fabricate nonparticipation',()=>{
  const f=fixture(),g=box(f),s=g.sides[0];
  const bench=9000999;
  s.ids.push(bench);g.names[bench]='Test Substitute';
  s.full.push(Array(17).fill(0));s.full.at(-1)[0]=100;s.full[1][0]-=100;
  const sub={game_id:g.id,person_id:s.ids[1],seconds_remaining:100,period:1,is_substitution:true,description:'SUB: Substitute FOR Player'};
  f.events.splice(3,0,sub);
  const result=Periods.replay(g,f.events);
  assert.equal(result.sides[0].periods[0].at(-1)[0],100);
  assert.equal(result.sides[0].periods[1].at(-1),null);
  sub.description='SUB: Unknown FOR Player';
  assert.equal(Periods.replay(g,f.events),undefined);
});
test('postponement, out-of-order discovery, cross-season catch-up and provider outage',async()=>{
  const f=fixture(), h=harness([f]);
  const pending={...f.schedule,home_wl:null,away_wl:null};
  await h.refresh({table:async name=>name==='schedule'?[pending]:[],through:20250501});
  assert.deepEqual(h.calls,[]);
  f.schedule.game_date='2026-12-31';
  await h.refresh();
  assert.equal(h.games[f.id].date,20261231);
  const snapshot=structuredClone(h.games);
  const fail=async()=>{throw Error('offline');};
  const {state}=await h.refresh({table:fail,download:fail,now:now+100000});
  assert.ok(state.errors.length && state.failures);
  assert.equal(state.checked,now);
  assert.deepEqual(h.games,snapshot);
  assert.ok(U.interval(state,now)<U.interval({...state,failures:2},now));
  const recovery=harness([f]);
  await recovery.refresh({through:20250501});
  assert.deepEqual(recovery.calls.filter(([n])=>n==='schedule').map(x=>x[1]),[2027,2026,2025]);
});
test('malformed opponents, clocks and unconfirmed results are withheld',()=>{
  const f=fixture();
  f.team[1].side='away';
  assert.equal(box(f).sides[0].total,undefined);
  f.team[1].side='home';
  f.team[1].minutes='239:54';
  assert.equal(box(f).sides[1].complete,0);
  f.schedule.away_wl='W';
  assert.equal(box(f).partial,true);
  f.schedule.away_team_id=f.schedule.home_team_id;
  assert.throws(()=>box(f),/identity/);
  assert.throws(()=>U.parse('Games','<html>failure</html>',20261230),/header/);
});

test('comparison keys match the shipped snapshot; a changed count cannot be skipped',async()=>{
  const {readFileSync}=require('node:fs'), {runInNewContext}=require('node:vm');
  const archive=runInNewContext(readFileSync('archive.js','utf8')+'; Archive',{
    Stats,Blob,Response,DecompressionStream,atob,document:{getElementById:()=>null},
    fetch:async path=>new Response(readFileSync(path))
  });
  await archive.init();
  const recent=require('../data/recent.json');
  assert.equal(recent.through,require('../data/index.json').through);
  const game=await archive.game(+Object.keys(recent.hashes).at(-1));
  assert.ok(await U.matchesBundle(game,recent.hashes));
  game.sides[0].full[0][2]++;
  assert.equal(await U.matchesBundle(game,recent.hashes),false);
});

test('a later discovery pass catches an older missing ID and rejects a mismatched schedule',()=>{
  const f=fixture();
  const late=U.schedule([f.schedule],20270110,20270117,new Set(),new Set(),20261229,{});
  assert.equal(late[f.id].date,20261230);
  assert.throws(()=>U.schedule([f.schedule,{...f.schedule,home_pts:12}],20261230,20261231,new Set(),new Set()));
  assert.throws(()=>U.schedule([{...f.schedule,game_date:'2026-02-30'}],20260101,20261231,new Set(),new Set()));
});

test('new players remain keyed by ID over a trade; play-in availability and team zero work',()=>{
  const f=fixture(), traded=fixture(52609002);
  traded.schedule.away_team_id=1610612739;
  for (const r of [...traded.team,...traded.player,...traded.roster])
    if (r.team_id===1610612737) r.team_id=1610612739;
  const rows=[box(f),box(traded)].map(g=>[g.date,g.id,g.sides[0].team,1,0,...g.sides[0].full[0]]);
  const cache=U.legacy({logs:{9000001:rows},names:{9000001:'Trade Example'}},20261229);
  assert.deepEqual(Object.values(cache).map(g=>g.sides[0].team),[0,2]);
  const query={conditions:[],n:1,type:'playin'};
  assert.equal(Stats.selectTeam(rows,query,{})[0][2],2);
  assert.equal(Stats.selectTeam(rows,{...query,type:'all',subject:0},{})[0][1],f.id);
});

test('OKC-style initial and surname distinguish teammates; duplicate initials remain ambiguous',()=>{
  const f=fixture(),g=box(f),s=g.sides[0];
  for (const name of ['Kenrich Williams','Jaylin Williams']) {
    const id=9001000+s.ids.length;
    g.names[id]=name;
    s.ids.push(id);
    s.full.push(Array(17).fill(0));
  }
  s.full[1][0]-=200;
  s.full[5][0]=s.full[6][0]=100;
  const sub={game_id:g.id,person_id:s.ids[1],seconds_remaining:200,period:1,is_substitution:true,
    description:'SUB: K. Williams FOR Player'};
  f.events.splice(3,0,sub,{...sub,person_id:s.ids[5],seconds_remaining:100,description:'SUB: J. Williams FOR K. Williams'});
  assert.equal(Periods.replay(g,f.events).sides[0].periods[0][5][0],100);
  g.names[s.ids[5]]="Kén-Rich O’Williams Jr.";
  for (const variant of ["K. O'Williams","O-Williams, Kenrich Jr.","Kén Rich OWilliams Jr"]) {
    sub.description='SUB: '+variant+' FOR Player';
    assert.ok(Periods.replay(g,f.events));
  }
  sub.description='SUB: K. Williams FOR Player';
  g.names[s.ids[5]]='Kenrich Williams';
  g.names[s.ids[6]]='Kevin Williams';
  assert.match(Periods.replay(g,f.events,[],reason=>reason),/Unresolved substitution/);
});

test('SAC-style substitution already in the opening five requires both boundary stints',()=>{
  const f=fixture(),g=box(f),s=g.sides[0],out=9001000;
  s.ids.push(out);
  g.names[out]='Test Hunter';
  g.names[s.ids[1]]='Test Achiuwa';
  s.full.push(Array(17).fill(0));
  s.full[5][0]=720;
  s.full[1][0]-=720;
  f.events.find(r=>r.period===3 && r.is_period).off_player_2=out;
  f.events.splice(f.events.findIndex(r=>r.period===4)+1,0,{game_id:g.id,period:4,seconds_remaining:720,
    is_substitution:true,person_id:out,description:'SUB: Achiuwa FOR Hunter'});
  const stint={rotation_complete:true,team_id:1610612737,in_time_real:21600,out_time_real:21600,person_id:out,pt_diff:0};
  assert.equal(Periods.replay(g,f.events,[stint]),undefined);
  const replay=Periods.replay(g,f.events,[stint,{...stint,person_id:s.ids[1],out_time_real:28800}]);
  assert.equal(replay.sides[0].periods[3][1][0],720);
});

test('running records use unique corrected regular finals through selected date, require complete count',()=>{
  const g={date:20261230,id:22600476},s={team:0,gamesPlayed:2};
  const row=(id,date,pts)=>Object.assign(Array(23),{0:date,1:id,2:0,6:pts,22:100});
  const rows=[row(22500001,20260401,101),row(42600001,20261201,101),row(52600001,20261201,101),
    row(22600477,20261231,101),row(22600470,20261229,101),row(g.id,g.date,99)];
  assert.equal(U.record(g,s,rows),'1-1');
  assert.equal(U.record(g,s,[...rows,row(22600470,20261229,98)]),'0-2');
  assert.equal(U.record(g,{...s,gamesPlayed:3},rows),undefined);
  assert.equal(U.record({...g,id:42600001},s,rows),undefined);
});

test('independent period upgrades preserve known values and classify gaps without guessing game status',()=>{
  const f=fixture(),g=box(f);
  assert.equal(U.category({...g,partial:true}),'Awaiting provider confirmation');
  assert.equal(U.category({...g,sides:[{}]}),'Missing essential statistics');
  const first=Periods.replay(g,f.events);
  first.sides[0].periods[0][0][16]=null;
  U.applyPeriods(g,first);
  assert.deepEqual(U.missing(g),['quarter plus/minus']);
  assert.equal(U.category(g),'Partial supplementary statistics');
  const next=Periods.replay(g,f.events);
  next.sides[0].periods[0][0][3]=null;
  U.applyPeriods(g,next);
  assert.deepEqual(U.missing(g),[]);
  assert.equal(g.sides[0].periods[0][0][3],0);
});

test('verified rotations upgrade event margins and survive a stale retry',()=>{
  const f=fixture(),g=box(f);
  const stints=g.sides.flatMap((s,h)=>s.ids.map(person_id=>({person_id,team_id:1610612737+h,
    rotation_complete:true,in_time_real:0,out_time_real:28800,pt_diff:h?1:-1})));
  const official=Periods.replay(g,f.events,stints);
  assert.equal(official.verifiedRotation,true);
  const stale=Periods.replay(g,f.events);
  const periods=stale.sides[0].periods;
  periods[0][1][16]=1;
  periods[1][1][16]=-1;
  periods[0][2][16]=null;
  U.applyPeriods(g,structuredClone(stale));
  U.applyPeriods(g,official);
  assert.deepEqual(U.missing(g),[]);
  U.applyPeriods(g,stale);
  assert.deepEqual(g.sides[0].periods,official.sides[0].periods);
});

function rawRotation(g) {
  return {parameters:{GameID:g.id},resultSets:g.sides.map((s,h)=>({
    name:h?'HomeTeam':'AwayTeam',headers:['GAME_ID','TEAM_ID','PERSON_ID','IN_TIME_REAL','OUT_TIME_REAL','PT_DIFF'],
    rowSet:s.ids.map(p=>[g.id,1610612737+s.team,p,0,28800,h?1:-1])
  }))};
}
function rawSummary(g) {
  const sides=g.sides.map((s,h)=>({teamId:1610612737+s.team,score:s.pts,
    periods:[2,2,2,2+h].map((score,i)=>({period:i+1,score})),
    inactives:[{personId:9000100+h,firstName:'Inactive',familyName:'Reserve'}]}));
  return {boxScoreSummary:{gameId:g.id,gameStatus:3,gameCode:g.date+'/ATLBOS',awayTeam:sides[0],homeTeam:sides[1]}};
}

test('NYK–UTA pattern: isolate a single bad margin, require continuous clocks and reject multiple conflicts',()=>{
  const f=fixture(),g=box(f), raw=rawRotation(g);
  raw.resultSets[1].rowSet[0][5]=-1;
  const rows=U.gameRotations(g,raw);
  const replay=Periods.replay(g,f.events,rows);
  assert.equal(replay.rotation,'balanced');
  assert.deepEqual(replay.sides[1].periods.map(q=>q[0][16]),[0,0,0,1]);
  const broken=structuredClone(rows);
  broken[0].out_time_real=28799;
  assert.equal(Periods.replay(g,f.events,broken).verifiedRotation,false);
  rows[0].pt_diff=1;
  assert.equal(Periods.replay(g,f.events,rows).verifiedRotation,false);
  raw.resultSets[1].rowSet[0][1]--;
  assert.throws(()=>U.gameRotations(g,raw),/Invalid rotation/);
});

test('scoring-clock swaps: recover unique margins but leave two feasible quarters unknown',()=>{
  const f=fixture(),g=box(f),s=g.sides[0],bench=9000999;
  s.ids.push(bench);
  g.names[bench]='Test Substitute';
  s.full.push(Array(17).fill(0));
  for (const q of [1,2]) {
    const i=f.events.findIndex(e=>e.period===q && e.is_field_goal);
    f.events[i+1].seconds_remaining=100;
    f.events.splice(i,0,{period:q,seconds_remaining:200,game_id:g.id,person_id:s.ids[1],
      is_substitution:true,description:'SUB: Substitute FOR Player'});
    s.full.at(-1)[0]+=200;
    s.full[1][0]-=200;
  }
  s.full.at(-1)[16]=-4;
  s.full[1][16]=3;
  const exact=Periods.replay(g,f.events).sides[0];
  assert.deepEqual(exact.periods.map(q=>q[1][16]),[2,2,0,-1]);
  assert.equal(Stats.periodStats({...s,...exact},bench,'1H')[16],-4);
  s.full.at(-1)[16]=-2;
  s.full[1][16]=1;
  const uncertain=Periods.replay(g,f.events).sides[0];
  assert.deepEqual(uncertain.periods.map(q=>q[1][16]),[null,null,0,-1]);
  assert.equal(Stats.periodStats({...s,...uncertain},bench,'1H')[16],null);
});

test('summary requires matching final, both affirmative lists and no participating inactive',()=>{
  const f=fixture(),g=box({...f,roster:[]}),x=rawSummary(g);
  x.boxScoreSummary.homeTeam.inactives=[];
  U.summary(g,x);
  assert.ok(U.missing(g).includes('inactive reports'));
  assert.equal(g.sides[0].out[9000100],'Inactive');
  x.boxScoreSummary.homeTeam.inactives=[{personId:g.sides[1].ids[0],familyName:'Player'}];
  assert.throws(()=>U.summary(g,x),/Conflicting inactive/);
  x.boxScoreSummary.awayTeam.score++;
  assert.throws(()=>U.summary(g,x),/Conflicting game/);
  U.summary(g,rawSummary(g));
  assert.ok(!U.missing(g).includes('inactive reports'));
  const corrected=box(f);
  corrected.sides[0].ids[0]=9000100;
  assert.equal(U.merge(g,corrected).sides[0].out[9000100],undefined);
});

test('after-midnight web scoreboard requires scheduled sides, Eastern date, completed status and winner',()=>{
  const f=fixture(),g=box({...f,schedule:{...f.schedule,home_wl:null}}), batch={[g.id]:g};
  const competitors=[{id:'2',homeAway:'home',score:'9',winner:true},{id:'1',homeAway:'away',score:'8',winner:false}];
  const e={date:'2026-12-31T02:00Z',competitions:[{competitors}],status:{type:{state:'in',completed:false}}};
  U.scoreboard(batch,g.date,[e]);
  assert.equal(U.category(g),'Last reported in progress');
  e.status.type={state:'post',completed:true};
  competitors[0].winner=false;
  U.scoreboard(batch,g.date,[e]);
  assert.ok(g.partial);
  competitors[0].winner=true;
  U.scoreboard(batch,20261231,[e]);
  assert.ok(g.partial);
  U.scoreboard(batch,g.date,[e]);
  assert.equal(g.partial,false);
  assert.deepEqual(g.sides.map(s=>s.pts),[8,9]);
  assert.ok(g.sides.every(s=>!s.total));
});

test('automatic supplemental retry upgrades cached periods without another season event read',async()=>{
  const f=fixture(),g=box(f),h=harness([{...f,roster:[]}]);
  const calls=[];
  let ready=false;
  const json=async name=>{
    calls.push(name);
    return ready?(name==='gamerotation'?rawRotation(g):rawSummary(g)):null;
  };
  await h.refresh({json});
  h.games[g.id].sides[0].periods[0][0][16]=null;
  const before=calls.length;
  ready=true;
  await h.refresh({mode:'auto',now:now+15*60000,json});
  assert.equal(calls.length,before);
  const {state}=await h.refresh({mode:'auto',now:now+30*60000,json});
  assert.equal(h.calls.filter(([key])=>key==='plays').length,1);
  assert.equal(h.games[g.id].verifiedRotation,true);
  assert.deepEqual(U.missing(h.games[g.id]),[]);
  assert.deepEqual(state.coverage,{roster:g.date,rotations:g.date});
  const saved=structuredClone(h.games);
  await h.refresh({json:async()=>null});
  assert.deepEqual(h.games,saved);
});

test('traditional JSON fallback requires both reconciled sides and retains explicit DNP only',()=>{
  const f=fixture(),g=box({...f,team:[],player:[],roster:[]});
  const camel=row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k.replace(/_(.)/g,(_,c)=>c.toUpperCase()),v]));
  const sides=f.team.map(t=>({teamId:t.team_id,statistics:camel(t),
    players:f.player.filter(r=>r.team_id===t.team_id).map(r=>({...camel(r),statistics:camel(r)}))}));
  sides[0].players.push({personId:9000123,firstName:'Test',familyName:'Reserve',comment:'DNP - Coach',statistics:{}});
  const data={boxScoreTraditional:{gameId:g.id,awayTeam:sides[0],homeTeam:sides[1]}};
  const verified=U.traditional(g,data);
  assert.ok(verified.sides.every(s=>s.complete));
  assert.equal(verified.sides[0].out[9000123],'DNP - Coach');
  assert.ok(U.missing(verified).includes('inactive reports'));
  sides[1].players.pop();
  assert.throws(()=>U.traditional(g,data),/Unreconciled/);
  assert.ok(g.sides.every(s=>!s.total));
});

test('targeted historical repair publishes verified periods, keeps good cells on outage and conflict',async()=>{
  const f=fixture(22209001);
  f.schedule.game_date='2022-11-05';
  const batch=U.schedule([f.schedule],20221101,20221106,new Set(),new Set());
  U.sports(batch,f.team,f.player,f.roster);
  const g=batch[f.id], original=structuredClone(g), published=[];
  const result=await U.repair(g,{publish:async changes=>published.push(changes[g.id]),
    json:async()=>rawRotation(g),table:async(name,year,params)=>{
      assert.equal(name,'plays');assert.equal(year,2023);assert.equal(params.reuse,true);
      assert.deepEqual(Object.keys(params.games),[String(g.id)]);
      return {[g.id]:Periods.replay(g,f.events,params.rotations[g.id])};
    }});
  assert.equal(result.changed,true);
  assert.deepEqual(g,original);
  assert.equal(published.length,1);
  const good=published[0], side=good.sides[0];
  assert.equal(Stats.periodStats(side,side.ids[0],'1H')[1],4);
  side.periods[0][1][3]=null;
  const prior=structuredClone(good);
  for (const failed of [true,false]) {
    const outcome=await U.repair(good,{json:async()=>rawRotation(g),table:async()=>{
      if (failed) throw Error('fixture outage');
      const next=Periods.replay(g,f.events);
      next.sides[0].periods[0][0][1]=0;
      return {[g.id]:next};
    },publish:async()=>assert.fail('should not overwrite')});
    assert.equal(outcome.changed,false);
    assert.match(outcome.reason,failed?/outage/:/conflict/);
    assert.deepEqual(good,prior);
  }
});

test('stint scoring corrections need verified clocks and explicit quarter-confined point totals',()=>{
  const f=fixture(),g=box(f),p=g.sides[0].ids;
  f.events.find(e=>e.person_id===p[0] && e.period===4).person_id=p[1];
  const rows=U.gameRotations(g,rawRotation(g)).flatMap(r=>[0,1,2,3].map(i=>({...r,
    in_time_real:i*7200,out_time_real:(i+1)*7200,pt_diff:i===3?r.pt_diff:0,
    player_pts:r.person_id===p[0]?2:r.person_id===9000011?2+Number(i===3):0})));
  assert.equal(Periods.replay(g,f.events),undefined);
  const result=Periods.replay(g,f.events,rows);
  assert.ok(result.verifiedRotation);
  assert.equal(result.sides[0].periods[3][0][1],2);
  assert.equal(result.sides[0].periods[3][0][6],null);
  assert.equal(result.sides[0].periods[3][1][1],0);
  rows[3].player_pts=null;
  assert.equal(Periods.replay(g,f.events,rows),undefined);
  rows[3].player_pts=2;
  rows[3].out_time_real--;
  assert.equal(Periods.replay(g,f.events,rows),undefined);
});

test('a newly recovered period pair may still have unknown fields',async()=>{
  const f=fixture(),g=box(f);
  let saved;
  const result=await U.repair(g,{json:async()=>rawRotation(g),table:async()=>{
    const replay=Periods.replay(g,f.events);
    replay.sides[0].periods[0][0][14]=null;
    replay.sides[0].periods[0][0][15]=null;
    return {[g.id]:replay};
  },publish:async changes=>saved=changes[g.id]});
  assert.ok(result.changed);
  assert.equal(saved.sides[0].periods[0][0][14],null);
  assert.equal(saved.sides[1].periods.length,4);
});

test('7.1: missing clocks remain unknown; complete ID-matched boxes fill them without replacing counts',()=>{
  const f=fixture(), verified=box(f);
  f.player[0].minutes=null;
  f.player[0].comment='DNP - Coach';
  f.player[1].minutes='47:60';
  const incomplete=box(f);
  assert.equal(incomplete.sides[0].full[0][0],null);
  assert.equal(incomplete.sides[0].full[1][0],2880);
  assert.equal(incomplete.sides[0].complete,0);
  const recovered=U.reconcile(incomplete,verified);
  assert.equal(recovered.sides[0].complete,1);
  assert.equal(recovered.sides[0].full[0][0],2880);
  verified.sides[0].ids[0]++;
  assert.equal(U.reconcile(incomplete,verified).sides[0].complete,0);
  f.player[0].minutes='0:00';
  assert.equal(box(f).sides[0].full[0][0],0);
});

test('7.1: only side-linked affirmative evidence resolves a blank nonparticipant',()=>{
  const f=fixture(),p=9000020;
  f.player.push({...f.player[1],minutes:'',person_id:p,position:'',plus_minus_points:0});
  const g=box({...f,roster:[]});
  assert.equal(g.sides[0].complete,0);
  U.sports({[f.id]:g},[],[],[f.roster[1]]);
  assert.equal(g.sides[0].complete,0);
  U.sports({[f.id]:g},[],[],[f.roster[0]]);
  assert.equal(g.sides[0].complete,1);
  assert.equal(g.sides[0].out[p],'Inactive');
});

test('7.1: require consistent rotation graph, positive stints and player scoring before margin recovery',()=>{
  const f=fixture(),g=box(f);
  const rows=U.gameRotations(g,rawRotation(g)).map((r,i)=>({...r,player_pts:f.player[i].points}));
  g.sides[0].full[0][16]=-9;
  U.verify(g);
  assert.ok(!U.repairMargins(g,rows.slice(1)));
  assert.ok(!U.repairMargins(g,[{...rows[0],player_pts:0},...rows.slice(1)]));
  assert.ok(!U.repairMargins(g,[{...rows[0],pt_diff:2},...rows.slice(1)]));
  assert.ok(U.repairMargins(g,rows));
  assert.equal(g.sides[0].full[0][16],-1);
  assert.ok(g.sides.every(s=>s.complete));
});

test('7.1: a partial targeted improvement never reports no new values',async()=>{
  const f=fixture(),g=box({...f,roster:[]}), summary=rawSummary(g);
  summary.boxScoreSummary.homeTeam.inactives=[];
  const result=await U.repair(g,{json:async key=>key==='boxscoresummaryv3'?summary:rawRotation(g),
    table:async()=>({[g.id]:Periods.replay(g,f.events)})});
  assert.ok(result.changed);
  assert.match(result.reason,/Partial recovery/);
  assert.doesNotMatch(result.reason,/No additional/);
});
