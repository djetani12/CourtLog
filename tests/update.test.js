const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const Periods = require('../periods');
const Stats = require('../stats.js');
const meta = require('../data/index.json');

// A one-day slice of the same NBA dataset checks incremental refresh without network access.
const columns = 'firstName,lastName,personId,gameId,gameDateTimeEst,playerteamCity,playerteamName,opponentteamCity,opponentteamName,gameType,gameLabel,gameSubLabel,seriesGameNumber,win,home,numMinutes,points,assists,blocks,steals,fieldGoalsAttempted,fieldGoalsMade,fieldGoalsPercentage,threePointersAttempted,threePointersMade,threePointersPercentage,freeThrowsAttempted,freeThrowsMade,freeThrowsPercentage,reboundsDefensive,reboundsOffensive,reboundsTotal,foulsPersonal,turnovers,plusMinusPoints,playerteamId,opponentteamId,comment,startingPosition,gameDate';
const newest = 'Luka,Doncic,1629029,22600470,2026-12-29 22:30:00,Los Angeles,Lakers,Houston,Rockets,Regular Season,"","",,1,1,34.93333333333333,40,10,0,2,26,13,0.5,16,6,0.375,10,8,0.8,2,1,3,2,1,21,1610612747,1610612745,,G,2026-12-29 22:30:00';
const previous = 'Luka,Doncic,1629029,22600435,2026-12-23 22:00:00,Los Angeles,Lakers,Denver,Nuggets,Regular Season,"","",,0,1,24.316666666666666,24,8,0,2,15,7,0.467,8,4,0.5,7,6,0.857,2,0,2,2,6,-12,1610612747,1610612743,,G,2026-12-23 22:00:00';
async function open(csv) {
  const archive = JSON.stringify({meta:{...meta,through:20261228},logs:{},pictures:[]});
  const lib = runInNewContext(['updates','archive'].map(n=>readFileSync(require.resolve('../'+n+'.js'),'utf8')).join('\n')+'; Archive',{
    Stats, Periods, Response, AbortSignal, structuredClone,
    Date:class extends Date {static now(){return Date.parse('2026-12-31T17:00Z');}},
    document:{getElementById:()=>({textContent:archive})},
    fetch:async url=>{
      if (!url.endsWith('/PlayerStatistics.csv')) throw Error('Other providers unavailable');
      return new Response(csv,{status:206});
    }
  });
  await lib.init();
  return lib;
}
test('complete player slices remain usable if other feeds fail, once',async()=>{
  const lib=await open([columns,newest,previous,''].join('\n'));
  assert.equal((await lib.update()).changed,true);
  assert.equal((await lib.update()).changed,false);
  assert.equal(lib.through,20261229);
  const log=await lib.games(1629029);
  assert.equal(log.length,1);
  assert.deepEqual([...log[0]],[20261229,22600470,10,8,1,2096,40,3,10,2,0,13,26,6,16,8,10,1,2,1,2,21]);
});
test('incomplete downloads and error pages preserve the old snapshot',async()=>{
  for(const csv of [[columns,newest,''].join('\n'),'<html>Error</html>']){
    const lib=await open(csv);
    await assert.rejects(lib.update());
    assert.equal(lib.through,20261228);
  }
});

test('refresh retains explicit absences on verified game sides, not empty or unmatched rows',async()=>{
  function report(id,status,game=22600470) {
    const row=newest.split(',');
    row[2]=id; row[3]=game;
    row.fill('0',15,35);
    row[37]=status;
    return row.join(',');
  }
  const records=['DNP - Coach','DND - Injury','NWT_TEAM_SUSPENSION','Inactive - Injury',''].map((status,i)=>report(9000000+i,status));
  const lib=await open([columns,newest,...records,report(9000005,'DNP',22600471),previous,''].join('\n'));
  await lib.update();
  await lib.update();
  for (let i=0;i<6;i++) {
    const id=9000000+i;
    const {missed}=await lib.absences(id);
    assert.equal(missed.length,i<4?1:0);
    if (i<4) {
      assert.deepEqual([...missed[0]],[22600470,10]);
      assert.equal(lib.players.find(p=>p.id===id).count,0);
    }
    assert.equal((await lib.games(id)).length,0);
  }
});

test('a refreshed appearance takes precedence over a conflicting absence report',async()=>{
  const out=newest.split(',');
  out.fill('0',15,35);
  out[37]='DNP';
  const lib=await open([columns,newest,out.join(','),previous,''].join('\n'));
  await lib.update();
  const played=await lib.games(1629029);
  const {missed}=await lib.absences(1629029);
  assert.equal(played.length,1);
  assert.equal(Stats.select([[20261229,22600470,10,8,1]],{absent:1629029,side:'teammate',type:'regular'},{played,missed}).length,0);
});

test('Moore blank clocks are unknown, recorded zeros survive and a DNP cannot erase a populated box',()=>{
  global.Periods=Periods;
  const U=require('../updates');
  for (const [minutes,expected] of [['',null],[' ',null],[null,null],['N/A',null],['0',0],['5.1',306]]) {
    const row=newest.split(',');
    row[15]=minutes;
    row[37]='DNP - Coach';
    const g=U.moore({PlayerStatistics:[row]})[22600470];
    assert.equal(g.sides[1].full[0][0],expected);
    assert.equal(g.sides[1].out[1629029],undefined);
  }
});
