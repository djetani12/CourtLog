const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const Stats = require('../stats.js');
const meta = require('../data/index.json');

// A one-day slice of the same NBA dataset checks incremental refresh without network access.
const columns = 'firstName,lastName,personId,gameId,gameDateTimeEst,playerteamCity,playerteamName,opponentteamCity,opponentteamName,gameType,gameLabel,gameSubLabel,seriesGameNumber,win,home,numMinutes,points,assists,blocks,steals,fieldGoalsAttempted,fieldGoalsMade,fieldGoalsPercentage,threePointersAttempted,threePointersMade,threePointersPercentage,freeThrowsAttempted,freeThrowsMade,freeThrowsPercentage,reboundsDefensive,reboundsOffensive,reboundsTotal,foulsPersonal,turnovers,plusMinusPoints,playerteamId,opponentteamId,comment,startingPosition,gameDate';
const newest = 'Luka,Doncic,1629029,22600470,2026-12-29 22:30:00,Los Angeles,Lakers,Houston,Rockets,Regular Season,"","",,1,1,34.93333333333333,40,10,0,2,26,13,0.5,16,6,0.375,10,8,0.8,2,1,3,2,1,21,1610612747,1610612745,,G,2026-12-29 22:30:00';
const previous = 'Luka,Doncic,1629029,22600435,2026-12-23 22:00:00,Los Angeles,Lakers,Denver,Nuggets,Regular Season,"","",,0,1,24.316666666666666,24,8,0,2,15,7,0.467,8,4,0.5,7,6,0.857,2,0,2,2,6,-12,1610612747,1610612743,,G,2026-12-23 22:00:00';
async function open(csv) {
  const archive = JSON.stringify({meta:{...meta,through:20261228},logs:{},pictures:[]});
  const lib = runInNewContext(readFileSync(require.resolve('../archive.js'),'utf8')+'; Archive',{
    Stats, Response, AbortSignal,
    document:{getElementById:()=>({textContent:archive})},
    fetch:async()=>new Response(csv,{status:206})
  });
  await lib.init();
  return lib;
}
test('only complete new dates are applied, once',async()=>{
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
