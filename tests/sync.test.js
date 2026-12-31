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
