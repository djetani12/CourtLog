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
  function parse(text) {
    const q = text.trim().replace(/(\d),(?=\d{3}\b)/g,'$1');
    const invalid = error => ({valid:false,error});
    const counts = q.match(/(?<![\p{L}\d])[-+]?(?:\d*\.)?\d+(?![\p{L}\d])/gu) || [];
    const career = /\b(career|all games)\b/i.test(q);
    const n = counts.length ? Number(counts[0]) : career ? null : 50;
    if (counts.length>1 || (career && counts.length)) return invalid('Choose one game count or Career.');
    if (counts.length && (!/^\d+$/.test(counts[0]) || !Number.isSafeInteger(n) || n<1))
      return invalid('Enter a whole number of games greater than zero.');
    const home = /\bhome\b/i.test(q), road = /\b(road|away)\b/i.test(q);
    if (home && road) return invalid('Choose home or road, not both.');
    const regular = /\bregular\b/i.test(q), playoffs = /\b(playoffs?|postseason)\b/i.test(q);
    const clean = q.replace(/['’]s\b/gi,'')
      .replace(/\b(?:at\s+)?home\b|\b(?:on\s+(?:the\s+)?)?(?:road|away)\b/gi,' ')
      .replace(/\bthe\s+(?=(?:last|past|most recent|regular|playoffs?)\b)/gi,' ')
      .replace(/\b(?:regular(?:[- ]season)?|playoffs?)\s*(?:and|\+|&|\/)\s*(?:regular|playoffs?)\b/gi,' ')
      .replace(/(?<![\p{L}\d])(?:stats?|statistics|games?\s*logs?|games?|gms?|for|his|last|past|in|over|show|me|regular|seasons?|playoffs?|postseason|both|combined|all|full|career|most|recent|nba|\d+)(?![\p{L}\d])/giu,' ');
    const parts = clean.split(/\b(vs|versus|against|without)\b\.?\s*(?:the\s+)?/i);
    const name = parts.shift().trim(), opponents = [];
    let without = null;
    while (parts.length) {
      const keyword = parts.shift().toLowerCase(), term = parts.shift().trim();
      if (keyword==='without') {
        if (without!==null) return invalid('Choose one absent player.');
        without=term;
      } else opponents.push(term);
    }
    let type=opponents.length?'both':'regular';
    if (regular) type='regular';
    if (playoffs) type='playoffs';
    if ((regular && playoffs) || /\b(both|combined)\b/i.test(q)) type='both';
    return {valid:true,name,n,type,venue:home?'home':road?'road':null,opponents,without};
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
    const {name,n,type,venue,opponents,without}=parsed;
    const query={n,type,venue,team:null,opponent:null,absent:null,side:null};
    const slots=[['Player',name], ...opponents.map(term=>['Opponent',term])];
    if (without!==null) slots.push(['Absent player',without]);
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
        query.absent=choice.p.id;
        query.side=opponents.length?'opponent':'teammate';
      } else if (choice.team!=null) {
        if (query.team!=null) return {error:'Choose only one opposing team.'};
        query.team=choice.team;
      } else {
        if (query.opponent) return {error:'Choose only one opposing player.'};
        query.opponent=choice.p.id;
      }
    }
    if (query.id===query.opponent || query.id===query.absent)
      return {error:'Choose someone other than the player whose log you want.'};
    if (query.absent && query.absent===query.opponent)
      return {error:'The same opponent cannot both play and be absent.'};
    return {...suggestion,query};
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
  return {columns, types, normalize, player, parse, find, resolve, select, stats, summarize, format, date};
})();
if (typeof module !== 'undefined') module.exports = Stats;
