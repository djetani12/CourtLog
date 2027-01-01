const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {gunzipSync}=require('node:zlib');
const Stats=require('../stats');
const Game=require('../game');
const archive=runInNewContext(readFileSync(require.resolve('../archive'),'utf8')+';Archive',{
  Stats,Blob,Response,DecompressionStream,atob,document:{getElementById:()=>null},
  fetch:async path=>new Response(readFileSync(path))
});
const ready=archive.init();
const get=async id=>{await ready;return archive.game(id)};

test('only canonical supported game routes resolve',async()=>{
  assert.equal(Game.resolve('#game/0022600470'),22600470);
  for (const hash of ['#game/22600470','#game/0002600470','#game/0022600470x','#game/<img>'])
    assert.equal(Game.resolve(hash),null);
  assert.equal(await get(29999999),null);
  assert.equal(Game.periodName(8),'4OT');
});

test('reference final, verified starters, bench, inactive, team-only turnover and leaders',async()=>{
  const g=await get(22600470);
  const [a,b]=g.sides;
  assert.equal(g.date,20261229);
  assert.deepEqual([a.team,a.pts,b.team,b.pts],[8,113,10,131]);
  assert.deepEqual([a.record,b.record],['22-10','25-8']);
  assert.equal(g.arena[0],'Crypto.com Arena');
  assert.match(g.refs[0],/39 Tyler Ford/);
  assert.equal(g.tv,'NBC');
  assert.deepEqual(Array.from(g.lines,r=>[...r]),[[27,32,24,30],[36,24,34,37]]);
  assert.deepEqual([...a.extra],[16,21,42,19,3,12,1]);
  assert.deepEqual([...b.extra],[20,20,54,12,22,13,0]);
  assert.deepEqual([...a.fouls],[3,0]);
  assert.deepEqual([...g.flow],[3,5]);
  assert.equal(a.full.reduce((sum,r)=>sum+r[14],0),18);
  assert.equal(a.total[14]+a.extra[6],19);
  assert.equal(b.total[14]+b.extra[6],17);
  assert.deepEqual([...a.starts].sort(),[1641708,201142,1631095,1630578,1627832].sort());
  assert.ok(!a.starts.includes(1642263));
  assert.ok(Object.values(a.out).includes('Inactive'));
  assert.ok(!Object.keys(a.out).some(id=>a.ids.includes(+id)));
  const amen=a.full[a.ids.indexOf(1641708)];
  assert.deepEqual([...amen.slice(1)],[15,8,8,1,0,7,13,0,1,1,2,1,7,1,4,-23]);
  assert.equal(Stats.format(Stats.stats(amen)[15],15),'54.0');
  assert.equal(Stats.format(Stats.stats(a.full[a.ids.indexOf(1642263)])[15],15),'95.8');
  assert.equal(Stats.stats(Array(17).fill(0))[15],null);
  for(const [col,n,id] of [[1,40,1629029],[2,14,1631117],[3,10,1629029],[8,7,1642263]]){
    const best=Game.leaders(g.sides,col);
    assert.ok(best.some(p=>p.id===id && p.n===n));
  }
  assert.deepEqual(Array.from(Game.leaders(g.sides,8),p=>p.id).sort(),[1629656,1642263]);
});

for(const [id,away,home,n] of [[22600470,113,131,4],[42500151,98,111,4],[52000121,100,103,4],
  [21700450,116,114,5],[22300650,145,144,6]]) {
  test('period counts reconcile to full boxes: '+id,async()=>{
    const g=await get(id);
    assert.deepEqual(Array.from(g.sides,s=>s.total[1]),[away,home]);
    for(const [h,s] of g.sides.entries()){
      assert.equal(s.periods.length,n);
      assert.equal(s.starts.length,5);
      assert.equal(Game.periodTotal(s,0),s.total);
      for(const [q,period] of s.periods.entries()){
        const active=period.filter(Boolean);
        assert.equal(active.reduce((sum,r)=>sum+r[1],0),g.lines[h][q]);
        assert.equal(Game.periodTotal(s,q+1,g.lines[h][q])[1],g.lines[h][q]);
        if(active.every(r=>r[16]!=null)) assert.equal(active.reduce((sum,r)=>sum+r[16],0),5*(g.lines[h][q]-g.lines[1-h][q]));
      }
      for(const [i,row] of s.full.entries()){
        const played=s.periods.map(p=>p[i]).filter(Boolean);
        assert.ok(played.length);
        for(let j=1;j<17;j++) if(played.every(r=>r[j]!=null))
          assert.equal(played.reduce((sum,r)=>sum+r[j],0),row[j]);
      }
    }
  });
}

