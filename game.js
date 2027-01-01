// A game is keyed only by NBA ID. Side 0 is always away; side 1 is home.
// Full and period rows share the 17 stat fields of the player archive.
const GamePage = (() => {
  const resolve = hash => /^#game\/00[245]\d{7}$/.test(hash) ? Number(hash.slice(6)) : null;
  const periodName = n => n<=4 ? n+'Q' : n===5 ? 'OT' : n-4+'OT';
  const value = x => x ?? '—';
  const code = s => Archive.teams[s.team][0];
  const team = s => '<span class="game-team">'+badge(s.team)+code(s)+'</span>';
  const color = s => profileColors[code(s)] || ['#455677','#1c2537','#dae4f6'];
  const theme = s => 'style="--club:'+color(s)[0]+';--shade:'+color(s)[1]+';--accent:'+color(s)[2]+'"';
  const person = (g,id) => esc(playerById(+id)?.name || g.names?.[id] || 'Player '+id);
  const note = text => '<p class="game-note">'+text+'</p>';
  const card = html => '<section class="game-card">'+html+'</section>';

  function leaders(sides,index) {
    if (sides.some(s=>!s.complete || !s.ids.length || s.full.some(r=>r[index]==null))) return [];
    const entries=sides.flatMap(s=>s.ids.map((id,i)=>({id,s,n:s.full[i][index]})));
    const high=Math.max(...entries.map(e=>e.n));
    return entries.filter(e=>e.n===high);
  }

  function performers(g) {
    const categories=[['Points',1],['Rebounds',2],['Assists',3],['Threes',8]];
    const tiles=categories.map(([label,index])=>{
      const best=leaders(g.sides,index);
      if (!best.length) return '<div>'+label+'<strong>—</strong>Not verified</div>';
      const [{id,s,n}]=best;
      const tied=best.length===1?'':'<details><summary>'+best.length+' tied</summary>'+
        best.map(p=>'<p>'+person(g,p.id)+' · '+code(p.s)+'</p>').join('')+'</details>';
      return '<div '+theme(s)+'>'+label+'<strong>'+n+'</strong><b>'+person(g,id)+'</b>'+
        '<small>'+code(s)+'</small>'+tied+head(id)+'</div>';
    });
    return card('<h2>Top Performers</h2><div class="performers">'+tiles.join('')+'</div>');
  }

  function table(title,columns,body) {
    return '<div class="game-scroll" tabindex="0" role="region" aria-label="'+title+'">'+
      '<table><thead><tr>'+[title,...columns].map(c=>'<th scope="col">'+c+'</th>').join('')+
      '</tr></thead><tbody>'+body+'</tbody></table></div>';
  }
  const cells = arr => arr.map(v=>'<td>'+value(v)+'</td>').join('');
  function scoreboard(g,periods) {
    return card(table('Team',[...periods,'Final'],g.sides.map((s,h)=>
      '<tr><th scope="row">'+team(s)+'</th>'+cells(periods.map((_,i)=>g.lines?.[h][i]))+
      '<td><strong>'+value(s.pts)+'</strong></td></tr>').join(''))+
      (g.lines?'':note('Period scores could not be verified.')));
  }

  function comparison(g) {
    const [away,home]=g.sides;
    if (g.partial || !away.total || !home.total) return card('<h2>Team Stats</h2>'+note('No verified team boxes. Open either team tab for recorded appearances.'));
    const row=(label,get,lower=false,display=get)=>{
      const [a,b]=g.sides.map(get);
      const winner=a==null || b==null || a===b ? -1 : Number(lower ? a>b : a<b);
      const item=(s,h)=>'<b '+theme(s)+(winner===h?' class="better"':'')+'>'+value(display(s))+'</b>';
      return '<div>'+item(away,0)+'<span>'+label+'</span>'+item(home,1)+'</div>';
    };
    const shooting=(label,i)=>row(label,s=>s.stats[i+2]==null?null:s.stats[i===6?i+2:i],false,s=>{
      const [m,a,p]=s.stats.slice(i,i+3);
      return value(m)+'-'+value(a)+' <small>('+(p==null?'—':Stats.format(p,i+2)+'%')+')</small>';
    });
    const stat=(label,i,lower)=>row(label,s=>s.stats[i],lower);
    const extra=(label,i)=>row(label,s=>s.extra?.[i]);
    let body='<div class="compare"><div>'+team(away)+'<h2>Team Stats</h2>'+team(home)+'</div>'+
      shooting('FG',6)+shooting('3P',9)+shooting('FT',12)+'<hr>'+
      stat('Rebounds',2)+stat('Offensive rebounds',16)+stat('Defensive rebounds',17)+
      stat('Assists',3)+stat('Steals',4)+stat('Blocks',5)+
      (g.sides.every(s=>s.extra?.[6]!=null)?
        row('Turnovers',s=>s.stats[18]==null?null:s.stats[18]+s.extra[6],true):stat('Player turnovers',18,true));
    if (g.sides.some(s=>s.extra)) body+='<hr>'+extra('Points off turnovers',0)+extra('Fastbreak points',1)+
      extra('Points in the paint',2)+extra('Second-chance points',3);
    body+='<hr>'+stat('Personal fouls',19,true);
    if (away.fouls) body+=row('Technical fouls',s=>s.fouls[0],true)+row('Flagrant fouls',s=>s.fouls[1],true);
    if (g.sides.some(s=>s.extra)) body+='<hr>'+extra('Biggest lead',4)+extra('Longest unanswered run',5);
    if (g.flow) body+=['Lead changes','Times tied'].map((label,i)=>
      '<div class="game-wide"><span>'+label+'</span><b>'+value(g.flow[i])+'</b></div>').join('');
    return card(body+'</div>');
  }

  function info(g,date) {
    const [arena,city,state]=g.arena||[];
    const where=[city,state].filter(Boolean).join(', ');
    const line=(id,html)=>html?'<div>'+icon(id)+'<div>'+html+'</div></div>':'';
    return card('<h2>Game Info</h2><div class="game-info">'+line('calendar',date)+
      line('tv',g.tv && esc(g.tv))+line('arena',[arena,where,g.neutral?'Neutral site':''].filter(Boolean).map(esc).join('<br>'))+
      line('crew',g.refs?.map(esc).join('<br>'))+'</div>');
  }

  const columns=['MIN','PTS','REB (O)','AST','STL','BLK','+/-','TOV','PF','FG','3P','FT','TS%'];
  function numbers(row,totals=false) {
    const stats=Stats.stats(row);
    const f=i=>Stats.format(stats[i],i);
    const shot=i=>f(i)+'-'+f(i+1);
    const list=[f(0),f(1),f(2)+' ('+f(16)+')',f(3),f(4),f(5),f(20),f(18),f(19),shot(6),shot(9),shot(12),f(15)];
    return cells(totals?list.filter((_,i)=>i!==0 && i!==6):list);
  }

  function periodTotal(s,q,score) {
    if (!q) return s.total;
    const rows=s.periods?.[q-1]?.filter(Boolean) || [];
    const total=Array(17).fill(null);
    if (rows.length) for (let i=1;i<16;i++) {
      if (rows.every(r=>r[i]!=null)) total[i]=rows.reduce((sum,r)=>sum+r[i],0);
    }
    total[1]=score;
    return total;
  }

  function box(g,h,q) {
    const s=g.sides[h], rows=q?s.periods?.[q-1]:s.full;
    const starters=new Set(s.starts);
    const names=id=>'<th scope="row">'+person(g,id)+(g.jersey?.[id]!=null?' <small>#'+esc(g.jersey[id])+'</small>':'')+'</th>';
    const group=(title,ids)=>!ids.length?'':card(table(title,columns,ids.map(id=>{
      const row=rows[s.ids.indexOf(id)];
      return '<tr>'+names(id)+(row?numbers(row):'<td class="did-not-play" colspan="13">Did not play this period</td>')+'</tr>';
    }).join('')));
    let body='';
    if (!s.complete) body+=note('Participant coverage is incomplete or unverified. Some stats may be missing.');
    if (rows?.length) {
      if (q && g.rotation==='balanced') body+=note('A conflicting stint report was reconciled using verified team margins and full-game plus/minus.');
      if (q && rows.some(r=>r?.includes(null))) body+=note('Some period stats could not be reconciled with the final box and are shown as —.');
      const ids=s.ids.slice().sort((a,b)=>s.full[s.ids.indexOf(b)][0]-s.full[s.ids.indexOf(a)][0]);
      body+=starters.size?group('Starters',ids.filter(id=>starters.has(id)))+group('Bench',ids.filter(id=>!starters.has(id))):
        note('Starting lineup unavailable.')+group('Players',ids);
    } else body+=note(q?'Player statistics are unavailable for this period.':'No player box score is available.');
    const total=periodTotal(s,q,g.lines?.[h][q-1]);
    if (total && (!q || rows || g.lines)) {
      body+=card(table('Team',columns.filter((_,i)=>i!==0 && i!==6),'<tr><th scope="row">'+team(s)+'</th>'+numbers(total,true)+'</tr>')+
        (q?note(rows?'Period totals sum verified player stats.':'Only the period score is available.'):
          s.extra?.[6]?note('Box turnovers exclude '+s.extra[6]+' team-only turnover'+(s.extra[6]===1?'':'s')+' included in Team Stats.'):''));
    }
    const out=Object.entries(s.out);
    if (out.length) body+=card('<h2>Did not play</h2><dl class="inactive">'+out.map(([id,status])=>
      '<div><dt>'+person(g,id)+(g.jersey?.[id]?' <small>#'+esc(g.jersey[id])+'</small>':'')+'</dt><dd>'+esc(status)+'</dd></div>').join('')+'</dl>');
    return body;
  }

  function render(root,g) {
    const selected=selector=>[...root.querySelectorAll(selector+' button')].findIndex(b=>b.getAttribute('aria-pressed')==='true');
    const tab=selected('.game-tabs'), period=selected('.periods');
    const scroll=[...root.querySelectorAll('.game-scroll')].map(el=>el.scrollLeft);
    const date=new Date(g.date/10000|0,(g.date/100|0)%100-1,g.date%100).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'});
    const count=g.lines?.[0].length ?? (g.sides[0].minutes ? 4+(g.sides[0].minutes/60-240)/25 : 4);
    const periods=Array.from({length:count},(_,i)=>periodName(i+1));
    const status=g.partial?(g.sides.some(s=>s.ids.length)?'Final unavailable':'Awaiting final'):'Final'+(count>4?' / '+periodName(count):'');
    const type={2:'Regular season',4:'Playoffs',5:'Play-in'}[Math.floor(g.id/1e7)];
    document.title=g.sides.map(code).join(' at ')+' · '+date+' · CourtLog';
    const buttons=(labels,selected)=>labels.map((label,i)=>'<button type="button" aria-pressed="'+(i===selected)+'">'+esc(label)+'</button>').join('');
    const halves=g.sides.map(s=>{
      s.stats=Stats.stats(s.total || []);
      return '<div '+theme(s)+'>'+badge(s.team)+'<div><span>'+esc(Archive.teams[s.team][1])+'</span><b>'+code(s)+
        (s.record?' <small>'+s.record+'</small>':'')+'</b></div><strong>'+value(s.pts)+'</strong></div>';
    });
    root.innerHTML='<div class="game-date"><span>'+date+' · '+type+'</span><b>'+status+'</b></div>'+
      '<div class="game-score">'+halves.join('')+'</div><nav class="game-tabs" aria-label="Game views">'+
      buttons(['Summary',...g.sides.map(s=>nickname(s.team))],0)+'</nav><div id="gameContent"></div>';
    const content=root.querySelector('#gameContent');
    const tabs=root.querySelector('.game-tabs');
    function select(i) {
      [...tabs.children].forEach((b,j)=>b.setAttribute('aria-pressed',j===i));
      if (!i) {
        content.innerHTML=scoreboard(g,periods)+performers(g)+'<div class="game-grid">'+comparison(g)+info(g,date)+'</div>';
        return;
      }
      content.innerHTML='<div role="group" class="periods" aria-label="Box score period">'+buttons(['All',...periods],0)+'</div><div class="boxes"></div>';
      const picker=content.firstElementChild;
      [...picker.children].forEach((button,q)=>button.onclick=()=>{
        for (const b of picker.children) b.setAttribute('aria-pressed',b===button);
        content.lastElementChild.innerHTML=box(g,i-1,q);
      });
      picker.firstElementChild.click();
    }
    [...tabs.children].forEach((button,i)=>button.onclick=()=>select(i));
    select(Math.max(tab,0));
    if (period>0) root.querySelectorAll('.periods button')[period]?.click();
    root.querySelectorAll('.game-scroll').forEach((el,i)=>el.scrollLeft=scroll[i]||0);
    root.querySelector('.game-score').classList.toggle('compact',scrollY>135);
  }
  return {render,resolve,periodName,leaders,periodTotal};
})();
if (typeof module!=='undefined') module.exports=GamePage;
