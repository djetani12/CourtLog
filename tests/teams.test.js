const {test}=require('node:test');
const assert=require('node:assert/strict');
const {gunzipSync}=require('node:zlib');
const s=require('../stats');
const index=require('../data/teams.json');
const meta=require('../data/index.json');
const absences=require('../data/absences.json');
const roster=[...meta.players,...require('../data/reserves.json')].map(s.player);
const decode=x=>x?JSON.parse(gunzipSync(Buffer.from(x,'base64'))):[];
const resolve=(text,picks)=>s.resolve(s.parse(text),roster,meta.teams,picks);
const logs=new Map();
function lookup(text,mode='confirmed') {
  const {query:q,error}=resolve(text);
  assert.ok(q,error||text);
  const people={};
  for (const id of [q.opponent,...q.conditions.map(c=>c.id)].filter(Boolean)) {
    people[id]={played:decode(require('../data/'+id%meta.parts+'.json')[id]).concat(index.played[id]||[]),
      missed:decode(absences.logs[id]).concat(index.missed[id]||[])};
  }
  if (!logs.has(q.subject)) logs.set(q.subject,decode(index.logs[q.subject]).filter(r=>r[0]<=20261229));
  return s.selectTeam(logs.get(q.subject),{...q,mode},people);
}
const dates=rows=>rows.map(r=>r[0]);

test('every modern club by code, nickname and full name; historical identities stay separate',()=>{
  for (const [i,[code,name]] of meta.teams.slice(0,30).entries()) {
    for (const term of [code,name,code==='POR'?'Trail Blazers':name.split(' ').at(-1)]) {
      assert.equal(resolve(term+' RECORD').query.subject,i);
    }
    assert.equal(lookup(code+' game log last 137 games').length,137);
  }
  assert.ok(lookup('Minneapolis Lakers record').every(r=>r[2]===41));
  assert.equal(resolve('LA record').query,undefined);
  const text='Lakers vs Curry away last 26 games';
  const result=resolve(text);
  assert.ok(!result.query);
  const pick=result.choices.find(c=>c.p?.id===201939);
  assert.equal(resolve(text,{1:pick}).query.opponent,201939);
  for (const bad of ['LAL vs Lakers','LAL vs GSW vs BOS','LAL with Luka without Luka','LAL without',
    'LAL vs Steph without Steph','LAL vs InvalidName','LAL record last -2','LAL home away']) assert.ok(resolve(bad).error,bad);
});

test('record, stats, game log and reordered matchup phrasing preserve scope',()=>{
  for (const term of ['Lakers record','LAL stats','Los Angeles Lakers game log']) {
    assert.deepEqual(dates(lookup(term+' last 100 games')),dates(lookup('Lakers record').slice(-100)));
  }
  for (const text of ['Warriors record last 50 home games','Boston Celtics record last 30 games',
    'Lakers record last 50 games against GSW','Lakers record last 25 games at home vs Warriors',
    'Lakers record last 25 games on the road vs Warriors','Lakers record at home vs Stephen Curry',
    'Lakers record at home without Luka Doncic','Lakers record vs Nuggets without Nikola Jokic',
    'Lakers record last 25 games at home vs Warriors without Stephen Curry']) {
    const q=resolve(text).query;
    const rows=lookup(text);
    assert.ok(rows.length>0,text);
    assert.ok(rows.every(r=>(!q.venue || r[4]===Number(q.venue==='home')) && (q.team==null || r[3]===q.team)));
    if (q.n) assert.deepEqual(dates(rows),dates(lookup(text.replace(/last \d+ /,'')).slice(-q.n)));
  }
});

test('paired final scores, opposite margins, sorted unique games, matching evidence flags',()=>{
  const games=new Map();
  let count=0;
  for (const [key,data] of Object.entries(index.logs)) {
    let previous=0;
    const seen=new Set();
    for (const row of decode(data)) {
      const [date,id,tm,opp,home,seconds,pts]=row;
      assert.ok(date>=previous && !seen.has(id) && tm===+key && tm!==opp);
      assert.ok([2,4,5].includes(Math.floor(id/1e7)));
      assert.ok(seconds===null || (seconds>=14400 && (seconds-14400)%1500===0));
      assert.ok(pts>0 && row[22]>0 && row[21]!==0 && row[21]===pts-row[22]);
      previous=date; seen.add(id);
      if (!games.has(id)) games.set(id,row);
      else {
        const other=games.get(id);
        assert.deepEqual(other.slice(0,7),[date,id,opp,tm,1-home,seconds,row[22]]);
        assert.deepEqual(other.slice(21),[-row[21],pts,row[24],row[23]]);
        games.delete(id);
        count++;
      }
    }
  }
  assert.equal(games.size,0);
  assert.ok(count>=71823);
});