test('early boxes keep unknowns and do not claim definitive leaders',async()=>{
  const g=await get(24600119);
  assert.equal(g.sides[0].pts,63);
  assert.ok(g.sides[0].ids.length);
  assert.equal(g.sides[0].starts.length,0);
  assert.equal(g.lines,undefined);
  assert.equal(Game.leaders(g.sides,1).length,0);
  assert.ok(Game.periodTotal(g.sides[0],1,null).every(v=>v==null));
});

test('a trade changes the game-specific team, not historical membership',async()=>{
  for(const [id,team] of [[22400406,5],[22400768,10]]){
    const g=await get(id);
    assert.equal(g.sides.find(s=>s.ids.includes(1629029)).team,team);
    assert.ok(!g.sides.some(s=>s.out[1629029]));
  }
});

test('all shards: stable IDs, line scores, participant alignment and OT boundaries',()=>{
  let count=0;
  for(let i=0;i<64;i++) for(const [group,packed] of Object.entries(require('../data/games/'+i+'.json'))){
    assert.equal(group%64,i);
    for(const [id,g] of Object.entries(JSON.parse(gunzipSync(Buffer.from(packed,'base64'))))){
      assert.equal(Math.floor(id/100),+group);
      assert.notEqual(g.sides[0].team,g.sides[1].team);
      count++;
      for(const [h,s] of g.sides.entries()){
        assert.ok(s.starts.length===0 || s.starts.length===5 && s.starts.every(p=>s.ids.includes(p)));
        assert.equal(new Set(s.ids).size,s.ids.length);
        if(g.lines){
          const line=g.lines[h];
          assert.equal(line.reduce((sum,x)=>sum+x,0),s.pts);
          for(let q=4;q<line.length;q++) assert.equal(line.slice(0,q).reduce((a,b)=>a+b),g.lines[1-h].slice(0,q).reduce((a,b)=>a+b));
        }
        if(!s.periods) continue;
        assert.equal(s.periods.length,g.lines[h].length);
        for(const [q,period] of s.periods.entries()){
          assert.equal(period.length,s.ids.length);
          assert.equal(period.reduce((sum,r)=>sum+(r?r[1]:0),0),g.lines[h][q]);
        }
      }
    }
  }
  assert.ok(count>=71891);
});

async function playerLog(text) {
  await ready;
  const result=Stats.resolve(Stats.parse(text),archive.players,archive.teams);
  assert.ok(result.query,result.error || text);
  return archive.playerSelection(result.query);
}

test('period syntax and season defaults do not consume counts or team names',()=>{
  for (const [period,phrase] of Object.entries(Stats.periods)) {
    const ordinal=['','1st','2nd','3rd','4th'][period[0]];
    for (const alias of [period,period[1]+period[0],phrase,ordinal+' '+phrase.split(' ')[1]]) {
      const q=Stats.parse(alias.toUpperCase()+' Stephen Curry last 12345 home games vs 76ers');
      assert.deepEqual([q.period,q.type,q.n,q.venue,q.opponents[0]],[period,'all',12345,'home','76ers']);
    }
  }
  for (const [season,type] of [['regular season','regular'],['playoff','playoffs'],['regular and playoffs','both'],['play-in','playin']]) {
    const q=Stats.parse('Steph career '+season+' H2');
    assert.deepEqual([q.type,q.explicit,q.n],[type,true,null]);
  }
  assert.equal(Stats.parse('Steph 1Q second half').valid,false);
});

