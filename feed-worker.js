// Decode only published flat season tables; never execute a remote script.
if (typeof Parquet==='undefined') importScripts('vendor/parquet.js','periods.js');
const playColumns=('game_id period person_id player_name team_id seconds_remaining is_period sub_type score_away score_home '+
  'is_substitution description is_team_play is_field_goal shot_value shot_result assist_player_name is_free_throw '+
  'is_rebound is_offensive_rebound is_steal is_block is_turnover is_foul is_technical is_flagrant '+
  'off_player_1 off_player_2 off_player_3 off_player_4 off_player_5 def_player_1 def_player_2 def_player_3 def_player_4 def_player_5').split(' ');

async function decode({file,games,rotations}) {
  const metadata=Parquet.parquetMetadata(file);
  if (metadata.num_rows>1500000 || metadata.schema.length>250 ||
      metadata.row_groups.some(g=>g.total_byte_size>400000000)) throw Error('Unexpected season size');
  const read=options=>Parquet.parquetReadObjects({file,metadata,compressors:{ZSTD:x=>Parquet.decompress(x)},...options});
  if (!games) return read({});
  // Locate requested runs by ID, then decode each affected row group once.
  const ids=await read({columns:['game_id']});
  const grouped=new Map(), result={}, last=new Map();
  // Only carry runs that actually straddle a row-group boundary. Long
  // catch-ups should not materialize a season of play objects at once.
  ids.forEach((row,i)=>{
    const id=Number(row.game_id);
    if (games[id]) last.set(id,i);
  });
  let offset=0;
  for (const group of metadata.row_groups) {
    const end=offset+Number(group.num_rows);
    let start=offset, stop=end;
    while (start<end && !games[Number(ids[start].game_id)]) start++;
    while (stop>start && !games[Number(ids[stop-1].game_id)]) stop--;
    if (start<stop) {
      const rows=await read({columns:playColumns,rowStart:start,rowEnd:stop});
      for (const r of rows) {
        const id=Number(r.game_id);
        if (!games[id]) continue;
        if (!grouped.has(id)) grouped.set(id,[]);
        grouped.get(id).push(r);
      }
    }
    for (const [id,plays] of grouped) if (last.get(id)<end) {
      result[id]=Periods.replay(games[id],plays,rotations[id],reason=>({reason}));
      grouped.delete(id);
    }
    offset=end;
  }
  return result;
}
self.onmessage=async ({data})=>{
  try { self.postMessage({value:await decode(data)}); }
  catch (error) { self.postMessage({error:error.message}); }
};
