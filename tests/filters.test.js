const {test}=require('node:test');
const assert=require('node:assert/strict');
const {gunzipSync}=require('node:zlib');
const s=require('../stats');
const meta=require('../data/index.json');
const evidence=require('../data/absences.json');
const roster=meta.players.concat(require('../data/reserves.json')).map(s.player);
const cutoff=20261229;
const decode=encoded=>encoded?JSON.parse(gunzipSync(Buffer.from(encoded,'base64'))):[];
function games(id) {
  if (!id) return [];
  return decode(require('../data/'+id%meta.parts+'.json')[id]).filter(r=>r[0]<=cutoff);
}
const resolve=(text,picks)=>s.resolve(s.parse(text),roster,meta.teams,picks);
function query(text) {
  const result=resolve(text);
  assert.ok(result.query,result.error||'Ambiguous: '+text);
  return result.query;
}
function lookup(text) {
  const q=query(text);
  return s.select(games(q.id),q,{opposing:games(q.opponent),played:games(q.absent),missed:decode(evidence.logs[q.absent])});
}
const ids=rows=>rows.map(r=>r[1]);

// Fixed snapshot expectations only. Actual evidence comes from the separate
// SportsDataverse season import, never from these IDs.
const curryWithoutGreen=[22300463,22300478,22300490,22300504,22300525,22300536,22301169,22400058,22400383,22400550,22400565,22400604,22400619,22400628,22400644,22400673,22400685,22500291,22501215,22500612,22501199,22601223,22600344,22600390,22600408];
const lukaWithoutReaves=[22500395,22500446,22500460,22500485,22500501,22500514,22500523,22500541,22500562,22500569,22500586,22500607,22500617,22500633,22500648,22500661,22500671,22500688,22500708,22600203,22600237,22600256,22600268,22600051,22600295];
const lukaWithoutCurry=[21800232,21801092,21900208,21900482,21900602,22300952,22500866];
const curryWithoutLuka=[22400731];
for (const [term,count,total,avg,expected] of [
  ['Luka Doncic stats last 25 games at home',25,[867,174,204],'34.7 7.0 8.2'],
  ['Luka Doncic stats last 25 games on the road',25,[891,178,184],'35.6 7.1 7.4'],
  ['Luka Doncic stats last 25 games vs Warriors',25,[804,211,193],'32.2 8.4 7.7'],
  ['Luka Doncic stats last 25 games vs Stephen Curry',24,[782,203,184],'32.6 8.5 7.7'],
  ['Luka Doncic stats last 25 games at home vs Warriors',15,[473,130,127],'31.5 8.7 8.5'],
  ['Luka Doncic stats last 25 games at home vs Stephen Curry',12,[393,108,103],'32.8 9.0 8.6'],
  ['Luka Doncic stats last 25 games without Austin Reaves',25,[809,169,213],'32.4 6.8 8.5',lukaWithoutReaves],
  ['Luka Doncic stats last 25 games vs Warriors without Stephen Curry',7,[180,59,59],'25.7 8.4 8.4',lukaWithoutCurry],
  ['Stephen Curry stats last 25 games without Draymond Green',25,[588,91,162],'23.5 3.6 6.5',curryWithoutGreen],
  ['Stephen Curry stats last 25 games vs Lakers without Luka Doncic',1,[37,7,4],'37.0 7.0 4.0',curryWithoutLuka]
]) test(term,()=>{
  const rows=lookup(term),summary=s.summarize(rows);
  assert.equal(rows.length,count);
  assert.deepEqual(summary.total.slice(1,4),total);
  assert.equal(summary.avg.slice(1,4).map((v,i)=>s.format(v,i+1,true)).join(' '),avg);
  if (expected) assert.deepEqual(ids(rows),expected);
});

test('season overrides, combined matchups, custom counts and changing teams',()=>{
  const regular=lookup('Luka Doncic regular season stats last 25 games vs Steph Curry');
  const playoffs=lookup('Luka Donic playoffs vs. Stephen Curry');
  const all=lookup('Luka vs Stephen Curry career');
  assert.equal(regular.length,19);
  assert.equal(playoffs.length,5);
  assert.equal(all.length,24);
  assert.deepEqual(new Set(ids([...regular,...playoffs])),new Set(ids(all)));
  assert.ok(playoffs.every(r=>Math.floor(r[0]/100)===202205));
  assert.deepEqual(lookup('Luka Doncic playoff stats vs Warriors'),playoffs);
  const team=lookup('Luka Doncic vs GSW last 100 games');
  assert.deepEqual(new Set(team.map(r=>r[2])),new Set([5,10]));
  assert.ok(ids(team).includes(22500866));
  assert.ok(!ids(all).includes(22500866));
  assert.deepEqual(lookup('Luka Dončić last 10 away games against the Golden State Warriors'),
    team.filter(r=>r[4]===0).slice(-10));
  assert.deepEqual(lookup('Luka Doncic career at home vs Warriors without Stephen Curry'),
    team.filter(r=>r[4]===1 && lukaWithoutCurry.includes(r[1])));
  assert.ok(lookup('Luka career without Austin Reaves').every(r=>r[2]===10));
  assert.ok(games(1629029).find(r=>r[2]===10)[0]>20250206);
  assert.equal(lookup('Steph vs LAL without Luka')[0][0],20250206);
  assert.deepEqual(lookup('Luka vs Warriors vs Steph Curry career'),all);
  assert.deepEqual(lookup('LeBron James vs Michael Jordan career'),[]);
});