test('half participation, unavailable quarters, unknowns, overtime and rate denominators',()=>{
  const a=[91,0,1,1,0,0,0,2,0,1,0,0,0,1,0,1,null];
  const b=[99,6,2,0,1,0,2,3,1,2,1,2,1,1,1,0,3];
  const side={ids:[1],periods:[[null],[a],[a],[b],[b]]};
  const split=p=>Stats.periodStats(side,1,p);
  assert.equal(split('1Q'),null);
  assert.equal(split('1H'),a);
  assert.equal(split('2Q')[1],0);
  assert.equal(split('3Q'),a);
  assert.equal(split('4Q'),b);
  assert.deepEqual(split('2H'),[190,6,3,1,1,0,2,5,1,3,1,2,1,2,1,1,null]);
  const row=r=>[0,0,0,0,0,...r];
  const {avg,total,partial}=Stats.periodSummary([row(a),row(b)]);
  assert.ok(partial);
  assert.equal(avg[0],190/120);
  assert.equal(avg[1],3);
  assert.equal(total[8],40);
  assert.equal(avg[15],600/(2*(5+0.44*2)));
  assert.equal(avg[20],3);
  side.periods[3]=null;
  assert.equal(split('2H'),undefined);
  side.periods[3]=[[...b]];
  side.periods[3][0][7]=null;
  assert.equal(Stats.periodSummary([row(a),row(split('2H'))]).avg[8],0);
});

test('December 2026 Curry references and last 25 period appearances match game boxes',async()=>{
  const days=[27,25,23,20,18,14,12,10,7];
  const opponents='MIN DEN LAC MIL TOR MEM CLE DEN NOP'.split(' ');
  for (const [period,expected,totals] of [
    ['1Q',[[5,2,0],[6,2,1],[8,2,1],[5,1,0],[0,2,1],[15,2,1],[2,0,0],[3,1,4],[9,0,0]],[127,27,23]],
    ['2H',[[8,4,4],[12,1,1],[21,5,1],[21,1,2],[19,3,4],[18,2,2],[15,4,2],[17,0,1],[26,2,1]],[407,49,47]]
  ]) {
    const {selected,skipped}=await playerLog('Stephen Curry stats last 25 games in '+Stats.periods[period]);
    assert.equal(selected.length,25);
    assert.equal(skipped,0);
    assert.deepEqual(Stats.periodSummary(selected).total.slice(1,4),totals);
    assert.equal(selected.at(-10)[0],period==='1Q'?20261111:20261109);
    for (const [i,row] of selected.slice(-9).reverse().entries()) {
      assert.deepEqual([row[0],archive.teams[row[3]][0],...row.slice(6,9)],[20261200+days[i],opponents[i],...expected[i]]);
      const side=(await get(row[1])).sides[row[4]], j=side.ids.indexOf(201939);
      const box=period==='1Q'?side.periods[0][j]:side.periods[2][j].map((v,k)=>{
        const other=side.periods[3][j][k];
        return v==null || other==null?null:v+other;
      });
      assert.deepEqual([...row.slice(5)],[...box]);
    }
  }
});

test('period filters join both sides before limiting; 005 rows come from game boxes',async()=>{
  const dates=async text=>Array.from((await playerLog(text)).selected,r=>r[0]);
  assert.deepEqual(await dates('Luka last 2 games 1Q with Austin Reaves vs Warriors with Stephen Curry'),[20261021,20261030]);
  assert.deepEqual(await dates('Luka last 25 games second half on the road vs Warriors without Stephen Curry'),
    [20190323,20191228,20200114,20260228]);
  assert.deepEqual(await dates('Steph playoff 3Q without Draymond Green'),[20160613,20230420]);
  assert.deepEqual(await dates('Steph 1H last 1 at home vs Luka'),[20261030]);
  const playins=(await playerLog('Stephen Curry play-in games second half stats')).selected;
  assert.equal(new Set(playins.map(r=>r[1])).size,6);
  assert.ok(playins.every(r=>r.length===22 && Math.floor(r[1]/1e7)===5));
  assert.equal((await playerLog('Bill Russell last 5 games Q2')).selected.length,0);
});

const Coverage=require('../center');
test('season diagnostics distinguish old gaps, partial fields, genuine zeros and upcoming games',async()=>{
  await ready;
  for (const year of [2026,2027]) {
    const rows=await archive.seasonRows(year);
    assert.ok(rows.length>400);
    assert.ok(rows.every(r=>Coverage.year(r[0])===year));
    assert.ok(rows.some(r=>Coverage.diagnose(r,20270101).gaps.includes('Individual quarters')));
  }
  const future=Coverage.diagnose([22600999,20270102,1,0,[0,0],[1,0]],20270101);
  assert.equal(future.status,'Scheduled');
  assert.deepEqual(future.gaps,[]);
  const historic=Coverage.diagnose([24600119,19461101,0,0,[0,16],[1,16]],20270101);
  assert.equal(historic.status,'Historically unsupported');
  assert.deepEqual(historic.gaps,[]);
  assert.equal(Coverage.mask(Array(17).fill(0)),0);
  assert.equal(Coverage.mask(null),0);
  const row=(await archive.seasonRows(2027)).find(r=>r[0]===22600265);
  assert.ok(Coverage.diagnose(row,20270101).retry);
  assert.equal(Coverage.diagnose(row,20270101,null,{result:'Validation failed: unresolved substitution'}).status,'Validation failed');
});

