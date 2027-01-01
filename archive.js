// The standalone build embeds the same archive, fonts and artwork as the hosted app.
const Archive = (() => {
  const embedded = document.getElementById('archive');
  const bundle = embedded && JSON.parse(embedded.textContent);
  const chunks = new Map(), urls = new Map();
  let overlay={}, state={}, revision=0, saved=false, channel, busy=false;
  const chronological=(a,b)=>a[0]-b[0] || a[1]-b[1];
  const retained=row=>!overlay[row[1]];
  const priorEvidence=row=>!overlay[row[0]];
  let recent, meta, players, delta, database, pictures, absenceIndex, reserves;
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
      return {missed:saved.filter(priorEvidence).concat(recent),first:index.first,through:Math.max(index.through,delta.availability)};
    } catch {
      absenceIndex = null; // Retry a failed hosted download on the next search.
      return {missed:recent};
    }
  }
  async function baseRows(id) {
    const key = id % meta.parts;
    if (!chunks.has(key)) chunks.set(key, bundle ? bundle.logs : json('data/'+key+'.json'));
    let group;
    try { group = await chunks.get(key); }
    catch (error) { chunks.delete(key); throw error; }
    return unpack(group[id]);
  }
  async function games(id) {
    return (await baseRows(id)).filter(retained).concat(delta.logs[id]||[]).sort(chronological);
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
      const merged=new Map(index.played[id].filter(retained).map(r=>[r[1],r]));
      for (const r of rows) merged.set(r[1],r);
      return [...merged.values()].sort((a,b)=>a[0]-b[0]);
    }
    const primary=await log(q.id);
    const tests=q.opponent?[...conditions,{id:q.opponent}]:conditions;
    await Promise.all(tests.map(async ({id,kind})=>{
      const evidence=kind==='without'?await absences(id):null;
      if (evidence && (!coverage.missed || !evidence.through)) coverage=evidence;
      people[id]={played:await log(id),missed:(evidence?.missed||[]).concat(index?.missed[id]?.filter(priorEvidence)||[])};
    }));
    const candidates=Stats.selectTeam(primary,{...q,conditions,n:null},people);
    const selected=[];
    const skippedGames=[];
    // Scan newest batches first. Only access the subject's aligned box row.
    for (let end=candidates.length;end>0 && active();end-=64) {
      const batch=candidates.slice(Math.max(0,end-64),end).reverse();
      const boxes=await Promise.all(batch.map(async row=>{
        if (!q.period && row.length===22) return row.slice(5);
        const [date,gid,team,opp,h]=row;
        if (q.period && date<19961001) return;
        const box=overlay[gid] || (await gameGroup(Math.floor(gid/100)))[gid];
        if (box?.date!==date || box.sides[h].team!==team || box.sides[1-h].team!==opp) return;
        const side=box.sides[h];
        return q.period?Stats.periodStats(side,q.id,q.period):side.full?.[side.ids.indexOf(q.id)];
      }));
      for (const [i,stats] of boxes.entries()) {
        if (stats===undefined) skippedGames.push(batch[i].slice(0,5));
        else if (stats) selected.push(batch[i].slice(0,5).concat(stats));
        if (selected.length===q.n) break;
      }
      if (selected.length===q.n) break;
    }
    return {...coverage,selected:selected.reverse(),skipped:skippedGames.length,skippedGames};
  }
  async function game(id) {
    if (!overlay[id]) return baseGame(id);
    const g=structuredClone(overlay[id]);
    for (const s of g.sides) if (!s.record && s.gamesPlayed) {
      const index=await teamArchive();
      const rows=(await unpack(index.logs[s.team])).filter(retained).concat(delta.teams[s.team]||[]);
      s.record=Updates.record(g,s,rows);
    }
    return g;
  }
  async function baseGame(id) {
    const raw=(await gameGroup(Math.floor(id/100)))[id];
    const game=raw && {...raw,sides:raw.sides.map(side=>({...side}))};
    if (!game) return null;
    const index=game.partial?null:await teamArchive();
    await Promise.all(game.sides.map(async (side,h)=>{
      const matches=r=>r[1]===id && r[0]===game.date && r[2]===side.team &&
        r[3]===game.sides[1-h].team && r[4]===h;
      if (index) side.total=(await unpack(index.logs[side.team])).find(matches)?.slice(5,22);
      side.full ??= await Promise.all(side.ids.map(async pid=>(await baseRows(pid)).find(matches)?.slice(5)));
      if (side.full.some(r=>!r) || (index && side.total?.[1]!==side.pts)) throw Error('Game archive mismatch');
    }));
    return {...game,id};
  }
  let directory;
  async function seasonRows(year) {
    const embedded=document.getElementById('seasonIndex');
    directory??=embedded?JSON.parse(embedded.textContent):await json('data/coverage.json');
    return unpack(directory[year]);
  }
  async function appearances(id) {
    const index=await teamArchive();
    return new Set([...(await games(id)),...(index.played[id]||[]).filter(retained)].map(r=>r[1]));
  }
  async function teamSelection(query) {
    const index=await teamArchive();
    const people={};
    const ids=new Set(query.conditions.map(c=>c.id));
    if (query.opponent) ids.add(query.opponent);
    await Promise.all([...ids].map(async id=>{
      const confirmed=query.mode==='confirmed' && query.conditions.some(c=>c.id===id && c.kind==='without');
      const [log,evidence]=await Promise.all([games(id),confirmed?absences(id):null]);
      people[id]={played:log.concat(index.played[id]?.filter(retained)||[]),
        missed:(evidence?.missed||[]).concat(index.missed[id]?.filter(priorEvidence)||[]), unavailable:confirmed&&!evidence.through};
    }));
    const log=(await unpack(index.logs[query.subject])).filter(retained).concat(delta.teams[query.subject]||[]).sort(chronological);
    return {selected:Stats.selectTeam(log,query,people),through:log.at(-1)?.[0],first:log[0]?.[0],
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
    recent=bundle?bundle.recent:await json('data/recent.json').catch(()=>null);
    if (recent?.through!==meta.through) recent=null;
    reserves = bundle ? bundle.reserves || [] : await json('data/reserves.json').catch(()=>[]);
    pictures = new Set(bundle ? bundle.pictures : await json('media/photos.json'));
    try {
      // Keep v1 and its numeric snapshot keys readable by older portable files.
      // Version the new records, not the connection (no blocked upgrade tabs).
      const request=indexedDB.open('courtlog',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('updates');
      database=await dbRequest(request);
      database.onversionchange=()=>{database.close();saved=false;};
      await reload(true);
      saved=true;
    } catch { saved=false; }
    rebuild();
  }

  const stateKey='sync:2';
  async function reload(initial=false) {
    const store=database.transaction('updates').objectStore('updates');
    const [current,all]=await Promise.all([dbRequest(store.get(stateKey)),dbRequest(store.getAll())]);
    const latest={};
    for (const cache of all) if (cache.logs) {
      for (const g of Object.values(Updates.legacy(cache,meta.through))) {
        if (g.date===meta.through && (await gameGroup(Math.floor(g.id/100)))[g.id]) continue;
        latest[g.id]=g;
      }
    }
    for (const g of all) if (g.id && g.sides) {
      if (g.date<=meta.through && (g.snapshot!==meta.through || !g.reconciled && g.date>=meta.reconciledFrom)) {
        const raw=(await gameGroup(Math.floor(g.id/100)))[g.id];
        if (raw && !raw.partial) {
          if (g.snapshot===meta.through && !g.reconciled) {
            const bundled=await baseGame(g.id);
            if (Updates.identity(g,bundled) && bundled.sides.every(s=>s.complete)) {
              latest[g.id]=Updates.merge(g,bundled);
              continue;
            }
            if (Updates.identity(g,bundled)) {
              latest[g.id]=Updates.verify({...g,sides:g.sides.map((s,h)=>({...s,
                unresolved:bundled.sides[h].unresolved||s.unresolved}))});
              continue;
            }
          }
          if (raw.sides.every(s=>s.periods) || !g.sides.every(s=>s.periods)) continue;
          const bundled=await baseGame(g.id);
          latest[g.id]=Updates.merge(g,bundled);
          continue;
        }
      }
      latest[g.id]=g;
    }
    state=current?.snapshot===meta.through?current:{};
    const changed=initial || JSON.stringify(overlay)!==JSON.stringify(latest);
    overlay=latest;
    if (changed && !initial) rebuild();
    return changed;
  }

  // Derived indexes are disposable. Rebuilding them also removes old rows
  // when a correction removes a participant or changes a game date.
  function rebuild() {
    const byId=new Map([...reserves,...meta.players].map(row=>[row[0],Stats.player(row)]));
    delta={through:meta.through,teams:{},logs:{},absences:{},team:recent?.team??meta.through,
      boxes:recent?.boxes??meta.through,periods:recent?.periods??meta.through,availability:recent?.availability??meta.through};
    for (const g of Object.values(overlay).sort((a,b)=>a.date-b.date||a.id-b.id)) {
      const {date,id,sides}=g;
      if (sides.every(s=>s.complete)) delta.boxes=Math.max(delta.boxes,date);
      if (sides.every(s=>s.periods)) delta.periods=Math.max(delta.periods,date);
      for (const [h,s] of sides.entries()) {
        const opp=sides[1-h], prefix=[date,id,s.team,opp.team,h];
        if (s.total && opp.total && !g.partial) {
          (delta.teams[s.team]??=[]).push([...prefix,...s.total,opp.pts,s.complete,opp.complete]);
          delta.team=Math.max(delta.team,date);
        }
        function person(pid) {
          if (!byId.has(pid)) byId.set(pid,Stats.player([pid,g.names?.[pid]||'Player '+pid,s.team,'','',date,date,0,'']));
          return byId.get(pid);
        }
        for (const [i,pid] of s.ids.entries()) {
          (delta.logs[pid]??=[]).push([...prefix,...s.full[i]]);
          delta.through=Math.max(delta.through,date);
          const p=person(pid);
          if (date>=p.last) {
            if (p.team!==s.team) p.jersey='';
            p.team=s.team;p.last=date;
          }
          if (date>meta.through || !p.count) p.count++;
        }
        for (const key of Object.keys(s.out)) {
          if (!s.ids.length && !s.total || sides.some(x=>x.ids.includes(+key))) continue;
          (delta.absences[key]??=[]).push([id,s.team]);
          person(+key);
          delta.availability=Math.max(delta.availability,date);
        }
      }
    }
    players=[...byId.values()];
    revision++;
  }
  function status() {
    const today=Updates.eastern(Date.now()).date;
    const pending=Object.values(overlay).filter(g=>!g.scheduled && g.date<=today && Updates.missing(g).length)
      .sort((a,b)=>Number(a.partial)-Number(b.partial)||b.date-a.date||b.id-a.id);
    return {...state,saved,pending,coverage:{
      roster:Math.max(state.coverage?.roster||0,recent?.roster||0),
      rotations:Math.max(state.coverage?.rotations||0,recent?.rotations||0)
    },player:delta.through,team:delta.team,boxes:delta.boxes,
      periods:delta.periods,availability:delta.availability};
  }
  async function persist(changes) {
    if (!saved) return;
    try {
      const tx=database.transaction('updates','readwrite'), store=tx.objectStore('updates');
      for (const g of Object.values(changes)) store.put(g,'game:2:'+g.id);
      store.put(state,stateKey);
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=reject;});
      channel?.postMessage('updated');
    } catch {saved=false;}
  }
  function watch(notify) {
    if (!saved || typeof BroadcastChannel==='undefined') return;
    channel=new BroadcastChannel('courtlog-sync-2');
    channel.onmessage=async()=>{
      if (!saved || busy) return;
      try {notify(await reload());} catch {saved=false;notify(false);}
    };
  }
  function due(now=Date.now()) {
    return !state.attempt || now<state.attempt || now-state.attempt>=Updates.interval(state,now);
  }
  async function update(mode='manual',notify=()=>{},progress=()=>{}) {
    if (busy) return;
    busy=true;
    async function check() {
      if (saved) {
        try { if (await reload()) notify(true); } catch {saved=false;}
      }
      const now=Date.now();
      if (mode==='auto' && !due(now)) return;
      const target=typeof mode==='number';
      const before=new Map(Object.values(overlay).map(g=>[g.id,Updates.missing(g).length]));
      const touched=new Set();
      let problem, outcome;
      state={...state,...(target?{}:{attempt:now}),snapshot:meta.through};
      notify(false);
      const publish=async changes=>{
        for (const g of Object.values(changes)) {
          g.snapshot=meta.through;
          g.reconciled=true;
          touched.add(g.id);
          if (target) {
            state.coverage={...state.coverage};
            if (g.verifiedRotation) state.coverage.rotations=Math.max(state.coverage.rotations||0,g.date);
            if (g.sides.some(s=>s.inactive)) state.coverage.roster=Math.max(state.coverage.roster||0,g.date);
          }
          if (target && g.date<=meta.through && (!overlay[g.id] || overlay[g.id].targeted)) g.targeted=true;
        }
        overlay={...overlay,...changes};
        rebuild();
        await persist(changes);
        notify(true);
      };
      try {
        if (target) {
          const g=await game(mode);
          if (!g) throw Error('Game unavailable in this archive');
          before.set(mode,Updates.missing(g).length);
          g.names??={};
          for (const p of players) if (g.sides.some(s=>s.ids.includes(p.id))) g.names[p.id]=p.name;
          outcome=await Updates.repair(g,{publish,progress});
          return outcome;
        }
        const result=await Updates.refresh({games:{...overlay},state,through:meta.through,baseGame,hashes:recent?.hashes,publish,mode,now});
        state={...result.state,newData:result.changed};
        if (!result.checked && !result.changed && !result.playerSlice) throw Error(state.errors.join('; ')||'No verified schedule');
        return {changed:result.changed,saved};
      } catch (e) {
        problem=e.message;
        if (!target) state={...state,errors:[e.message],failed:true,failures:state.failures||1,newData:false};
        throw e;
      } finally {
        let added=0,repaired=0;
        for (const id of touched) {
          const g=overlay[id];
          if (!before.has(id) && g.date>meta.through && !g.partial) added++;
          if (before.has(id) && Updates.missing(g).length<before.get(id)) repaired++;
        }
        const result=problem || outcome?.reason || (state.errors?.length?'Partial check':state.newData?'Changes saved':'Checked');
        const entry={time:now,mode:target?'Game '+String(mode).padStart(10,'0'):mode,result,added,
          repaired:target?Number(!!outcome?.changed):repaired,
          unresolved:target?outcome?.unresolved?.length:status().pending.filter(g=>!g.partial).length,
          errors:(target?outcome?.errors:state.errors)?.slice(0,4)};
        state.history=[entry,...(state.history||[])].slice(0,24);
        if (target) {
          state.attempts={...state.attempts,[mode]:{time:now,result}};
          const oldest=Object.keys(state.attempts).sort((a,b)=>state.attempts[b].time-state.attempts[a].time);
          for (const id of oldest.slice(128)) delete state.attempts[id];
          if (outcome?.changed) state.newData=true;
        }
        await persist({});
      }
    }
    try {
      const locks=globalThis.navigator?.locks;
      return await (locks && saved?locks.request('courtlog-sync-2',check):check());
    } finally {busy=false;}
  }
  return {seasonRows,appearances,updates:()=>Object.values(overlay),init,playerSelection,games,game,absences,teamSelection,update,due,watch,status,photo,logo,
    get teams(){return meta.teams;},get players(){return players;},get through(){return delta.through;},
    get revision(){return revision;},get checked(){return state.checked||0;}};
})();