test('all 30 teams by name, abbreviation, nickname and location',()=>{
  for (const [i,[code,name]] of meta.teams.slice(0,30).entries()) {
    const nick=code==='POR'?'Trail Blazers':name.split(' ').at(-1);
    const city=name.slice(0,-nick.length-1);
    for (const key of [code,name,nick,...(city==='Los Angeles'?[]:[city])]) {
      const q=query('Joker versus the '+key+' last 13 road games');
      assert.equal(q.team,i,key);
      assert.equal(q.n,13);
      assert.equal(q.venue,'road');
    }
  }
  assert.deepEqual(resolve('Joker vs LA').choices.map(c=>c.team),[9,10]);
  assert.equal(query('SGA vs 76ers').n,50);
  assert.equal(query('SGA vs 76ers').team,18);
  assert.equal(query('SGA vs ATL').team,0);
  const home=lookup('Joker last 8 home games vs Celtics');
  assert.equal(home.length,8);
  assert.ok(home.every(r=>r[3]===1 && r[4]===1));
});

test('former teammates, similar names, reserves and separate stints',()=>{
  const klay=lookup('Stephen Curry vs Klay Thompson career');
  assert.equal(klay.length,7);
  assert.deepEqual(new Set(klay.map(r=>r[3])),new Set([5,11]));
  assert.ok(klay.every(r=>r[0]>=20241112));
  assert.deepEqual(ids(lookup('Luka vs Warriors without Seth Curry')),[22500866]);
  const reserve=lookup('SGA without Thomas Sorber last 9 games');
  assert.equal(reserve.length,9);
  assert.ok(reserve.every(r=>r[2]===23));
  assert.equal(games(query('Thomas Sorber').id).length,0);
  assert.deepEqual(lookup('Bill Russell career without Bob Cousy'),[]);
  const wade=lookup('LeBron James career vs Dwyane Wade');
  assert.ok(wade.some(r=>r[0]<20101001) && wade.some(r=>r[0]>20140701));
  assert.ok(!wade.some(r=>r[0]>=20101001 && r[0]<=20140701));
});

test('every active player resolves by name or an explicit duplicate-name pick',()=>{
  const active=roster.filter(p=>p.last>=20261001 && p.first<=cutoff);
  assert.ok(active.length>=500);
  for (const p of active) {
    const text=p.name+' stats last 12 games at home';
    const result=resolve(text);
    const choice=result.choices?.find(c=>c.p?.id===p.id);
    assert.equal((result.query || resolve(text,{0:choice}).query)?.id,p.id,p.name);
    const subject=p.id===1629029?'Steph':'Luka';
    for (const [word,field] of [['vs','opponent'],['without','absent']]) {
      const term=subject+' '+word+' '+p.name;
      const hit=resolve(term);
      const pick=hit.choices?.find(c=>c.p?.id===p.id);
      assert.equal((hit.query || resolve(term,{1:pick}).query)?.[field],p.id,term);
    }
  }
  for (const p of roster) assert.equal(s.normalize(s.parse(p.name).name),s.normalize(p.name));
});

test('ambiguous opponents retain other slots; never drop unknown or conflicting conditions',()=>{
  const text='Luka Donic vs. Curry last 7 games on the road without Draymond Green';
  const r=resolve(text);
  assert.ok(!r.query);
  for (const id of [201939,203552]) {
    const picked=resolve(text,{[r.index]:r.choices.find(c=>c.p.id===id)}).query;
    assert.deepEqual(picked,{id:1629029,n:7,type:'both',venue:'road',team:null,opponent:id,absent:203110,side:'opponent'});
  }
  for (const bad of ['Luka vs Luka Doncic','Luka without Luka','Luka vs Steph without Stephen Curry',
    'Luka at home away','Luka vs Lakers vs Celtics','Luka vs','Luka without','Luka vs NotARealTeam',
    'Luka without UnknownNobody','Luka last 0 games vs GSW','Luka vs GSW last -10 games',
    'Luka last 1.5 games at home','Luka last 10 career']) assert.ok(resolve(bad).error,bad);
});

test('join by game and side, not date or roster; a one-second zero-point game beats absence evidence',()=>{
  const subject=[[20260101,22500001,0,1,0],[20260102,22500002,0,1,1],[20260103,22500003,0,2,1]];
  const opposing=[[20260101,22500001,0,1,0,1400,10],[20260102,22500002,1,0,0,1,0],[20260103,22500004,2,0,0,10,1]];
  const base={type:'both',n:null};
  assert.deepEqual(s.select(subject,{...base,opponent:9},{opposing}),[subject[1]]);
  const absent={...base,absent:9,side:'opponent'};
  assert.deepEqual(s.select(subject,absent),[]);
  assert.deepEqual(s.select(subject,absent,{played:opposing,missed:[[22500002,1],[22500003,0]]}),[]);
  assert.deepEqual(s.select(subject,{...absent,side:'teammate'},{missed:[[22500001,0],[22500003,0]]}),[subject[0],subject[2]]);
  assert.deepEqual(s.select([[20260101,52500001,0,1,0]],base),[]);
});
