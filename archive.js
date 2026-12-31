// The standalone build embeds the same archive, fonts and artwork as the hosted app.
const Archive = (() => {
  const embedded = document.getElementById('archive');
  const bundle = embedded && JSON.parse(embedded.textContent);
  const chunks = new Map(), urls = new Map();
  const source = 'https://www.kaggle.com/api/v1/datasets/download/eoinamoore/historical-nba-data-and-player-box-scores/PlayerStatistics.csv';
  let meta, players, delta, database, pictures, absenceIndex, reserves;
  const bytes = b64 => Uint8Array.fromBase64 ? Uint8Array.fromBase64(b64) : Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  function asset(path) {
    if (!bundle) return path;
    if (!urls.has(path)) {
      const mime = path.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
      urls.set(path, URL.createObjectURL(new Blob([bytes(bundle.assets[path])], {type:mime})));
    }
    return urls.get(path);
  }
  function photo(id) {
    return pictures.has(id) ? asset('media/players/'+id+'.png') :
      'https://cdn.nba.com/headshots/nba/latest/260x190/'+id+'.png';
  }
  function logo(index) {
    return index < 30 ? asset('media/teams/'+meta.teams[index][0]+'.svg') : '';
  }
  async function json(url) {
    const response = await fetch(url);
    if (!response.ok) throw Error('Missing data file');
    return response.json();
  }
  async function unpack(encoded) {
    if (!encoded) return [];
    const stream = new Blob([bytes(encoded)]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).json();
  }
  async function absences(id) {
    const recent = delta.absences?.[id] || [];
    try {
      absenceIndex ??= bundle ? bundle.absences : json('data/absences.json');
      const index = await absenceIndex;
      const saved = await unpack(index.logs[id]);
      return {missed:saved.concat(recent),first:index.first,through:index.through};
    } catch {
      absenceIndex = null; // Retry a failed hosted download on the next search.
      return {missed:recent};
    }
  }
  async function games(id) {
    const key = id % meta.parts;
    if (!chunks.has(key)) chunks.set(key, bundle ? bundle.logs : json('data/'+key+'.json'));
    let group;
    try { group = await chunks.get(key); }
    catch (error) { chunks.delete(key); throw error; }
    let rows = await unpack(group[id]);
    if (delta.logs[id]) {
      const merged = new Map(rows.map(row=>[row[1],row]));
      for (const row of delta.logs[id]) merged.set(row[1], row);
      rows = [...merged.values()].sort((a,b)=>a[0]-b[0]);
    }
    return rows;
  }
  let teamIndex;
  function teamArchive() {
    teamIndex ??= bundle ? bundle.teams : json('data/teams.json').catch(error=>{
      teamIndex=null;
      throw error;
    });
    return teamIndex;
  }
  const shards=new Map(), groups=new Map();
  function cached(cache,key,limit,load) {
    const value=cache.get(key) || load().catch(error=>{
      if (cache.get(key)===value) cache.delete(key);
      throw error;
    });
    cache.delete(key);
    cache.set(key,value);
    if (cache.size>limit) cache.delete(cache.keys().next().value);
    return value;
  }
  function gameGroup(group) {
    return cached(groups,group,24,async()=>{
      const part=group%64;
      const shard=await cached(shards,part,64,async()=>bundle?
        JSON.parse(document.getElementById('games-'+part).textContent):json('data/games/'+part+'.json'));
      return unpack(shard[group]);
    });
  }
  async function playerSelection(q,active=()=>true) {
    const index=['playin','all'].includes(q.type)?await teamArchive():null;
    const conditions=q.conditions?.slice() || [];
    if (q.absent) conditions.push({id:q.absent,kind:'without',side:q.side});
    const people={};
    let coverage={};
    async function log(id) {
      const rows=await Archive.games(id);
      if (!index?.played[id]) return rows;
      const merged=new Map(index.played[id].map(r=>[r[1],r]));
      for (const r of rows) merged.set(r[1],r);
      return [...merged.values()].sort((a,b)=>a[0]-b[0]);
    }
    const primary=await log(q.id);
    const tests=q.opponent?[...conditions,{id:q.opponent}]:conditions;
    await Promise.all(tests.map(async ({id,kind})=>{
      const evidence=kind==='without'?await absences(id):null;
      if (evidence && (!coverage.missed || !evidence.through)) coverage=evidence;
      people[id]={played:await log(id),missed:(evidence?.missed||[]).concat(index?.missed[id]||[])};
    }));
    const candidates=Stats.selectTeam(primary,{...q,conditions,n:null},people);
    const selected=[];
    let skipped=0;
    // Scan newest batches first. Only access the subject's aligned box row.
    for (let end=candidates.length;end>0 && active();end-=64) {
      const batch=candidates.slice(Math.max(0,end-64),end).reverse();
      const boxes=await Promise.all(batch.map(async row=>{
        if (!q.period && row.length===22) return row.slice(5);
        const [date,gid,team,opp,h]=row;
        if (q.period && date<19961001) return;
        const box=(await gameGroup(Math.floor(gid/100)))[gid];
        if (box?.date!==date || box.sides[h].team!==team || box.sides[1-h].team!==opp) return;
        const side=box.sides[h];
        return q.period?Stats.periodStats(side,q.id,q.period):side.full?.[side.ids.indexOf(q.id)];
      }));
      for (const [i,stats] of boxes.entries()) {
        if (stats===undefined) skipped++;
        else if (stats) selected.push(batch[i].slice(0,5).concat(stats));
        if (selected.length===q.n) break;
      }
      if (selected.length===q.n) break;
    }
    return {...coverage,selected:selected.reverse(),skipped};
  }
  async function game(id) {
    const raw=(await gameGroup(Math.floor(id/100)))[id];
    const game=raw && {...raw,sides:raw.sides.map(side=>({...side}))};
    if (!game) {
      // An incremental update only provides player rows. Never infer a final from them.
      const rows=Object.entries(delta.logs).flatMap(([pid,log])=>log.filter(r=>r[1]===id).map(r=>[+pid,r]));
      if (!rows.length) return null;
      const [date,,tm,opp,home]=rows[0][1];
      const sides=(home?[opp,tm]:[tm,opp]).map((team,h)=>{
        const players=rows.filter(([,r])=>r[0]===date && r[2]===team && r[4]===h);
        return {team,ids:players.map(([pid])=>pid),full:players.map(([,r])=>r.slice(5)),starts:[],out:{}};
      });
      return {id,date,sides,partial:true};
    }
    const index=game.partial?null:await teamArchive();
    await Promise.all(game.sides.map(async (side,h)=>{
      const matches=r=>r[1]===id && r[0]===game.date && r[2]===side.team &&
        r[3]===game.sides[1-h].team && r[4]===h;
      if (index) side.total=(await unpack(index.logs[side.team])).find(matches)?.slice(5,22);
      side.full ??= await Promise.all(side.ids.map(async pid=>(await games(pid)).find(matches)?.slice(5)));
      if (side.full.some(r=>!r) || (index && side.total?.[1]!==side.pts)) throw Error('Game archive mismatch');
    }));
    return {...game,id};
  }
  async function teamSelection(query) {
    const index=await teamArchive();
    const people={};
    const ids=new Set(query.conditions.map(c=>c.id));
    if (query.opponent) ids.add(query.opponent);
    await Promise.all([...ids].map(async id=>{
      const confirmed=query.mode==='confirmed' && query.conditions.some(c=>c.id===id && c.kind==='without');
      const [log,evidence]=await Promise.all([games(id),confirmed?absences(id):null]);
      people[id]={played:log.filter(r=>r[0]<=index.through).concat(index.played[id]||[]),
        missed:(evidence?.missed||[]).concat(index.missed[id]||[]), unavailable:confirmed&&!evidence.through};
    }));
    const log=await unpack(index.logs[query.subject]);
    return {selected:Stats.selectTeam(log,query,people),through:index.through,first:log[0]?.[0],
      unavailable:Object.values(people).some(p=>p.unavailable)};
  }
  function dbRequest(request) {
    return new Promise((resolve,reject)=>{
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function init() {
    meta = bundle ? bundle.meta : await json('data/index.json');
    reserves = bundle ? bundle.reserves || [] : await json('data/reserves.json').catch(()=>[]);
    pictures = new Set(bundle ? bundle.pictures : await json('media/photos.json'));
    delta = {through:meta.through, logs:{}, names:{}, checked:0};
    try {
      const request = indexedDB.open('courtlog',1);
      request.onupgradeneeded = () => request.result.createObjectStore('updates');
      database = await dbRequest(request);
      const cached = await dbRequest(database.transaction('updates').objectStore('updates').get(meta.through));
      if (cached) delta = cached;
    } catch { /* Private browsing can deny storage. The archive still works. */ }
    roster();
  }
  function roster() {
    const byId = new Map([...reserves,...meta.players].map(row => [row[0], Stats.player(row)]));
    for (const row of Object.values(delta.reserves || {})) {
      if (!byId.has(row[0])) byId.set(row[0],Stats.player(row));
    }
    for (const [id, rows] of Object.entries(delta.logs)) {
      const last = rows.at(-1);
      const p = byId.get(+id) || Stats.player([+id,delta.names[id],last[2],'','',rows[0][0],last[0],0,'']);
      p.last = last[0]; p.team = last[2]; p.count += rows.length;
      byId.set(+id,p);
    }
    players = [...byId.values()];
  }

  // Only the newest, complete dates are needed. The public file is ordered newest first.
  // Handle quoted fields (including embedded commas in comments), never evaluate source text.
  function fields(line) {
    if (!line.includes('"')) return line.split(',');
    const values = [];
    let quoted = false, field = '';
    for (let i=0; i<line.length; i++) {
      const c = line[i];
      if (c==='"') {
        if (quoted && line[i+1]==='"') { field+='"'; i++; }
        else quoted = !quoted;
      } else if (!quoted && c===',') { values.push(field); field=''; }
      else field+=c;
    }
    values.push(field);
    return values;
  }
  function parseNew(text, since) {
    const lines = text.split(/\r?\n/);
    const header = fields(lines.shift());
    if (header[2]!=='personId' || header[3]!=='gameId' || header[15]!=='numMinutes' ||
        header[34]!=='plusMinusPoints' || header[35]!=='playerteamId' || header[37]!=='comment')
      throw Error('The data provider did not return the expected file.');
    lines.pop(); // The last line may be cut short by the byte range.
    const logs = {}, names = {}, absences = {};
    let through = since;
    for (const line of lines) {
      if (!line) continue;
      const row = fields(line);
      if (row.length!==header.length) throw Error('Incomplete box score.');
      const id = +row[2], game = +row[3], date = Number(row[4]?.slice(0,10).replaceAll('-',''));
      if (!(date > 20000000 && date < 30000000)) throw Error('Unexpected date in update.');
      if (date <= since) return {logs,names,absences,through};
      if (![2,4].includes(Math.floor(game/1e7))) continue;
      const stats = [16,31,17,19,18,21,20,24,23,27,26,30,29,33,32,34].map(i=>row[i]==='' ? null : Number(row[i]));
      const out = /^(DNP|DND|NWT|Inactive)(?:\b|_)/i.test(row[37]?.trim());
      if (!out && !+row[15] && !stats.some(Boolean)) continue;
      const tm = +row[35]-1610612737, opp = +row[36]-1610612737;
      if (!Number.isSafeInteger(id) || id<=0 || !Number.isInteger(game) || !meta.teams[tm] || !meta.teams[opp] ||
          tm>=30 || opp>=30 || tm===opp || !['0','1'].includes(row[14]) ||
          !Number.isFinite(+row[15]) || stats.some(v=>v!=null && !Number.isFinite(v)))
        throw Error('The update is missing a team or player stat.');
      if (out && !+row[15]) {
        if (!stats.some(Boolean)) (absences[id] ??= []).push([game,tm,date,opp,(row[0]+' '+row[1]).trim()]);
        continue;
      }
      (logs[id] ??= []).push([date,game,tm,opp,+row[14],Math.round(+row[15]*60),...stats]);
      names[id] = (row[0]+' '+row[1]).trim();
      through = Math.max(through,date);
    }
    return null;
  }
  async function update() {
    let add;
    for (let length=262144; !add && length<=67108864; length*=4) {
      const response = await fetch(source, {
        headers:{ Range:'bytes=0-'+(length-1) }, cache:'no-store', credentials:'omit',
        signal: AbortSignal.timeout(30000)
      });
      if (response.status!==206 && !(response.ok && Number(response.headers.get('Content-Length'))<=length)) {
        await response.body?.cancel();
        throw Error('The provider did not return a partial download.');
      }
      add = parseNew(await response.text(),delta.through);
    }
    if (!add) throw Error('Could not verify the full update.');
    const logs = {...delta.logs};
    for (const [id,rows] of Object.entries(add.logs)) logs[id] = (logs[id] || []).concat(rows.reverse());
    const absences = {...delta.absences};
    const newReserves = {...delta.reserves};
    const rosterIds = new Set(players.map(p=>p.id));
    const sides = new Set();
    for (const rows of Object.values(add.logs)) {
      for (const [date,game,tm,opp] of rows) sides.add([game,tm,date,opp].join(':'));
    }
    for (const [id,rows] of Object.entries(add.absences)) {
      const confirmed=[];
      for (const [game,team,date,opp,name] of rows) {
        if (!sides.has([game,team,date,opp].join(':'))) continue;
        confirmed.push([game,team]);
        if (name && !logs[id] && !rosterIds.has(+id))
          newReserves[id] ??= [+id,name,team,'','',date,date,0,''];
      }
      if (confirmed.length) absences[id] = (absences[id] || []).concat(confirmed);
    }
    const changed = add.through>delta.through;
    delta = {through:add.through, names:{...delta.names,...add.names}, logs, absences, reserves:newReserves, checked:Date.now()};
    if (changed) roster();
    let saved = false;
    if (database) {
      try {
        const tx = database.transaction('updates','readwrite');
        tx.objectStore('updates').put(delta, meta.through);
        await new Promise((resolve,reject)=>{tx.oncomplete=resolve; tx.onabort=reject;});
        saved = true;
      } catch { /* The new data is still available in memory. */ }
    }
    return {changed,saved};
  }
  return {init, playerSelection, games, game, absences, teamSelection, update, photo, logo, get teams(){return meta.teams;},
    get players(){return players;}, get through(){return delta.through;}, get checked(){return delta.checked;}};
})();
