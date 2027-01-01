'use strict';
const $ = id => document.getElementById(id);
const icon = id => '<svg class="ic" aria-hidden="true"><use href="#'+id+'"/></svg>';
function esc(s) {
  return String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
}
function loadHistory() {
  try { return JSON.parse(localStorage.getItem('courtlog-searches')) || []; }
  catch { return []; }
}
let historyItems = loadHistory();
let current, rows, summary, order, highlighted, request = 0, updating = false, pending = false;
const presets = [10, 25, 50, 100];
const examples = ['Stephen Curry last 25 games in the first quarter','Lakers record last 25 games vs Warriors with Stephen Curry','Luka Doncic last 25 games at home vs Warriors','Stephen Curry last 25 games without Draymond Green',
  'Luka Doncic vs Warriors without Stephen Curry','Michael Jordan playoff stats last 30 games'];
const input = $('input');
const formattedDate = (n, year=true) => new Date(n/10000|0,(n/100|0)%100-1,n%100)
  .toLocaleDateString('en-US',{month:'short',day:'numeric',year:year?'numeric':undefined});
const rangeLabel = n => n == null ? (current?.subject!=null?'All games':'Career') : 'Last '+n+' game'+(n===1?'':'s');
const profileColors = {
  DAL:['#176cb7','#05294e','#b7dcff'], DET:['#2058a4','#08254e','#ffb3bc'],
  ORL:['#1474ad','#0a243f','#cbdef2'], PHI:['#125eaa','#092d65','#ffafbb'],
  WAS:['#194777','#091e37','#ffc1ca'],
  LAL:['#6332a0','#321660','#ffc849'], BOS:['#0f835b','#003f35','#b2ecc8'],
  GSW:['#215fc6','#10295b','#ffc537'], DEN:['#244677','#0a1b34','#fec524'],
  MIL:['#187150','#073c31','#efe2c7'], OKC:['#1475bc','#083b74','#ff814c'],
  NYK:['#1754ae','#072853','#ff833b'], CLE:['#8a253a','#470f27','#ffc64a'],
  PHX:['#583686','#281947','#ff922f'], MIA:['#a32244','#480f24','#ffbb57'],
  SAC:['#674196','#362149','#d1c8eb'], CHA:['#39267b','#180e41','#49cad0'],
  MIN:['#244975','#121f3d','#a2d566'], UTA:['#563ea2','#22234f','#a1dfff'],
  MEM:['#476aa2','#182943','#accbff'], NOP:['#21446b','#122038','#d8b87f'],
  IND:['#1b5487','#082541','#ffcb33'], LAC:['#254883','#13244d','#ff5862'],
  BKN:['#41454c','#151518','#c4ced7'],SAS:['#41454c','#14171f','#9ad8d4']
};
for (const team of ['CHI','ATL','HOU','TOR','POR']) profileColors[team] = ['#bf2644','#570e28','#ffbec4'];
const head = id => '<img class="photo" alt="" src="'+Archive.photo(id)+'" decoding="async">';
function badge(index) {
  const url = Archive.logo(index);
  return url ? '<img class="badge" alt="" src="'+url+'">' : '';
}
document.addEventListener('error', event => {
  if (event.target.matches?.('.photo,.badge')) event.target.hidden=true;
},true);

