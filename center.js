// Parallel to tools/coverage_index.py. Masks describe raw input fields only,
// never derived rates or a null (non-participating) period row.
const Coverage=(()=>{
  const fields=['minutes','points','rebounds','assists','steals','blocks','FGM','FGA','3PM','3PA',
    'FTM','FTA','offensive rebounds','defensive rebounds','turnovers','fouls','plus/minus'];
  const labels=mask=>fields.filter((_,i)=>mask & (1<<i)).join(', ');
  const mask=row=>row?.reduce((m,v,i)=>v==null?m|(1<<i):m,0)||0;
  const year=id=>{const y=Math.floor(id/100000)%100;return (y<46?2001:1901)+y;};
  function pack(g) {
    return [g.id,g.date,+!!g.partial,+!!g.lines,...g.sides.map(s=>[
      s.team,+!!s.complete+2*(s.starts.length===5)+4*!!(s.inactive || Object.values(s.out).includes('Inactive'))+
        8*!!(s.periods && s.periods.length===g.lines?.[0].length)+16*!!s.ids.length+32*!!Object.keys(s.out).length,
      s.periods?.flat().reduce((m,r)=>m|mask(r),0)||0,s.full.reduce((m,r)=>m|mask(r),0),s.conflicts?.reduce((m,i)=>m|(1<<i),0)||0
    ])];
  }
  function diagnose(row,today,game,attempt) {
    const [id,date,partial,lines,...sides]=row, modern=date>=19961001;
    const teams=sides.map(s=>s[0]), gaps=new Set();
    const stage=date>today || game?.scheduled && date===today?'Scheduled':game?.live?'In progress':
      partial && !sides.some(s=>s[1]&16)?'Awaiting confirmation':'';
    const details=sides.map(([,flags,period,full,conflicts],h)=>{
      const issues=[];
      function issue(label,specific=label) {gaps.add(label);issues.push(specific);}
      if (partial) {issue('Final score');issue('Team boxes');}
      if (!(flags&16) || modern && !(flags&1)) issue('Player boxes',flags&16?'Participant verification incomplete':'Full-game player box missing');
      if (modern) {
        if (!lines) issue('Period scores','Quarter / OT scores');
        if (!(flags&2)) issue('Starters');
        if (!(flags&8)) issue('Individual quarters');
        if (period) issue('Period fields','Period: '+labels(period));
        if (full) issue('Player fields','Full game: '+labels(full));
        if (!(flags&4)) issue('Inactive reports','No confirmed official inactive list'+
          (flags&32?' · Individual absence evidence available':''));
        if (conflicts) issue('Source conflicts','Full-game sources disagree: '+labels(conflicts));
      }
      if (game && !partial && !game.sides[h].total) issue('Team boxes');
      return issues;
    });
    const conflictOnly=gaps.size===1 && gaps.has('Source conflicts');
    const reason=stage || (conflictOnly?'Published boxes differ; retained verified full-game values':gaps.size?(attempt?.result || game?.periodReason || (!modern?'Historical archive is partial':'')):'');
    const status=stage || (conflictOnly?'Source conflicts':!gaps.size?(modern?'Complete and verified':'Historically unsupported'):
      /unavailable|download|fetch|HTTP|timeout/i.test(reason)?'Source unavailable':
      /validation|conflict|mismatch|unresolved|invalid|outside|disagree/i.test(reason)?'Validation failed':
      /awaiting|no published|no additional/i.test(reason)?'Awaiting publication':
      gaps.has('Individual quarters') || partial?'Missing locally':'Partial coverage');
    return {id,date,teams,details,status,gaps:stage?[]:[...gaps],stage,partial,modern,
      retry:modern && date>=20000901 && !stage && [...gaps].some(k=>k!=='Source conflicts') && teams.every(t=>t<30),
      reason:stage || reason || (gaps.size?'Unknown cause':status),time:attempt?.time};
  }
  return {pack,diagnose,year,mask,labels};
})();
if (typeof module!=='undefined') module.exports=Coverage;

