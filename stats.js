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
  function parse(text, defaultCount=50, defaultType='regular') {
    const q = text.trim().replace(/(\d),(?=\d{3})/g,'$1');
    const amount = q.match(/\b(?:past|last|recent)\s*(\d+)\b/i) ||
      q.match(/\b(\d+)\s*(?:games?|gms?|$)/i);
    const n = amount ? Number(amount[1]) : /\b(career|all games|full career)\b/i.test(q) ? null : defaultCount;
    const type = /\b(both|combined|regular.*playoffs?|playoffs?.*regular)\b/i.test(q) ? 'both'
      : /\b(playoffs?|postseason)\b/i.test(q) ? 'playoffs' : /\bregular\b/i.test(q) ? 'regular' : defaultType;
    const name = q.replace(/['’]s\b/gi,'').replace(/\b(?:stats?|statistics|games?|gms?|logs?|gamelogs?|for|his|last|past|in|the|over|show|me|regular|seasons?|playoffs?|postseason|both|and|combined|all|full|career|most|recent|nba|\d+)\b/gi,' ').trim();
    const valid = !/(?:[.\-]\d+\s*(?:games?|$))|\b(?:last|past)\s*-\d/i.test(q)
      && (n === null || (Number.isSafeInteger(n) && n > 0));
    return {name, n, type, valid};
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
  function select(games, type, n) {
    const all = games.filter(r => type === 'both' || Math.floor(r[1]/1e7) === (type === 'playoffs' ? 4 : 2));
    return n == null ? all : all.slice(-n);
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
  return {columns, types, normalize, player, parse, find, select, stats, summarize, format, date};
})();
if (typeof module !== 'undefined') module.exports = Stats;
