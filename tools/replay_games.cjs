// Incremental builder: reuse the browser's local joins, worker and validation.
// Run via build_games.py --repair from the project root, with local Parquet files.
const fs=require('node:fs'), vm=require('node:vm');
const [plays,rotations,...keys]=process.argv.slice(2);
const source=file=>fs.readFileSync(file,'utf8');
const file=path=>new Uint8Array(fs.readFileSync(path)).buffer;
const archive=vm.runInNewContext(source('archive.js')+';Archive',{
  Stats:require('../stats'),Blob,Response,DecompressionStream,atob,document:{getElementById:()=>null},
  fetch:async path=>new Response(fs.readFileSync(path))
});
const decode=vm.runInNewContext(['vendor/parquet.js','periods.js','feed-worker.js'].map(source).join('\n')+
  ';decode',{self:{},TextDecoder,TextEncoder,structuredClone,ArrayBuffer,Uint8Array,DataView,console});
(async()=>{
  await archive.init();
  const names=new Map(archive.players.map(p=>[p.id,p.name])), games={}, times={};
  for (const id of keys.map(Number)) {
    const g=await archive.game(id);
    if (!g || g.partial || !g.sides.every(s=>s.complete && !s.periods)) throw Error('Not a missing period pair: '+id);
    g.names=Object.fromEntries(g.sides.flatMap(s=>s.ids.map(p=>[p,names.get(p)])));
    games[id]=g;
  }
  for (const row of await decode({file:file(rotations)})) {
    const id=Number(row.game_id);
    if (games[id]) (times[id]??=[]).push(row);
  }
  const result=await decode({file:file(plays),games,rotations:times});
  for (const id of keys) console.error(id,result[id]?.reason || (result[id]?.sides?'verified':'no events'));
  process.stdout.write(JSON.stringify(result));
})();
