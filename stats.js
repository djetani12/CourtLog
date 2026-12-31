// Shared by the browser and the offline regression tests.
const Stats = (() => {
  const columns = [
    ['MIN', 'Minutes played'], ['PTS', 'Points'], ['REB', 'Rebounds'], ['AST', 'Assists'],
    ['STL', 'Steals'], ['BLK', 'Blocks'], ['FGM', 'Field goals made'], ['FGA', 'Field goal attempts'],
    ['FG%', 'Field goal percentage'], ['3PM', 'Three-pointers made'], ['3PA', 'Three-point attempts'],
    ['3P%', 'Three-point percentage'], ['FTM', 'Free throws made'], ['FTA', 'Free throw attempts'],
    ['FT%', 'Free throw percentage'], ['TS%', 'True shooting percentage'], ['OREB', 'Offensive rebounds'],
    ['DREB', 'Defensive rebounds'], ['TOV', 'Turnovers'], ['PF', 'Personal fouls'], ['+/-', 'Plus/minus']
  ];
  const types = {regular: 'Regular season', playoffs: 'Playoffs', both: 'Regular + playoffs'};
  const teamTypes = {...types, playin:'Play-in', all:'Regular + playoffs + play-in'};
  const normalize = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g,'d').replace(/ć/g,'c').replace(/ø/g,'o').replace(/ł/g,'l')
    .replace(/[^a-z0-9]+/g, '');
  const aliases = {
    1629029: ['luka donic', 'luka'], 201939: ['steph curry','steph'],
    203507: ['giannis'], 2544: ['lebron', 'lbj'], 201142: ['kd'],
    1628983: ['sga'], 203999: ['joker'], 1641705: ['wemby'], 893:['mj'],
    977:['kobe'], 406:['shaq']
  };
  function player([id,name,team,jersey,position,first,last,count,alias]) {
    const keys = [...new Set([name,alias,...(aliases[id] || [])].filter(Boolean).map(normalize))];
    return {id,name,team,jersey,position,first,last,count,keys};
  }
  const periods={'1Q':'first quarter','2Q':'second quarter','3Q':'third quarter','4Q':'fourth quarter',
    '1H':'first half','2H':'second half'};
  function parse(text) {
    const periodsFound=[];
    const q = text.replace(/\b(?:the\s+)?(full\s+game(?:\s+log)?|[1-4]q|q[1-4]|[12]h|h[12]|(?:first|second|1st|2nd)\s+half|(?:first|second|third|fourth|1st|2nd|3rd|4th)\s+quarter)\b/gi,(_,phrase)=>{
      const word=phrase.toLowerCase().split(/\s+/)[0];
      const num=word.match(/\d/)?.[0] || ['','first','second','third','fourth'].indexOf(word);
      periodsFound.push(word==='full'?null:num+(/h(?:alf)?$|^h/i.test(phrase)?'H':'Q'));
      return ' ';
    }).trim().replace(/(\d),(?=\d{3}\b)/g,'$1');
    const invalid = error => ({valid:false,error});
    if (periodsFound.length>1) return invalid('Choose one quarter or half.');
    const period=periodsFound[0];
    const allTypes=/\ball game types\b/i.test(q);
    const counts = q.match(/(?<![\p{L}\d])[-+]?(?:\d*\.)?\d+(?![\p{L}\d])/gu) || [];
    const career = /\b(career|all games)\b/i.test(q);
    const n = counts.length ? Number(counts[0]) : career ? null : 50;
    if (counts.length>1 || (career && counts.length)) return invalid('Choose one game count or Career.');
    if (counts.length && (!/^\d+$/.test(counts[0]) || !Number.isSafeInteger(n) || n<1))
      return invalid('Enter a whole number of games greater than zero.');
    const home = /\bhome\b/i.test(q), road = /\b(road|away)\b/i.test(q);
    if (home && road) return invalid('Choose home or road, not both.');
    const regular = /\bregular\b/i.test(q), playoffs = /\b(playoffs?|postseason)\b/i.test(q);
    const playin = /\bplay[- ]?ins?\b/i.test(q);
    const explicit=regular || playoffs || playin || allTypes || /\b(both|combined)\b/i.test(q);
    if (playin && regular!==playoffs) return invalid('Choose play-in only or all three game types.');
    const broad = /\bdid not play for team\b/i.test(q);
    const clean = q.replace(/\ball game types\b/gi,' ').replace(/['’]s\b/gi,'')
      .replace(/\b(?:and|\+|&|\/)\s*(?=play[- ]?ins?\b)/gi,' ')
      .replace(/\b(?:did not play for team|play[- ]?ins?|records?|all[- ]time)\b/gi,' ')
      .replace(/\b(?:at\s+)?home\b|\b(?:on\s+(?:the\s+)?)?(?:road|away)\b/gi,' ')
      .replace(/\bthe\s+(?=(?:last|past|most recent|regular|playoffs?)\b)/gi,' ')
      .replace(/\b(?:regular(?:[- ]season)?|playoffs?)\s*(?:and|\+|&|\/)\s*(?:regular|playoffs?)\b/gi,' ')
      .replace(/(?<![\p{L}\d])(?:stats?|statistics|games?\s*logs?|games?|gms?|for|his|last|past|in|over|show|me|regular|seasons?|playoffs?|postseason|both|combined|all|full|career|most|recent|nba|\d+)(?![\p{L}\d])/giu,' ');
    const parts = clean.replace(/^\s*the\s+/i,'').split(/\b(vs|versus|against|without|with)\b\.?\s*(?:the\s+)?/i);
    const name = parts.shift().trim(), opponents = [], clauses=[];
    let without = null;
    while (parts.length) {
      const keyword = parts.shift().toLowerCase(), term = parts.shift().trim();
      const kind=keyword.startsWith('with')?keyword:'vs';
      clauses.push({kind,term,side:opponents.length?'opponent':'subject'});
      if (kind==='without') without=term;
      if (kind==='vs') opponents.push(term);
    }
    let type=opponents.length?'both':'regular';
    if (regular) type='regular';
    if (playoffs) type='playoffs';
    if ((regular && playoffs) || /\b(both|combined)\b/i.test(q)) type='both';
    const teamType=playin?(regular&&playoffs?'all':'playin'):regular||playoffs||/\bboth\b/i.test(q)?type:'all';
    if (allTypes || (period && !explicit) || (playin && regular)) type='all';
    else if (playin) type='playin';
    return {valid:true,name,n,type,period,explicit,venue:home?'home':road?'road':null,opponents,without,
      clauses,teamType,teamCount:counts.length?n:null,broad,playin};
  }
  function find(players, name) {
    const term = normalize(name);
    if (!term) return [];
    const matches = [];
    for (const p of players) {
      let score = 0;
      for (const k of p.keys) {
        if (k === term) score = 10;
        else if (k.startsWith(term)) score = Math.max(score, 5);
        else if (k.includes(term)) score = Math.max(score, 3);
      }
      if (score) matches.push({p,score});
    }
    return matches.sort((a,b) => b.score-a.score || (b.p.last-a.p.last)/1000 + b.p.count-a.p.count);
  }
  function teamMatches(teams, term) {
    const key=normalize(term);
    if (!key) return [];
    const choices=[];
    teams.forEach(([code,name],team)=>{
      const nickname = code==='POR' ? 'Trail Blazers' : name.split(' ').at(-1);
      const location = name.slice(0,-nickname.length-1);
      const names = [name];
      if (teams.findIndex(t=>t[0]===code)===team) names.push(code);
      if (team<30) {
        names.push(location,nickname);
        if (location==='Los Angeles') names.push('LA','LA '+nickname);
        if (code==='POR') names.push('Blazers');
        if (code==='PHI') names.push('Sixers','Philadelphia Sixers');
        if (code==='GSW') names.push('GS');
      }
      const keys=names.map(normalize);
      const score=keys.includes(key)?10:keys.some(k=>k.startsWith(key))?5:0;
      if (score) choices.push({team,name,score});
    });
    return choices.sort((a,b)=>b.score-a.score);
  }
  // Resolve one slot at a time. A keyboard pick binds only that slot, so the
  // other names and all qualifiers survive even when two names are ambiguous.
  function resolve(parsed, players, teams, picks={}) {
    if (!parsed.valid) return {error:parsed.error};
    const {name,n,type,venue,opponents}=parsed;
    const clubs=teamMatches(teams,name);
    if (picks[0]?.team!=null || (!picks[0] && clubs.length)) {
      const choices=[...clubs,...find(players,name)].sort((a,b)=>b.score-a.score);
      const exact=choices.filter(c=>c.score===10);
      if (!picks[0] && (exact.length>1 || (!exact.length && choices.length>1)))
        return {index:0,label:'Team or player',choices:(exact.length?exact:choices).slice(0,6)};
      const subject=picks[0] || choices[0];
      if (subject.team!=null) return resolveTeam(parsed,players,teams,picks,subject,exact.length?exact:choices);
    }
    if (parsed.broad)
      return {error:'Start with a team for these filters.'};
    const query={n,type,venue,team:null,opponent:null,absent:null,side:null};
    if (parsed.period) query.period=parsed.period;
    if (parsed.explicit) query.explicit=true;
    const conditions=[];
    const slots=[['Player',name], ...parsed.clauses.map(c=>[c.kind==='vs'?'Opponent':'Filter player',c.term])];
    let suggestion;
    for (const [index,[label,term]] of slots.entries()) {
      const matchup=label==='Opponent';
      if (!normalize(term)) return {error:matchup?'Enter an opposing team or player.':'Enter the '+label.toLowerCase()+' name.'};
      const clubs=matchup?teamMatches(teams,term):[];
      const choices=clubs.some(c=>c.score===10) ? clubs.filter(c=>c.score===10)
        : [...clubs,...find(players,term)].sort((a,b)=>b.score-a.score);
      if (!choices.length) return {error:'No '+label.toLowerCase()+' found for “'+term+'”. Try a full name.'};
      suggestion={index,label,choices:choices.slice(0,6)};
      const choice=picks[index] || choices[0];
      if (!picks[index] && choices.length>1 && (choice.score<10 || choices[1].score===10)) return suggestion;
      if (index===0) query.id=choice.p.id;
      else if (!matchup) {
        const {kind,side}=parsed.clauses[index-1];
        conditions.push({kind,side,id:choice.p.id});
      } else if (choice.team!=null) {
        if (query.team!=null) return {error:'Choose only one opposing team.'};
        query.team=choice.team;
      } else {
        if (query.opponent) return {error:'Choose only one opposing player.'};
        query.opponent=choice.p.id;
      }
    }
    const ids=conditions.map(c=>c.id);
    if (new Set(ids).size!==ids.length || ids.includes(query.id) || ids.includes(query.opponent))
      return {error:'Use one condition per player.'};
    // Keep the original single-absence shape for saved searches and callers.
    if (conditions.length===1 && conditions[0].kind==='without' &&
        (conditions[0].side==='opponent' || !opponents.length)) {
      query.absent=conditions[0].id;
      query.side=opponents.length?'opponent':'teammate';
    } else if (conditions.length) query.conditions=conditions;
    if (query.id===query.opponent) return {error:'Choose a different opposing player.'};
    return {...suggestion,query};
  }
  function resolveTeam(parsed,players,teams,picks,subject,choices) {
    if (parsed.period) return {error:'Choose a player for quarter or half logs.'};
    const query={subject:subject.team,n:parsed.teamCount,type:parsed.teamType,venue:parsed.venue,
      team:null,opponent:null,conditions:[],mode:parsed.broad?'career':'confirmed'};
    let suggestion={index:0,label:'Team',choices};
    for (const [i,{kind,term,side}] of parsed.clauses.entries()) {
      const index=i+1, matchup=kind==='vs';
      const label=matchup?'Opponent':(side==='subject'?'Team':'Opposing')+' player';
      const clubs=matchup?teamMatches(teams,term):[];
      const options=[...clubs,...find(players,term)].sort((a,b)=>b.score-a.score);
      if (!options.length) return {error:'Enter a valid '+label.toLowerCase()+'.'};
      const choice=picks[index] || options[0];
      suggestion={index,label,choices:options.slice(0,6)};
      if (!picks[index] && options.length>1 && (choice.score<10 || options[1].score===10)) return suggestion;
      if (choice.team!=null) {
        if (query.team!=null || choice.team===query.subject) return {error:'Choose one different opposing team.'};
        query.team=choice.team;
      } else if (matchup) {
        if (query.opponent) return {error:'Choose one opposing player.'};
        query.opponent=choice.p.id;
      } else query.conditions.push({id:choice.p.id,side,kind});
    }
    const ids=query.conditions.map(c=>c.id);
    if (new Set(ids).size!==ids.length || ids.includes(query.opponent))
      return {error:'Use one condition per player.'};
    return {...suggestion,query};
  }

  // Same first 22 fields as player rows, followed by opponent points and
  // separate participant-list verification flags (subject, opponent).
  function selectTeam(games,q,people) {
    const conditions=q.conditions.slice();
    if (q.opponent) conditions.push({id:q.opponent,side:'opponent',kind:'with'});
    const tests=conditions.map(({id,side,kind})=>{
      const {played,missed}=people[id];
      const appearances=new Map(played.map(r=>[r[1],r]));
      const absences=new Map(missed);
      const opposing=side==='opponent';
      const dates=played.map(r=>r[0]);
      const first=Math.min(...dates),last=Math.max(...dates);
      return row=>{
        const [date,gid,tm,opp,home]=row;
        const target=opposing?opp:tm, player=appearances.get(gid);
        if (player && (player[0]!==date || !(
          (player[2]===tm && player[3]===opp && player[4]===home) ||
          (player[2]===opp && player[3]===tm && player[4]===1-home)))) return false;
        if (kind==='with') return player?.[2]===target;
        if (q.mode==='career') return date>=first && date<=last && row[opposing?24:23]===1 && player?.[2]!==target;
        return !player && absences.get(gid)===target;
      };
    });
    const prefixes={regular:[2],playoffs:[4],both:[2,4],playin:[5],all:[2,4,5]};
    const matches=games.filter(row=>(q.subject==null || row[2]===q.subject) && row[2]!==row[3] &&
      prefixes[q.type].includes(Math.floor(row[1]/1e7)) &&
      (!q.venue || row[4]===Number(q.venue==='home')) &&
      (q.team==null || row[3]===q.team) && tests.every(test=>test(row)));
    return q.n==null?matches:matches.slice(-q.n);
  }
  function record(rows) {
    const wins=rows.filter(row=>row[21]>0).length;
    return {rec:wins+'-'+(rows.length-wins),pct:rows.length?(wins/rows.length).toFixed(3).replace(/^0/,''):'—'};
  }
  function select(games, query, related={}) {
    // The original, unfiltered API is also used by archive regression checks.
    if (typeof query==='string') return select(games,{type:query,n:related});
    const {type,n,venue,team,opponent,absent,side}=query;
    const opposing=new Map((related.opposing||[]).map(row=>[row[1],row]));
    const played=new Set((related.played||[]).map(row=>row[1]));
    const missed=new Map(related.missed || []);
    const all=games.filter(([date,id,tm,opp,home])=>{
      const prefix=Math.floor(id/1e7);
      if (prefix!==2 && prefix!==4) return false;
      if (type!=='both' && prefix!==(type==='playoffs'?4:2)) return false;
      if (venue && home!==(venue==='home'?1:0)) return false;
      if (team!=null && team!==opp) return false;
      if (opponent) {
        const row=opposing.get(id);
        if (!row || row[0]!==date || row[2]!==opp || row[3]!==tm || tm===opp) return false;
      }
      if (absent && (played.has(id) || missed.get(id)!==(side==='opponent'?opp:tm))) return false;
      return true;
    });
    return n==null ? all : all.slice(-n);
  }
  // Row layout: YYYYMMDD, NBA game ID, team, opponent, home flag, seconds, counting stats.
  function stats([sec,pts,reb,ast,stl,blk,fgm,fga,tpm,tpa,ftm,fta,oreb,dreb,tov,pf,pm]) {
    const pct = (m,a) => a && m != null ? 100*m/a : null;
    const ts = fga == null || fta == null ? null : pct(pts, 2*(fga+0.44*fta));
    return [sec==null ? null : sec/60, pts, reb, ast, stl, blk, fgm, fga, pct(fgm,fga),
      tpm,tpa,pct(tpm,tpa),ftm,fta,pct(ftm,fta),ts,oreb,dreb,tov,pf,pm];
  }
  // undefined: missing coverage; null: verified nonappearance.
  function periodStats(side,id,period) {
    const index=side?.ids.indexOf(id);
    if (index==null || index<0) return;
    const quarters=period==='1H'?[0,1]:period==='2H'?[2,3]:[Number(period[0])-1];
    let result=null;
    for (const q of quarters) {
      const row=side.periods?.[q]?.[index];
      if (row===undefined || (row!==null && row.length!==17)) return;
      if (row===null) continue;
      result=result===null?row:result.map((v,i)=>v==null || row[i]==null?null:v+row[i]);
    }
    return result;
  }
  function periodSummary(rows) {
    const counts=Array(17).fill(0), sums=Array(17).fill(null);
    for (const row of rows) row.slice(5).forEach((v,i)=>{
      if (v!=null) { sums[i]=(sums[i]??0)+v; counts[i]++; }
    });
    const total=stats(sums), avg=total.slice();
    // Each rate needs a common sample for its numerator and denominator.
    const rates={8:[6,7],11:[8,9],14:[10,11],15:[1,7,11]};
    let field=0;
    for (let i=0;i<total.length;i++) {
      if (rates[i]) {
        const complete=rows.filter(row=>rates[i].every(j=>row[j+5]!=null));
        avg[i]=total[i]=complete.length?summarize(complete).total[i]:null;
      } else {
        if (counts[field]) avg[i]/=counts[field];
        field++;
      }
    }
    return {avg,total,partial:counts.some(n=>n<rows.length)};
  }
  function summarize(rows) {
    const sums = Array(17).fill(0);
    for (const row of rows) {
      for (let i=0; i<sums.length; i++) {
        const val = row[5+i];
        sums[i] = val == null || sums[i] == null ? null : sums[i]+val;
      }
    }
    const total = stats(sums);
    const avg = total.map((n,i) => n==null || columns[i][0].endsWith('%') ? n : n/rows.length);
    return {avg,total};
  }
  function format(n,i,average=false) {
    if (n == null || !Number.isFinite(n)) return '—';
    const decimal = average || columns[i][0].endsWith('%');
    const sign = i===20 && n>0 ? '+' : '';
    return sign + (decimal ? (Math.round((Math.abs(n)+1e-10)*10)/10 * Math.sign(n)).toFixed(1) : Math.round(n));
  }
  const date = d => Math.floor(d/100)%100+'/'+d%100+'/'+Math.floor(d/10000);
  return {periods, periodStats, periodSummary, columns, types, teamTypes, normalize, player, parse, find, resolve, select, selectTeam, record, stats, summarize, format, date};
})();
if (typeof module !== 'undefined') module.exports = Stats;
