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