const Center=(()=>{
  const pad=id=>String(id).padStart(10,'0');
  const time=t=>t?new Date(t).toLocaleString():'';
  const name=t=>Archive.teams[t][0];
  const links=(id,teams,date)=>'<a target="_blank" rel="noopener" href="#game/'+pad(id)+'">'+
    esc(teams.map(name).join(' @ '))+' · '+formattedDate(date)+' · '+pad(id)+'</a>';
  function warnings(evidence,period) {
    const group=(items,label,missing)=>{
      if (!items?.length) return '';
      return '<details><summary>'+label+'</summary>'+items.map(row=>{
        const [date,id,tm,opp,home]=row;
        return '<p>'+links(id,home?[opp,tm]:[tm,opp],date)+' · '+(period||'Full game')+' · '+
          (missing?(date<19961001 && period?'Historically unsupported':'Missing box'):Coverage.labels(Coverage.mask(row.slice(5))))+
          ' · <a href="#data/'+pad(id)+'" target="_blank" rel="noopener">Diagnostics</a></p>';
      }).join('')+'</details>';
    };
    const skipped=evidence.skipped;
    return group(evidence.skippedGames,skipped+(skipped===1?' game':' games')+' skipped: missing box coverage.',true)+
      group(evidence.selected.filter(r=>r.slice(5,22).includes(null)),'Incomplete stats by game',false);
  }
  const options=list=>list.map(s=>'<option>'+s+'</option>').join('');
  let initialized=false, records=[], serial=0, limit=40, playerIDs, playerToken=0, scanning=false;
  function init() {
    if (initialized) return;
    initialized=true;
    const date=Updates.eastern(Date.now()).date, year=Math.floor(date/10000)+Number(date%10000>=901);
    for (let y=Math.max(year,Math.floor(Archive.through/10000)+Number(Archive.through%10000>=901));y>=1947;y--) {
      $('gapYear').add(new Option((y-1)+'–'+String(y).slice(-2),y,y===year,y===year));
    }
    Archive.teams.map(([code,n],i)=>[code,n,i]).sort().forEach(([code,n,i])=>$('gapTeam').add(new Option(code+' · '+n,i)));
    $('gapType').innerHTML=options(['All categories','Individual quarters','Period fields','Player fields','Player boxes','Team boxes','Final score','Period scores','Starters','Inactive reports','Source conflicts']);
    $('gapState').innerHTML=options(['Incomplete games','All games','Source conflicts','Retry supported','Missing locally','Partial coverage','Validation failed',
      'Source unavailable','Unknown cause','Awaiting publication','Complete and verified','Scheduled','In progress','Awaiting confirmation','Historically unsupported']);
    $('gapYear').onchange=()=>{
      if (/^\d+$/.test($('gapPlayer').value)) {
        $('gapPlayer').value='';
        history.replaceState(null,'','#data');
      }
      scan();
    };
    $('gapFilters').onsubmit=e=>e.preventDefault();
    $('gapFilters').onreset=()=>setTimeout(()=>{
      history.replaceState(null,'','#data');
      playerIDs=null;playerToken++;scan();
    },0);
    $('gapFilters').oninput=e=>{
      limit=40;
      if (e.target.id==='gapPlayer') filterPlayer();
      else if (e.target.id!=='gapYear') render();
    };
    $('moreGaps').onclick=()=>{limit+=60;render();};
    $('scanData').onclick=async()=>{await scan();$('diagnostics').scrollIntoView({block:'start'});};
    $('gapList').onclick=e=>{if (e.target.dataset.retry) update(+e.target.dataset.retry);};
  }
  async function filterPlayer() {
    const token=++playerToken, term=Stats.normalize($('gapPlayer').value);
    playerIDs=null;
    if (term && !/^\d+$/.test(term)) {
      const matches=Archive.players.filter(p=>p.keys.some(k=>k.includes(term)));
      const exact=matches.filter(p=>p.keys.includes(term)), chosen=exact.length?exact:matches;
      if (chosen.length!==1) {
        playerIDs=new Set();$('gapList').replaceChildren();$('moreGaps').hidden=true;
        $('scanStatus').textContent=chosen.length?'Enter a more specific player name.':'No matching player.';
        return;
      }
      try {
        const ids=await Archive.appearances(chosen[0].id);
        if (token!==playerToken) return;
        playerIDs=ids;
      } catch {if (token===playerToken) $('scanStatus').textContent='Could not load player appearances.';return;}
    }
    render();
  }
  function controls() {
    const blocked=updating || scanning;
    $('scanData').disabled=blocked;
    $('refreshData').disabled=$('retryData').disabled=blocked || !navigator.onLine;
    for (const b of $('gapList').querySelectorAll('button')) b.disabled=blocked || !navigator.onLine;
  }
  async function scan(focus) {
    const token=++serial, year=+$('gapYear').value;
    scanning=true;controls();
    $('scanStatus').textContent='Scanning local games…';
    try {
      const map=new Map((await Archive.seasonRows(year)).map(r=>[r[0],r]));
      if (token!==serial) return;
      const state=Archive.status(), today=Updates.eastern(Date.now()).date, saved=new Map();
      for (const [id,d,a,b] of state.upcoming||[]) if (Coverage.year(id)===year && d>=today && !map.has(id)) {
        map.set(id,[id,d,1,0,[a,0,0,0],[b,0,0,0]]);
        saved.set(id,{scheduled:d>today});
      }
      for (const g of Archive.updates()) if (Coverage.year(g.id)===year) {
        map.set(g.id,Coverage.pack(g));saved.set(g.id,g);
      }
      records=[...map.values()].map(row=>Coverage.diagnose(row,today,saved.get(row[0]),{
          time:Math.max(state.attempts?.[row[0]]?.time||0,state.checks?.[row[0]]||0),
          result:state.checks?.[row[0]]>state.attempts?.[row[0]]?.time?null:state.attempts?.[row[0]]?.result
        }))
        .sort((a,b)=>b.date-a.date || b.id-a.id);
      const counts=new Map();
      for (const r of records) for (const k of r.gaps) counts.set(k,(counts.get(k)||0)+1);
      const count=fn=>records.filter(fn).length;
      $('gapCounts').innerHTML='<strong>'+records.length+' games · '+count(r=>!r.partial && r.gaps.some(k=>k!=='Source conflicts'))+' incomplete finals</strong> · '+
        count(r=>r.gaps.some(k=>['Player boxes','Player fields','Team boxes','Final score'].includes(k)))+' with full-game gaps · '+
        count(r=>r.gaps.length && r.gaps.every(k=>['Period fields','Period scores','Individual quarters'].includes(k)))+' quarter-only · '+
        count(r=>r.status==='Scheduled')+' scheduled · '+count(r=>r.status==='In progress')+' in progress · '+
        count(r=>r.status==='Awaiting confirmation')+' awaiting confirmation · '+count(r=>r.partial && !r.stage)+' missing finals'+
        '<div>'+[...counts].map(([k,n])=>'<button type="button" data-kind="'+k+'">'+k+' <b>'+n+'</b></button>').join('')+'</div>'+
        (year<1997?'Before 1996–97, period, lineup, inactive and complete player verification are unsupported.':'');
      for (const b of $('gapCounts').querySelectorAll('button')) b.onclick=()=>{
        $('gapType').value=b.dataset.kind;$('gapState').selectedIndex=1;limit=40;render();
      };
      if (!focus) limit=40;
      await filterPlayer();
      if (focus && token===serial) {
        const first=$('gapList').querySelector('details');
        if (first) {first.open=true;first.scrollIntoView({block:'center'});}
      }
    } catch (e) {
      if (token!==serial) return;
      records=[];$('gapList').replaceChildren();$('gapCounts').replaceChildren();
      $('scanStatus').textContent='Scan failed: '+e.message;
    } finally {if (token===serial) {scanning=false;controls();}}
  }
  function render() {
    const team=$('gapTeam').value, id=$('gapPlayer').value.trim(), status=$('gapState').value;
    const date=k=>Number($(k).value.replaceAll('-',''));
    const first=date('gapFrom'),last=date('gapTo'),type=$('gapType').value;
    const matches=records.filter(r=>(!team || r.teams.includes(+team)) && (!playerIDs || playerIDs.has(r.id)) &&
      (!/^\d+$/.test(id) || r.id===+id) && (!first || r.date>=first) && (!last || r.date<=last) &&
      (!$('gapType').selectedIndex || r.gaps.includes(type)) &&
      (status==='All games' || status===r.status || status===r.reason || status==='Incomplete games' && r.gaps.some(k=>k!=='Source conflicts') || status==='Retry supported' && r.retry));
    $('scanStatus').textContent=matches.length+' matching games · showing '+Math.min(matches.length,limit)+
      (playerIDs?' · recorded appearances only':'')+'. Counts above cover the whole season; categories overlap.';
    const opened=new Set([...$('gapList').querySelectorAll('details[open]')].map(el=>el.dataset.id));
    $('gapList').innerHTML=matches.slice(0,limit).map(r=>{
      const {id,date,teams,stage,gaps,status,reason,details,retry}=r;
      const facts=[!r.partial && 'final score',!gaps.includes('Team boxes') && 'team boxes',
        r.modern && !gaps.includes('Player boxes') && 'player boxes',r.modern && !gaps.includes('Period scores') && 'period scores',
        r.modern && !gaps.includes('Individual quarters') && 'individual periods'].filter(Boolean);
      return '<article><div>'+ (status==='Scheduled'?esc(teams.map(name).join(' @ '))+' · '+formattedDate(date)+' · '+pad(id):links(id,teams,date))+
        '<details data-id="'+id+'" '+(opened.has(String(id))?'open':'')+'><summary>'+esc(gaps.join(' · ')||status)+'</summary>'+
        (!stage && facts.length?'<p>Available: '+facts.join(', ')+'.</p>':'')+
        (stage?'':teams.map((t,h)=>'<p><b>'+esc(name(t))+'</b> · '+esc(details[h].join(' · ')||(r.modern?'All checks passed':'Recorded boxes only'))+'</p>').join(''))+
        '</details><small>'+esc(status+(reason===status?'':' · '+reason))+(r.time?' · Tried '+time(r.time):'')+'</small></div>'+
        (retry?'<button class="control" data-retry="'+id+'">Retry this game</button>':'<small>'+(gaps.length && status!=='Source conflicts'?'Retry unsupported':'')+'</small>')+'</article>';
    }).join('');
    $('moreGaps').hidden=matches.length<=limit;
    controls();
  }
  function overview(s) {
    if ($('center').hidden) return;
    $('attemptLog').innerHTML=(s.history||[]).map(x=>'<p><b>'+esc(x.mode)+' · '+time(x.time)+'</b><br>'+esc(x.result)+
      ' · '+x.added+' added · '+x.repaired+' improved'+(x.unresolved==null?'':' · '+x.unresolved+(x.mode.startsWith('Game')?' gaps':' incomplete saved finals'))+
      (x.errors?.length?'<br>'+esc(x.errors.join(' · ')):'')+'</p>').join('')||'<p>No checks recorded yet.</p>';
    $('sources').innerHTML=[['Moore','Finals, player and team boxes, absence comments'],['NBA schedule','SportsDataverse schedules and paired season boxes'],
      ['NBA JSON','SportsDataverse game boxes, rotations and inactive lists'],['Periods','SportsDataverse play-by-play and rotations'],
      ['ESPN','Web scoreboard confirmation and season broadcasts']].map(([key,desc])=>
      '<p><b>'+key+'</b> · '+desc+'<br>Latest observed in checks: '+(s.sources?.[key]?formattedDate(s.sources[key]):'Not recorded')+'</p>').join('')+
      (s.errors?.length?'<p>Latest source errors: '+esc(s.errors.join(' · '))+'</p>':'');
    controls();
  }
  function open(id) {
    init();
    if (!id && /^\d{10}$/.test($('gapPlayer').value)) $('gapPlayer').value='';
    if (id) {
      $('gapYear').value=Coverage.year(id);
      for (const k of ['gapTeam','gapFrom','gapTo']) $(k).value='';
      $('gapPlayer').value=pad(id);$('gapState').selectedIndex=1;$('gapType').selectedIndex=0;
    }
    overview(Archive.status());
    scan(id);
  }
  return {open,overview,scan,warnings,get scanning(){return scanning;}};
})();