function closeMenus() {
  for (const el of document.querySelectorAll('.popup')) el.hidden=true;
  for (const el of document.querySelectorAll('[aria-expanded=true]')) el.setAttribute('aria-expanded','false');
  input.removeAttribute('aria-activedescendant');
  highlighted = -1;
}
function show(button, panel) {
  closeMenus();
  $(panel).hidden=false;
  $(button).setAttribute('aria-expanded','true');
}
function menu(button, panel, render) {
  $(button).onclick = () => {
    if (!$(panel).hidden) return closeMenus();
    render();
    show(button,panel);
  };
}
document.addEventListener('click', ev=>{
  if (!ev.target.closest('.menu-host,#query')) closeMenus();
});
document.addEventListener('keydown',ev=>{
  if (ev.key==='Escape') closeMenus();
  if (ev.key==='/' && !$('about').open && ev.target.tagName!=='INPUT') {
    ev.preventDefault(); input.focus(); input.select();
  }
});
document.addEventListener('focusin',ev=>{
  if (!ev.target.closest('.menu-host,#query')) closeMenus();
});
function saveHistory(items) {
  historyItems = items;
  try {localStorage.setItem('courtlog-searches',JSON.stringify(items));} catch {}
}
const playerById = id => Archive.players.find(p=>p.id===id);
const homeTitle = document.title;
const hasWithout=q=>q.conditions?.some(c=>c.kind==='without');
const typesFor=q=>q.subject!=null?Stats.teamTypes:{...Stats.teamTypes,all:'All game types'};
const subjectName=q=>q.subject!=null?Archive.teams[q.subject][1]:playerById(q.id).name;
function filters(q) {
  const items=[];
  function conditions(side) {
    q.conditions?.forEach((c,i)=>{
      if (c.side===side) items.push([i,c.kind+' '+playerById(c.id).name]);
    });
  }
  if (q.venue) items.push(['venue',q.venue==='home'?'At home':'On the road']);
  conditions('subject');
  if (q.team!=null) items.push(['team','vs '+Archive.teams[q.team][1]]);
  if (q.opponent) items.push(['opponent','vs '+playerById(q.opponent).name]);
  conditions('opponent');
  if (q.absent) items.push(['absent','without '+playerById(q.absent).name]);
  return items;
}
function queryFor(q) {
  if (q.subject!=null) return [subjectName(q),'record',
    {regular:'regular season',playoffs:'playoffs',both:'regular and playoffs',playin:'play-in',all:'combined'}[q.type],
    q.n?'last '+q.n+' games':'',...filters(q).map(([,label])=>label),
    hasWithout(q)&&q.mode==='career'?'(did not play for team)':''].filter(Boolean).join(' ');
  const season=q.explicit || (!q.period && q.type!=='regular') || (q.type==='regular' && (q.team!=null || q.opponent))?
    {regular:'regular season',playoffs:'playoff',both:'regular and playoff',playin:'play-in',all:'all game types'}[q.type]:'';
  return [playerById(q.id).name,season,q.period,q.n==null?'career stats':'stats '+rangeLabel(q.n).toLowerCase(),
    ...filters(q).map(([key,label])=>key==='venue'?label.toLowerCase():label)].filter(Boolean).join(' ');
}
function renderFilters(q) {
  const panel=$('filters'), items=filters(q);
  panel.replaceChildren();
  panel.hidden=!items.length;
  for (const [key,label] of items) {
    const button=document.createElement('button');
    const condition=q.conditions?.[key];
    const chip=condition?(condition.side==='subject'?(q.subject==null?'Teammate':Archive.teams[q.subject][0]):
      q.team==null?'Opponent':Archive.teams[q.team][0])+' · '+label:label;
    button.innerHTML=esc(chip)+icon('x');
    button.setAttribute('aria-label','Remove '+chip);
    button.onclick=()=>{
      const next={...q};
      if (typeof key==='number') next.conditions=q.conditions.filter((_,i)=>i!==key);
      else next[key]=null;
      if (q.conditions && next.team==null && !next.opponent)
        next.conditions=next.conditions.filter(c=>c.side==='subject');
      if (q.subject!=null && !hasWithout(next)) next.mode='confirmed';
      if (key==='absent') next.side=null;
      // Don't silently turn "opponent out" into "teammate out".
      if (next.side==='opponent' && next.team==null && !next.opponent) next.absent=next.side=null;
      run(next);
    };
    panel.append(button);
  }
  if (q.subject!=null && hasWithout(q)) {
    const mode=document.createElement('select');
    mode.id='absenceMode';
    mode.setAttribute('aria-label','Meaning of without');
    mode.add(new Option('Confirmed absence','confirmed'));
    mode.add(new Option('Did not play for team','career'));
    mode.value=q.mode;
    mode.onchange=()=>run({...q,mode:mode.value});
    panel.append(mode);
  }
  if (items.length>1 || (q.conditions && items.length)) {
    const clear=document.createElement('button');
    clear.textContent='Clear filters';
    clear.onclick=()=>run(q.subject!=null?{subject:q.subject,n:q.n,type:q.type,conditions:[],mode:'confirmed'}:{id:q.id,n:q.n,type:q.type,period:q.period,explicit:q.explicit});
    panel.append(clear);
  }
}
function searchError(message) {
  $('suggestions').innerHTML = '<p class="problem" role="alert">'+esc(message)+'</p>';
  show('input','suggestions');
}
function search(submit=false,picks={}) {
  ++request;
  pending=false;
  const q = Stats.parse(input.value);
  if (!input.value.trim() && !submit) return closeMenus();
  const {query,choices,index,label,error}=Stats.resolve(q,Archive.players,Archive.teams,picks);
  if (error) return searchError(error);
  if (submit && query) return run(query);
  $('suggestions').innerHTML = (query?'':'<div class="rec-head">Choose '+label.toLowerCase()+' or type a full name</div>')+
    choices.map(({p,team,name},i)=>
    '<button type="button" role="option" id="pick'+i+'" aria-selected="false">'+
    '<span class="mini">'+(p?head(p.id):badge(team))+'</span><span><strong>'+esc(p?p.name:name)+'</strong><small>'+
    esc(q.period?label+' · '+Stats.periods[q.period]:label)+' · '+(p?esc(Archive.teams[p.team][1])+' · '+Math.floor(p.first/10000)+'–'+Math.floor(p.last/10000):Archive.teams[team][0])+
    '</small></span>'+icon('arrow')+'</button>').join('');
  choices.forEach((choice,i)=>$('pick'+i).onclick=()=>{
    input.focus();
    search(true,{...picks,[index]:choice});
  });
  show('input','suggestions');
}
input.oninput = () => { $('clear').hidden = !input.value; search(); };
input.onkeydown = ev=>{
  if ($('suggestions').hidden) return;
  const options = $('suggestions').querySelectorAll('button');
  if (!options.length) return;
  if (['ArrowDown','ArrowUp'].includes(ev.key)) {
    ev.preventDefault();
    highlighted = (highlighted + (ev.key==='ArrowDown' ? 1 : highlighted<0 ? 0 : -1) + options.length)%options.length;
    options.forEach((el,i)=>el.setAttribute('aria-selected',String(highlighted===i)));
    input.setAttribute('aria-activedescendant',options[highlighted].id);
    options[highlighted].scrollIntoView({block:'nearest'});
  } else if(ev.key==='Enter' && highlighted>=0) {
    ev.preventDefault(); options[highlighted].click();
  }
};
input.onfocus = () => { if ($('suggestions').hidden) closeMenus(); };
$('query').onsubmit = e=>{e.preventDefault();search(true);};
$('clear').onclick = ()=>{ input.value=''; input.focus(); input.oninput(); };
function leaveGame() {
  returnLog=null;
  $('center').hidden=true;
  $('game').hidden=true;
  $('game').replaceChildren();
  if (/^#(game|data)/.test(location.hash)) history.pushState(null,'',location.href.split('#')[0]);
}
function showHome() {
  leaveGame();
  ++request;
  pending=false;
  current=null;
  closeMenus();
  document.title=homeTitle;
  input.value='';
  $('clear').hidden=true;
  $('status').hidden=true;
  $('results').hidden=true;
  $('rows').replaceChildren();
  $('homepage').hidden=false;
  renderHistory($('homepage'));
  window.scrollTo(0,0);
}
$('home').onclick = ()=>{ if (!input.disabled) showHome(); };
menu('history','recent',()=>renderHistory($('recent')));
function renderHistory(panel) {
  panel.innerHTML = '<div class="rec-head">Recent searches'+(historyItems.length?'<button class="erase">Clear all</button>':'')+'</div>';
  if (!historyItems.length) panel.innerHTML += '<p>Your searches will appear here.</p>';
  for (const q of historyItems) {
    if ((q.subject==null?!playerById(q.id):!Archive.teams[q.subject]) || q.conditions?.some(c=>!playerById(c.id)) ||
      (q.opponent && !playerById(q.opponent)) || (q.absent && !playerById(q.absent))) continue;
    const el=document.createElement('button');
    el.innerHTML=icon('clock')+'<span>'+esc(queryFor(q))+'</span>'+icon('arrow');
    el.onclick=()=>run(q);
    panel.append(el);
  }
  const erase=panel.querySelector('.erase');
  if (erase) erase.onclick=()=>{
    saveHistory([]);
    closeMenus();
    renderHistory($('homepage'));
  };
}
function option(target,label,active,callback) {
  const el=document.createElement('button');
  el.textContent=label;
  if (active) {
    el.className='chosen'; el.insertAdjacentHTML('beforeend',icon('check'));
  }
  el.onclick=callback;
  $(target).append(el);
}
menu('season','typeList',()=>{
  $('typeList').innerHTML='';
  for (const [id,name] of Object.entries(typesFor(current))) {
    option('typeList', name, id===current.type, ()=>run({...current,type:id,explicit:true}));
  }
});
menu('range','ranges',()=>{
  $('ranges').innerHTML='';
  for (const n of [...presets,null]) {
    option('ranges',rangeLabel(n),n===current.n,()=>run({...current,n}));
  }
  const form = document.createElement('form');
  form.innerHTML='<input type="number" id="custom" min="1" step="1" required placeholder="Custom count" aria-label="Custom game count"><button class="submit" aria-label="Apply custom count">'+icon('arrow')+'</button>';
  form.onsubmit = e=>{
    e.preventDefault();
    const n=$('custom').valueAsNumber;
    if (Number.isSafeInteger(n) && n>0) run({...current,n});
    else $('custom').setCustomValidity('Enter a valid positive game count.');
  };
  $('ranges').append(form);
  $('custom').oninput=()=>$('custom').setCustomValidity('');
});

const periodPanel=$('playerPeriods');
for (const period of ['',...Object.keys(Stats.periods)]) {
  const button=document.createElement('button');
  button.textContent=period || 'Full Game';
  button.title=Stats.periods[period] || 'Full Game';
  button.dataset.period=period;
  button.onclick=()=>{
    const type=current.explicit?current.type:period?'all':current.team!=null || current.opponent?'both':'regular';
    run({...current,period:period || undefined,type});
  };
  periodPanel.append(button);
}

function playerProfile(p,team,name) {
  const {n,type}=current;
  $('headshot').innerHTML = '<span>'+esc(p.name.split(' ').map(x=>x[0]).slice(0,2).join(''))+'</span>'+head(p.id);
  $('player').textContent=p.name;
  // Keep longer names on one line when there is room for the frozen column.
  const nameWidth = Math.min(248,Math.max(140,Math.round(8.5*p.name.length+25)));
  for (const col of document.querySelectorAll('colgroup col:nth-child(3)')) col.style.width=nameWidth+'px';
  $('player').classList.toggle('long',p.name.length>=17);
  $('team').innerHTML = badge(team)+'<span>'+esc(name)+'</span>'+
    (p.jersey?'<span class="jersey">#'+esc(p.jersey)+'</span>':'')+
    (p.position?'<span class="position">'+esc(p.position)+'</span>':'');
  $('scope').textContent = (n==null?'Career · ':'')+rows.length+' game'+(rows.length===1?'':'s')+(current.period?' · '+Stats.periods[current.period]:type==='playoffs'?' · Playoffs':'');
  $('metrics').innerHTML = [1,2,3,4,5].map(i=>
    '<div class="metric" title="'+Stats.columns[i][1]+' per game"><strong>'+
    (summary?Stats.format(summary.avg[i],i,true):'—')+'</strong><span>'+Stats.columns[i][0]+'</span></div>').join('');
}
function teamProfile(team,name) {
  const count=rows.length, {n,type}=current;
  const games=count+' game'+(count===1?'':'s');
  const span=n===count?'their last '+games:count+' qualifying game'+(count===1?'':'s');
  const details=filters(current).map(([key,label])=>key==='venue'?label.toLowerCase():label);
  $('headshot').innerHTML=badge(team)||'<span>'+esc(Archive.teams[team][0])+'</span>';
  $('scope').textContent=Stats.teamTypes[type]+(count?' · '+summary.pct+' W%':'');
  $('player').classList.remove('long');
  $('player').textContent=['The '+name,count?'are '+summary.rec+' in '+span:'have no qualifying games',...details].join(' ')+'.';
  $('team').replaceChildren();
  $('metrics').replaceChildren();
}
function renderProfile(evidence) {
  const {id,n,type,subject}=current, p=playerById(id);
  renderFilters(current);
  periodPanel.hidden=subject!=null;
  for (const b of periodPanel.children) b.setAttribute('aria-pressed',String(b.dataset.period===(current.period || '')));
  const caption=$('periodSummary');
  caption.hidden=!current.period || !summary;
  if (!caption.hidden) {
    const [pts,reb,ast]=summary.avg.slice(1,4).map(v=>Stats.format(v,1,true));
    caption.textContent=p.name+' averaged '+pts+' points, '+reb+' rebounds and '+ast+' assists in the '+
      Stats.periods[current.period]+' over '+(n?'the last ':'')+rows.length+' qualifying game'+(rows.length===1?'':'s')+
      ' · '+[typesFor(current)[type],...filters(current).map(([,label])=>label)].join(' · ');
  }
  const team = subject??p.team, [code,name]=Archive.teams[team];
  const palette = profileColors[code] || ['#215ea9','#102d5f','#80c9ff'];
  ['--bright','--dark','--stripe'].forEach((key,i)=>document.documentElement.style.setProperty(key,palette[i]));
  if (subject!=null) teamProfile(team,name);
  else playerProfile(p,team,name);
  $('season').querySelector('span').textContent=typesFor(current)[type];
  $('range').querySelector('span').textContent=rangeLabel(n);
  $('dates').hidden = !rows.length;
  if (rows.length) {
    const dates = rows.map(r=>r.raw[0]), first=Math.min(...dates), last=Math.max(...dates);
    $('dates').textContent = (first!==last ? formattedDate(first,Math.floor(first/1e4)!==Math.floor(last/1e4))+' – ':'')+formattedDate(last);
  }
  const notes=[];
  if (subject!=null) {
    notes.push('Team archive: '+(evidence.first?formattedDate(evidence.first)+' – '+formattedDate(evidence.through):'unavailable')+'. Historical coverage varies.');
    if (hasWithout(current)) notes.push(current.mode==='career'?
      'Verified participant lists only, from first to last recorded appearance (1996–97 onward). Includes games before joining or after leaving the team.':
      'Confirmed absences only. Inactive and DNP reports are partial from 1996; play-ins use box-score reports only.');
    if (evidence.unavailable) notes.push('Bundled inactive lists unavailable.');
    if (n && rows.length<n) notes.push(rows.length+' of '+n+' requested games found.');
  } else if (!p.count && !rows.length) notes.push('No recorded appearances for this player.');
  else if (!rows.length) notes.push(current.absent || hasWithout(current)?'No confirmed matches.':'No matching games. Try another season or remove a filter.');
  else if (n && rows.length<n) notes.push(rows.length+' of '+n+' requested games found.');
  if (current.period) notes.push('Partial period coverage from 1996–97. Halves exclude overtime.');
  if (summary?.partial) notes.push('Incomplete stats: totals and averages use known values only; rates require all inputs.');
  if (current.absent || (subject==null && hasWithout(current))) {
    if (type==='playin') notes.push('Confirmed absences only. Play-in reports are partial.');
    else if (!evidence.through) notes.push('Bundled absence records unavailable. Only saved updates can confirm absences.');
    else if (p.last<evidence.first) notes.push('Absence records are unavailable for this period.');
    else {
      notes.push('Confirmed absences only. Records start in '+Math.floor(evidence.first/10000)+' and can be incomplete.');
      if (Archive.through>evidence.through) notes.push('After '+formattedDate(evidence.through)+', only explicit non-appearance reports are available.');
    }
  }
  const warnings=subject==null?Center.warnings(evidence,current.period):'';
  $('notice').hidden=!notes.length && !warnings;
  $('notice').innerHTML=esc(notes.join(' '))+warnings;
  $('export').disabled = !rows.length;
  $('tableArea').hidden = !rows.length;
}
const headers = [['','Row'],['','Player image'],['NAME','Player name'],['DATE','Date'],['TM','Team'],['','Home or away'],['OPP','Opponent'], ...Stats.columns];
const widths = [42,60,140,116,89,40,90,61,57,57,57,54,54,60,58,65,59,59,65,60,58,67,65,69,70,57,51,67];
const teamHeaders=[['#','Row'],['','Logo'],['TEAM','Team name'],headers[3],['REC','Game record'],
  ...headers.slice(4,7),['RESULT','Result and final score'],['W%','Winning percentage'],...Stats.columns];
function colgroup(widths) {
  return '<colgroup>'+widths.map(w=>'<col style="width:'+w+'px">').join('')+'</colgroup>';
}
function sortRows(isTeam) {
    const {col}=order, field=(isTeam?teamHeaders:headers)[col][0];
    const value = ({raw,stats})=>{
      if (field==='DATE') return raw[0];
      if (field==='TM'||field==='OPP') return Archive.teams[raw[field==='TM'?2:3]][0];
      if (field==='REC'||field==='W%') return Number(raw[21]>0);
      if (field==='RESULT') return raw[21];
      return stats[col-(isTeam?10:7)];
    };
    rows.sort((a,b)=>{
      const x=value(a),y=value(b);
      if (x==null || y==null) return (x==null)-(y==null);
      return order.dir*(typeof x==='number'?x-y:x.localeCompare(y)) || a.raw[0]-b.raw[0];
    });
}
function initTable(isTeam) {
  $('results').classList.toggle('team-view',isTeam);
  const columns=isTeam?teamHeaders:headers;
  const group=colgroup(isTeam?[42,40,116,116,65,90,40,90,128,75,...widths.slice(7)]:widths);
  const table=$('viewport').querySelector('table');
  const names='<tr>'+columns.map(([label,title])=>'<th scope="col">'+(label||title)+'</th>').join('')+'</tr>';
  $('accessible').innerHTML=names;
  table.querySelector('colgroup')?.remove();
  table.insertAdjacentHTML('afterbegin',group);
  $('columns').innerHTML='<table>'+group+'<thead><tr>'+columns.map(([label,title],i)=>
    '<th scope="col">'+(label && i>2 ? '<button data-idx="'+i+'" title="'+title+'">'+label+icon('sort')+'</button>' : label)+'</th>').join('')+'</tr></thead></table>';
  $('columns').onclick = ev=>{
    const btn=ev.target.closest('button');
    if(!btn) return;
    const col=+btn.dataset.idx;
    const field=columns[col][0];
    order={col,dir:order.col===col?-order.dir:(field==='TM'||field==='OPP'?1:-1)};
    sortRows(isTeam);
    renderTable();
    if ($('tableArea').getBoundingClientRect().top < $('sticky').getBoundingClientRect().top) {
      $('tableArea').scrollIntoView({block:'start'});
    }
  };
  $('viewport').onscroll = sync;
  $('columns').onwheel = event=>{
    if (event.deltaX) { event.preventDefault(); $('viewport').scrollLeft+=event.deltaX; }
  };
  for (const [key,dir] of [['left',-1],['right',1]]) {
    $(key).onclick=()=>pageColumns(dir);
  }
  window.addEventListener('resize',sync);
}
// Advance by whole columns so the pinned name does not cut the next value in half.
function pageColumns(dir) {
  const view=$('viewport');
  const cells=Array.from($('columns').querySelectorAll('th'));
  const nameWidth=cells[2].offsetWidth;
  const steps=[0];
  const end=view.scrollWidth-view.clientWidth;
  let pos=0;
  for (const cell of cells.slice(3)) {
    const right=cell.offsetLeft+cell.offsetWidth;
    if (right>pos+view.clientWidth && cell.offsetLeft-nameWidth>pos) {
      pos=cell.offsetLeft-nameWidth;
      steps.push(Math.min(pos,end));
    }
  }
  steps.push(end);
  const left=dir>0 ? steps.find(x=>x>view.scrollLeft+1) : steps.reverse().find(x=>x<view.scrollLeft-1);
  if (left!=null) view.scrollTo({left,behavior:'smooth'});
}
function sync() {
  const v=$('viewport');
  $('columns').scrollLeft=v.scrollLeft;
  const start = v.scrollLeft<1, end = v.scrollLeft+v.clientWidth>=v.scrollWidth-1;
  $('left').hidden=start;
  $('right').hidden=end;
  $('tableArea').classList.toggle('scrolled',v.scrollLeft>100);
  $('tableArea').classList.toggle('more',!end);
}
function link(url, text) {
  const href=url.startsWith('#')?url:'https://www.nba.com/'+url;
  return '<a href="'+href+'" target="_blank" rel="noopener">'+text+'</a>';
}
function teamLink(index) {
  const [abbr,team] = Archive.teams[index];
  return '<span class="team-link" title="'+esc(team)+'">'+badge(index)+
    (index<30 ? link('team/'+(1610612737+index),abbr) : abbr)+'</span>';
}
function cells(stats,average=false) {
  return stats.map((val,i)=>'<td>'+Stats.format(val,i,average)+'</td>').join('');
}
function renderTable() {
  const {subject}=current, isTeam=subject!=null;
  const imageCell = isTeam?badge(subject):head(current.id);
  const name=esc(subjectName(current));
  const player = isTeam?(subject<30?link('team/'+(1610612737+subject),nickname(subject)):name):
    link('player/'+current.id,name);
  $('rows').innerHTML=rows.map(({raw,stats},i)=>{
    const [d,id,tm,opp,home]=raw;
    const game='#game/'+String(id).padStart(10,'0');
    const result=isTeam?gameResult(raw):null;
    return '<tr><td>'+(i+1)+'</td><td>'+imageCell+'</td><td>'+player+'</td><td>'+link(game,Stats.date(d))+'</td>'+
      (isTeam?'<td>'+result.rec+'</td>':'')+'<td>'+teamLink(tm)+'</td><td>'+(home?'vs':'@')+'</td><td>'+teamLink(opp)+'</td>'+
      (isTeam?'<td>'+link(game,result.score)+'</td><td>'+result.pct+'</td>':'')+cells(stats)+'</tr>';
  }).join('');
  $('summary').innerHTML = [['Average',summary.avg],['Total',summary.total]].map(([label,stats],i)=>
    '<tr><td></td><td></td><th scope="row">'+label+'</th>'+
    (isTeam?'<td></td><td>'+summary.rec+'</td><td colspan="4"></td><td>'+summary.pct+'</td>':'<td colspan="4"></td>')+
    cells(stats,i===0)+'</tr>').join('');
  const target=':nth-child('+(order.col+1)+')';
  $('sortStyle').textContent='#columns th'+target+',#rows td'+target+
    '{background:var(--dark);color:white} #rows td'+target+' a {color:inherit}';
  for (const button of $('columns').querySelectorAll('button')) {
    const active=order.col===+button.dataset.idx;
    button.parentElement.setAttribute('aria-sort',!active?'none':order.dir===1?'ascending':'descending');
  }
  sync();
}
const nickname=team=>Archive.teams[team][0]==='POR'?'Trail Blazers':Archive.teams[team][1].split(' ').at(-1);
function gameResult(raw) {
  return {...Stats.record([raw]),score:(raw[21]>0?'W ':'L ')+raw[6]+'-'+raw[22]};
}
async function run(query,remember=true) {
  leaveGame();
  const {n,subject}=query;
  const token=++request;
  pending=true;
  if (remember) closeMenus();
  try {
    const revision=Archive.revision;
    const evidence=await (subject!=null?Archive.teamSelection(query):Archive.playerSelection(query,()=>token===request));
    if (token!==request) return;
    if (revision!==Archive.revision) return run(query,remember);
    if (!current || (current.subject!=null)!==(subject!=null)) initTable(subject!=null);
    current=query;
    if (remember || !order) order={col:3,dir:-1};
    const {selected}=evidence;
    rows=selected.map(raw=>({raw,stats:Stats.stats(raw.slice(5))})).reverse();
    summary=rows.length?(query.period?Stats.periodSummary(selected):Stats.summarize(selected)):null;
    if (subject!=null && summary) Object.assign(summary,Stats.record(selected));
    $('status').hidden=true;
    $('homepage').hidden=true;
    $('results').hidden=false;
    renderProfile(evidence);
    if (remember) $('viewport').scrollLeft=0;
    else sortRows(subject!=null);
    if (summary) renderTable();
    else {
      $('rows').replaceChildren();
      $('summary').replaceChildren();
    }
    if (remember) {
      input.value=queryFor(query);
      input.blur();
      $('clear').hidden=false;
      const same=item=>JSON.stringify(item.conditions)===JSON.stringify(query.conditions) &&
        ['period','subject','mode','id','n','type','venue','team','opponent','absent','side'].every(key=>(item[key]??null)===(query[key]??null));
      saveHistory([query,...historyItems.filter(item=>!same(item))].slice(0,15));
      window.scrollTo(0,0);
    }
    document.title=subjectName(query)+(query.period?' · '+query.period:'')+' · '+rangeLabel(n)+' · CourtLog';
  } catch (err) {
    if (token!==request) return;
    console.error(err);
    $('results').hidden=true;
    $('status').hidden=false;
    $('status').textContent='Could not load this game log. Reopen CourtLog in a current browser and try again.';
  } finally {
    if (token===request) pending=false;
  }
}

function playerCSV() {
  const p=playerById(current.id);
  const lines=[['#','NAME','DATE','TM','VENUE','OPP',...Stats.columns.map(c=>c[0])]];
  rows.forEach(({raw:[d,,tm,opp,home],stats},i)=>lines.push([i+1,p.name,Stats.date(d),
    Archive.teams[tm][0],home?'vs':'@',Archive.teams[opp][0],...stats.map((x,j)=>Stats.format(x,j))]));
  lines.push(['','Average','','','','',...summary.avg.map((x,i)=>Stats.format(x,i,true))],
             ['','Total','','','','',...summary.total.map((x,i)=>Stats.format(x,i))]);
  return lines;
}
function teamCSV() {
  const lines=[teamHeaders.slice(2).map(([label])=>label||'VENUE')];
  lines[0].unshift('#');
  rows.forEach(({raw,stats},i)=>{
    const {rec,score,pct}=gameResult(raw);
    lines.push([i+1,nickname(raw[2]),Stats.date(raw[0]),rec,Archive.teams[raw[2]][0],
      raw[4]?'vs':'@',Archive.teams[raw[3]][0],score,pct,...stats.map((x,j)=>Stats.format(x,j))]);
  });
  for (const [label,stats] of [['Average',summary.avg],['Total',summary.total]])
    lines.push(['',label,'',summary.rec,'','','','',summary.pct,...stats.map((x,i)=>Stats.format(x,i,label==='Average'))]);
  return lines;
}
$('export').onclick = ()=>{
  const {n,type,subject}=current;
  const lines=subject!=null?teamCSV():playerCSV();
  const quote = v => '"'+String(v).replaceAll('"','""')+'"';
  const content=lines.map(line=>line.map(quote).join(',')).join('\r\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\ufeff',content],{type:'text/csv;charset=utf-8'}));
  const suffix=filters(current).map(([,label])=>Stats.normalize(label));
  if (current.period) suffix.push(current.period);
  if (subject!=null && hasWithout(current)) suffix.push(current.mode);
  a.download=[Stats.normalize(subjectName(current)),type,n??(subject!=null?'all':'career'),...suffix].join('-')+'.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
};

