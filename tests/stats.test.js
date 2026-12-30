const { test } = require('node:test');
const assert = require('node:assert/strict');
const { gunzipSync } = require('node:zlib');
const s = require('../stats.js');
const meta = require('../data/index.json');
const roster = meta.players.map(s.player);
function games(id) {
  const packed = require('../data/'+(id%meta.parts)+'.json')[id];
  return JSON.parse(gunzipSync(Buffer.from(packed,'base64')));
}
function lookup(query) {
  const q=s.parse(query);
  assert.ok(q.valid);
  const p=s.find(roster,q.name)[0].p;
  return s.select(games(p.id),q.type,q.n);
}
test('the provided screenshot, including advanced columns, totals and unrounded minutes',()=>{
  const rows=lookup('Luka Doncic stats last 25 games');
  assert.equal(rows.length,25);
  assert.equal(s.date(rows[0][0]),'10/23/2026');
  assert.equal(s.date(rows.at(-1)[0]),'12/29/2026');
  assert.deepEqual(s.stats(rows[0].slice(5)).map((v,i)=>s.format(v,i)),
    '37 23 6 7 0 1 8 21 38.1 2 8 25.0 5 7 71.4 47.8 0 6 11 2 +10'.split(' '));
  const {avg,total}=s.summarize(rows);
  assert.deepEqual(avg.slice(0,8).map((v,i)=>s.format(v,i,true)),'36.1 36.5 6.3 7.9 1.7 0.5 11.8 25.6'.split(' '));
  assert.deepEqual(total.slice(0,8).map((v,i)=>s.format(v,i)),'903 912 157 198 42 13 295 640'.split(' '));
  assert.equal(total[8],100*295/640);
});
test('typo, accents, crossing seasons, arbitrary counts and no DNP',()=>{
  const a=lookup('Luka Donic stats last 50 games');
  assert.deepEqual(a,lookup('luka DONČIĆ last 50'));
  assert.equal(a[0][0],20260203);
  assert.equal(a.length,50);
  assert.equal(a.some(r=>r[0]===20261214),false);
  assert.equal(lookup('STEPH CURRY stats past 100 games').length,100);
  assert.equal(lookup('Nikola Jokic last 173 games').length,173);
  assert.equal(lookup('Giannis Antetokounmpo stats last 200 games').length,200);
  assert.equal(lookup('LeBron James stats last 1,000 games').length,1000);
  assert.equal(lookup('Luka Doncic stats last 100 games')[0][0],20250326);
  assert.equal(s.find(roster,'zzzzunknown').length,0);
  for(const q of ['Luka last 0 games','Luka last -3 games','Luka last 1.5 games']) assert.equal(s.parse(q).valid,false);
});
test('career, playoff and combined counts',()=>{
  assert.equal(lookup('Michael Jordan career').length,1072);
  assert.equal(lookup('Michael Jordan playoff stats last 500 games').length,179);
  assert.equal(lookup('Michael Jordan regular and playoff career stats').length,1251);
  assert.equal(lookup('Kobe Bryant career').length,1346);
  assert.equal(lookup('Kobe Bryant career playoffs').length,220);
});
test('no attempts, absent stats, negative plus/minus and true shooting',()=>{
  const result=s.stats([601,2,3,4,5,0,1,2,0,0,0,0,2,1,0,0,-2]);
  assert.equal(result[8],50);
  assert.equal(result[11],null);
  assert.equal(result[14],null);
  assert.equal(result[15],50);
  assert.equal(s.format(result[20],20),'-2');
  assert.equal(s.format(null,11),'—');
  assert.equal(s.format(0,11),'0.0');
  assert.equal(games(76375).at(-1).at(-1),null);
});
test('archive rows are chronological, uniquely keyed, and mapped to NBA teams',()=>{
  let count=0;
  for (const p of roster) {
    const rows=games(p.id);
    const ids=new Set();
    let last=0;
    for (const r of rows) {
      if (r.length!==22 || !meta.teams[r[2]] || !meta.teams[r[3]] || r[2]===r[3] ||
          ![2,4].includes(Math.floor(r[1]/1e7)) || r[0]<last || ids.has(r[1]))
        assert.fail('Unexpected game for '+p.name+': '+r);
      ids.add(r[1]); last=r[0];
    }
    count+=rows.length;
  }
  assert.ok(count>1400000);
});