test('October 25 verified scoring and skipped rows reflect the actual last-N boundary',async()=>{
  const g=await get(22600118);
  assert.equal(g.verifiedRotation,true);
  for (const [h,s] of g.sides.entries()) {
    assert.deepEqual(Array.from(s.periods,q=>q.reduce((n,r)=>n+(r?.[1]||0),0)),[...g.lines[h]]);
    for (const [j,r] of s.full.entries()) assert.equal(s.periods.reduce((n,q)=>n+(q[j]?.[1]||0),0),r[1]);
  }
  const short=await playerLog('Zach LaVine regular season 1Q stats last 21 games');
  const longer=await playerLog('Zach LaVine regular season 1Q stats last 22 games');
  assert.ok(!short.selected.some(r=>r[1]===g.id));
  const row=longer.selected.find(r=>r[1]===g.id);
  assert.equal(row[6],4);
  assert.equal(row[19],null);
  assert.equal(longer.skipped,0);
  for (const [name,id] of [['Jared McCain',22600265],['Amen Thompson',22600009]]) {
    const result=await playerLog(name+' 1Q stats last 50 games');
    assert.equal(result.selected.length,50);
    assert.deepEqual(Array.from(result.skippedGames,r=>r[1]),[id]);
    assert.ok(result.skippedGames[0][0]>=result.selected[0][0]);
    assert.ok(!result.selected.some(r=>r[1]===id));
  }
});

test('7.1: restored appearances agree across game, log, last N and both availability modes',async()=>{
  for (const [id,p,sec] of [[22600087,1642862,198],[22600090,1626204,314],[22600009,203992,533],
    [22600009,203084,306],[22600119,1642860,248],[22600142,1641724,160]]) {
    const g=await get(id), s=g.sides.find(s=>s.ids.includes(p));
    assert.ok(s.complete && !s.out[p]);
    assert.equal(s.full[s.ids.indexOf(p)][0],sec);
    const rows=await archive.games(p), i=rows.findIndex(r=>r[1]===id);
    assert.equal(rows.filter(r=>r[1]===id).length,1);
    assert.equal(rows[i][5],sec);
    const q={type:'regular',conditions:[],id:p,n:rows.length-i};
    assert.equal((await archive.playerSelection(q)).selected[0][1],id);
    assert.equal(Stats.summarize([rows[i]]).avg[0],sec/60);
    assert.ok(!(await archive.absences(p)).missed.some(r=>r[0]===id));
    for (const mode of ['confirmed','career']) for (const kind of ['with','without']) {
      const {selected}=await archive.teamSelection({type:'all',mode,subject:s.team,conditions:[{id:p,side:'subject',kind}]});
      assert.equal(selected.some(r=>r[1]===id),kind==='with');
    }
  }
});

test('7.1: team splits, clocks, rotation margins, inactive evidence and disputed counts',async()=>{
  for (const id of [22600088,22600124,22600142,22600144,22600432,22600206,22600231,22600365]) {
    const g=await get(id);
    for (const s of g.sides) {
      assert.ok(s.complete && s.full.every(r=>r[0]>0));
      assert.ok(Math.abs(s.full.reduce((n,r)=>n+r[0],0)-14400)<=2);
      assert.equal(s.total[2],s.total[12]+s.total[13]);
      assert.equal(s.full.reduce((n,r)=>n+r[16],0),5*s.total[16]);
    }
  }
  const sac=(await get(22600118)).sides[1];
  assert.equal(sac.full[sac.ids.indexOf(203897)][14],4);
  assert.ok(sac.conflicts.includes(14));
  const nop=(await get(22600309)).sides[0];
  assert.ok(!nop.complete && !nop.ids.includes(201599) && !nop.out[201599]);
  const rows=(await archive.seasonRows(2027)).map(r=>Coverage.diagnose(r,20270101));
  assert.equal(rows.length,490);
  for (const [key,n] of [['Player boxes',1],['Inactive reports',5],['Source conflicts',22]])
    assert.equal(rows.filter(r=>r.gaps.includes(key)).length,n,key);
});