$('examples').innerHTML=examples.map(s=>'<button>'+icon('search')+esc(s)+'</button>').join('');
$('examples').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{
  $('about').close(); input.value=examples[i]; search(true);
});
$('toTop').onclick=()=>window.scrollTo({top:0,behavior:'smooth'});
$('dataInfo').onclick=()=>location.hash='data';
$('help').onclick=()=>{closeMenus();$('about').showModal();};
$('close').onclick=()=>$('about').close();
$('about').onclick=e=>{if(e.target===$('about') && !e.target.matches(':hover')) $('about').close();};
function reportCoverage() {
  const s=Archive.status(), online=navigator.onLine;
  const time=n=>n?new Date(n).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Never';
  $('asOf').textContent='Player logs through '+formattedDate(s.player);
  $('coverage').textContent=online?'Online':'Offline';
  const failed=s.failed && !s.newData;
  const label=!online?'Offline':updating?'Updating…':failed?'Update failed':
    s.newData?'New data available'+(s.pending.length?' · partially synchronized':''):
    !s.checked || s.pending.length && s.pending.every(g=>g.partial)?'Waiting for source data':
    s.errors?.length || s.pending.length?'Partially synchronized':'Latest discovery check complete';
  $('updateStatus').textContent=[updating?label:label+'.',s.saved?'Saved in this browser.':'Memory only — updates will not survive closing this tab.',
    ...(s.errors||[]).slice(0,3),s.errors?.length?'Saved games are still available.':''].join(' ');
  $('freshness').innerHTML=[['Last attempt',time(s.history?.[0]?.time||s.attempt)],['Successful check',time(s.checked)],
    ['Next check · estimated',!online?'When online':s.attempt?time(Math.max(Date.now(),s.attempt+Updates.interval(s,Date.now()))):'When due'],
    ...[['Player logs',s.player],['Team results',s.team],['Verified game boxes',s.boxes],
      ['Individual periods',s.periods],['Absence evidence · partial',s.availability],
      ['Rotations · latest seen',s.coverage?.rotations],['Inactive lists · latest seen',s.coverage?.roster]].map(([k,d])=>[k,d?formattedDate(d):'Unknown'])].map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join('');
  const panel=$('pendingGames');
  const recent=Updates.shift(Updates.eastern(Date.now()).date,-7);
  const currentGames=s.pending.filter(g=>g.date>=recent);
  const count=currentGames.filter(g=>!g.partial).length;
  const live=currentGames.filter(g=>g.partial && g.live).length;
  const unconfirmed=currentGames.length-count-live;
  panel.querySelector('summary').textContent=count+' incomplete recent final'+(count===1?'':'s')+
    (live?' · '+live+' last reported in progress':'')+
    (unconfirmed?' · '+unconfirmed+' awaiting confirmation':'')+
    (currentGames.length<s.pending.length?' · '+(s.pending.length-currentGames.length)+' older':'');
  const groups=new Map();
  for (const g of s.pending) {
    const label=Updates.category(g);
    if (!groups.has(label)) groups.set(label,[]);
    groups.get(label).push(g);
  }
  panel.querySelector('div').innerHTML=[...groups].map(([label,games])=>'<b>'+label+' ('+games.length+')</b>'+games.map(g=>{
    const matchup=g.sides.map(x=>Archive.teams[x.team][0]).join(' @ ');
    const progress=g.sides.every(x=>x.complete)?'Full boxes verified. ':g.partial?'Awaiting final score confirmation. ':'Final verified. ';
    const report=s.retries?.['boxscoresummaryv3 '+g.id]?' Inactive source unavailable.':
      !g.partial && !g.sides.every(x=>x.inactive) && s.absent?.['boxscoresummaryv3 '+g.id]?' Awaiting a newer official report.':'';
    const gaps=g.partial && !g.sides.some(x=>x.ids.length)?'': 'Pending: '+Updates.missing(g).join(', ')+'.';
    return '<p><a target="_blank" rel="noopener" href="#game/'+String(g.id).padStart(10,'0')+'">'+esc(matchup)+
      ' · '+formattedDate(g.date)+'</a><br>'+progress+gaps+report+(g.periodReason?' Reason: '+esc(g.periodReason)+'.':'')+'</p>';
  }).join('')).join('');
  $('refreshData').disabled=$('retryData').disabled=updating || !online;
  Center.overview(s);
}
async function refreshed(changed) {
  reportCoverage();
  if (!$('center').hidden) {
    if (changed && !updating) Center.scan();
    return;
  }
  if (!changed || pending) return;
  const id=GamePage.resolve(location.hash), token=request;
  if (id) {
    const game=await Archive.game(id);
    if (game && request===token && GamePage.resolve(location.hash)===id) {
      const y=scrollY;
      GamePage.render($('game'),game);
      $('status').hidden=true;
      $('game').hidden=false;
      window.scrollTo(0,y);
    }
  } else if (current) await run(current,false);
}
async function update(mode='auto') {
  if (updating || !navigator.onLine || (mode!=='auto' && Center.scanning)) return;
  if (mode==='auto' && !Archive.due()) return;
  updating=true;
  reportCoverage();
  const progress=message=>$('operation').textContent=message;
  progress(typeof mode==='number'?'Checking game…':'Checking public sources…');
  try {
    const result=await Archive.update(mode,refreshed,step=>progress('Checking '+step+'…'));
    progress(result?.reason || Archive.status().history?.[0]?.result || 'Check finished');
  } catch (e) {progress('Check failed: '+e.message);}
  finally {
    updating=false;reportCoverage();
    if (!$('center').hidden) Center.scan();
  }
}
$('refreshData').onclick=()=>update('manual');
$('retryData').onclick=()=>update('retry');
let returnLog;
async function route() {
  const data=/^#data(?:\/(\d{10}))?$/.exec(location.hash);
  $('center').hidden=!data;
  if (data) {
    if (current) returnLog={query:current,order,scroll:scrollY,left:$('viewport').scrollLeft};
    ++request;pending=false;current=null;closeMenus();
    $('homepage').hidden=$('results').hidden=$('game').hidden=$('status').hidden=true;
    document.title='Data Center · CourtLog';
    window.scrollTo(0,0);
    Center.open(Number(data[1]));
    return;
  }
  if (!location.hash && returnLog) {
    const prior=returnLog;
    order=prior.order;
    await run(prior.query,false);
    if (current===prior.query) {
      $('viewport').scrollLeft=prior.left;
      window.scrollTo(0,prior.scroll);
    }
    return;
  }
  if (!location.hash.startsWith('#game')) return showHome();
  const token=++request;
  pending=false;
  current=null;
  closeMenus();
  $('game').replaceChildren();
  $('homepage').hidden=$('results').hidden=$('game').hidden=true;
  $('status').hidden=false;
  $('status').textContent='Loading game…';
  document.title='Game · CourtLog';
  window.scrollTo(0,0);
  try {
    const id=GamePage.resolve(location.hash);
    const revision=Archive.revision;
    const game=id && await Archive.game(id);
    if (request!==token) return;
    if (revision!==Archive.revision) return route();
    if (!game) {
      $('status').textContent='Game not found in this archive. Check the game ID or search above.';
      return;
    }
    GamePage.render($('game'),game);
    $('status').hidden=true;
    $('game').hidden=false;
  } catch (error) {
    if (request!==token) return;
    console.error(error);
    $('status').textContent='Could not load this game. Check the archive files or try another search.';
  }
}
async function start() {
  input.disabled=true;
  $('refreshData').disabled=$('retryData').disabled=true;
  await Archive.init();
  reportCoverage();
  window.addEventListener('hashchange',route);
  route();
  input.disabled=false;
  Archive.watch(refreshed);
  window.addEventListener('online',()=>{reportCoverage();update();});
  window.addEventListener('offline',reportCoverage);
  window.addEventListener('focus',()=>update());
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) update();});
  setInterval(()=>update(),60000);
  update();
}
start().catch(err=>{
  console.error(err);
  $('status').textContent='Could not load the NBA archive. Open the standalone CourtLog.html file or start the local server.';
});
window.addEventListener('scroll',()=>{
  if (!$('game').hidden) $('game').querySelector('.game-score')?.classList.toggle('compact',scrollY>135);
},{passive:true});