test('reference finals, overtime, aggregate percentage and W%',()=>{
  const rows=lookup('Los Angeles Lakers record last 25 games');
  assert.deepEqual(s.record(rows),{rec:'19-6',pct:'.760'});
  assert.deepEqual(rows.slice(-3).map(r=>[r[0],r[6],r[22]]),[[20261225,104,126],[20261227,110,98],[20261229,131,113]]);
  assert.deepEqual(rows.at(-1).slice(5,9),[14400,131,39,32]);
  const {avg,total}=s.summarize(rows);
  assert.equal(avg[8],100*total[6]/total[7]);
  assert.equal(total[15],100*total[1]/(2*(total[7]+0.44*total[13])));
  const games=lookup('Lakers record vs Golden State Warriors');
  assert.ok(games.length>100);
  for (const [date,minutes,pts,allowed] of [[20171218,265,114,116],[20240127,290,145,144],[20210519,240,103,100]]) {
    const row=games.find(r=>r[0]===date);
    assert.deepEqual([row[5]/60,row[6],row[22]],[minutes,pts,allowed]);
  }
  assert.deepEqual(dates(lookup('LAL play-in vs Steph Curry')),[20210519]);
  assert.equal(lookup('LAL playoffs against GSW').filter(r=>r[0]>20220101).length,6);
  assert.equal(lookup('LAL regular and playoffs vs GSW').length,games.length-1);
});

test('venue and same-game availability precede last N, including both sides after trades',()=>{
  assert.equal(s.record(lookup('Lakers last 25 home games')).rec,'16-9');
  assert.deepEqual(dates(lookup('Lakers last 25 away games')),dates(lookup('LAL record on the road').slice(-25)));
  assert.equal(s.record(lookup('Lakers record last 25 games without Luka Dončić')).rec,'14-11');
  assert.equal(s.record(lookup('Lakers last 25 vs Warriors with Stephen Curry')).rec,'14-11');
  assert.deepEqual(dates(lookup('Lakers without Luka vs Warriors with Steph')),[20250206]);
  assert.deepEqual(dates(lookup('Lakers with Luka vs Warriors without Steph')),[20260228]);
  assert.deepEqual(dates(lookup('Lakers without Luka vs Warriors without Steph')),[20260207,20260409]);
  assert.deepEqual(dates(lookup('Lakers on the road without Luka vs GSW last 25')),[20260409]);
  assert.ok(lookup('Warriors vs Lakers with Luka Doncic').every(r=>r[0]>=20250210));
  assert.ok(lookup('LAL with Luka vs Steph').every(r=>r[0]>=20250210));
  assert.ok(lookup('Lakers on the road vs Nikola Jokic').length);
  assert.ok(lookup('Warriors without Stephen Curry').length);
  assert.ok(lookup('Celtics without Jayson Tatum').length);
});

test('reference scope differences: documented earlier absences and pre-trade regular games',()=>{
  const games=lookup('Lakers record last 25 games vs Warriors without Stephen Curry');
  assert.equal(s.record(games).rec,'14-4');
  assert.equal(s.record(games.filter(r=>r[0]>=20131001)).rec,'9-4');
  for (const [term,confirmed,all,regular] of [['Warriors','3-0','21-13','16-11'],['Stephen Curry','1-0','14-12','9-10']]) {
    const text='Lakers record without Luka Doncic vs '+term;
    assert.equal(s.record(lookup(text)).rec,confirmed);
    assert.equal(s.record(lookup(text,'career')).rec,all);
    assert.equal(s.record(lookup(text+' regular season','career')).rec,regular);
  }
});

test('absence cannot come from a gap or override an appearance; broad mode needs verified side and career',()=>{
  const row=lookup('LAL last 1')[0].slice(), q=resolve('Lakers without Luka').query;
  const person={played:[],missed:[]};
  const count=()=>s.selectTeam([row],q,{1629029:person}).length;
  assert.equal(count(),0);
  person.missed=[[row[1],row[2]]];
  assert.equal(count(),1);
  person.played=[row.slice(0,5)];
  assert.equal(count(),0);
  q.mode='career';
  assert.equal(count(),0);
  person.played=[[20180101,1]];
  assert.equal(count(),0);
  person.played.push([20270101,2]);
  assert.equal(count(),1);
  row[23]=0;
  assert.equal(count(),0);
});
