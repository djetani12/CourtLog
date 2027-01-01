// Opt-in only. No personal browser profile, private searches or canned results.
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const {resolve,join}=require('node:path');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const assert=require('node:assert/strict');
const url=pathToFileURL(resolve(process.env.COURTLOG_FILE||'CourtLog.html')).href;
const id=22600476, pid=1642865;
(async()=>{
  const profile=mkdtempSync(join(tmpdir(),'courtlog-live-'));
  const launch=()=>chromium.launchPersistentContext(profile,{executablePath:process.env.CHROME_BIN,offline:true});
  let context=await launch();
  try {
    await context.setOffline(true);
    const page=await context.newPage();
    page.on('pageerror',console.error);
    page.on('console',msg=>{if(msg.type()==='error') console.log(msg.text().slice(0,160));});
    page.on('response',r=>{if(r.url().startsWith('https:'))console.log(r.status(),r.url().split('?')[0].split('/').at(-1));});
    const gameURL=url+'#game/'+String(id).padStart(10,'0');
    await page.goto(url);
    await page.waitForSelector('#homepage');
    // Seed one old-format appearance with no team score or period evidence.
    await page.evaluate(async ({id,pid})=>{
      const db=await new Promise(resolve=>{
        const req=indexedDB.open('courtlog',1);
        req.onsuccess=()=>resolve(req.result);
      });
      const tx=db.transaction('updates','readwrite');
      tx.objectStore('updates').put({through:20261230,names:{[pid]:'Yaxel Lendeborg'},
        logs:{[pid]:[[20261230,id,7,8,1,2134,19,7,2,2,2,6,11,1,5,6,9,0,7,5,5,9]]}},20261229);
      await new Promise(resolve=>tx.oncomplete=resolve);
      db.close();
    },{id,pid});
    await page.goto(gameURL);
    await page.reload();
    await page.waitForSelector('.game-score');
    assert.match(await page.innerText('.game-date'),/Final unavailable/);
    await context.setOffline(false);
    await page.waitForFunction(()=>Archive.status().attempt && !updating,null,{timeout:180000});
    console.log(await page.textContent('#updateStatus'),await page.textContent('#pendingGames summary'));
    const verifyDecember=async tab=>{
      const checks=await tab.evaluate(async()=>Promise.all([22600446,22600451,22600475,22600476].map(async id=>{
        const g=await Archive.game(id);
        return [id,g.sides.map(s=>s.record),g.sides.map(s=>s.periods?.map(q=>q.reduce((n,r)=>n+(r?.[1]||0),0))),
          Updates.missing(g)];
      })));
      console.log(JSON.stringify(checks));
      assert.deepEqual(checks[0][2],[[31,25,32,31],[27,33,19,23]]);
      assert.deepEqual(checks[1][2],[[39,36,22,25],[26,34,33,24]]);
      assert.deepEqual(checks[2][1],['17-16','9-25']);
      assert.deepEqual(checks[3][1],['22-11','17-17']);
    };
    await verifyDecember(page);
    const recent=async tab=>tab.evaluate(async()=>{
      const games=[];
      for (let id=22600471;id<=22600485;id++) {
        const g=await Archive.game(id);
        if (!g) continue;
        const rows=g.sides.flatMap(s=>s.periods?.flat()||[]).filter(Boolean);
        games.push({id,teams:g.sides.map(s=>Archive.teams[s.team][0]),score:g.sides.map(s=>s.pts),
          players:g.sides.map(s=>s.ids.length),boxes:g.sides.every(s=>s.complete),rotation:g.rotation,
          inactive:g.sides.map(s=>Object.values(s.out).filter(x=>x==='Inactive').length),
          gaps:Updates.missing(g),unknown:rows.length?rows.filter(r=>r[16]==null).length:null,
          sums:g.sides.every((s,h)=>s.periods?.every((q,i)=>q.filter(Boolean).reduce((n,r)=>n+r[16],0)===
            5*(g.lines[h][i]-g.lines[1-h][i])) && s.full.every((r,j)=>
              s.periods.reduce((n,q)=>n+(q[j]?.[16]??0),0)===r[16]))});
      }
      return games;
    });
    const initial=await recent(page);
    console.table(initial.map(g=>[g.id,g.teams.join('@'),g.score.join('-'),g.players.join('+'),g.boxes,
      g.rotation,g.inactive.join('+'),g.unknown,g.gaps.join(', ')]));
    console.log('Latest seen',await page.evaluate(()=>Archive.status().coverage));
    for (let id=22600471;id<=22600476;id++) {
      const g=initial.find(x=>x.id===id);
      assert.ok(g?.boxes && g.sums && !g.unknown && g.inactive.every(n=>n>0) && !g.gaps.length,JSON.stringify(g));
    }
    const nextDay=await fetch('https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261231',
      {signal:AbortSignal.timeout(15000)}).then(r=>r.json());
    const aliases={SA:'SAS',NO:'NOP',NY:'NYK',PHO:'PHX'};
    for (const event of nextDay.events.filter(e=>e.status.type.completed)) {
      const pair=['away','home'].map(side=>event.competitions[0].competitors.find(t=>t.homeAway===side));
      const teams=pair.map(t=>aliases[t.team.abbreviation]||t.team.abbreviation);
      const game=initial.find(x=>x.id>22600476 && x.teams.join()===teams.join());
      assert.deepEqual(game?.score,pair.map(t=>Number(t.score)),teams.join('@'));
    }
    const summary=()=>page.evaluate(async ({id,pid})=>{
      const g=await Archive.game(id);
      const logs=[];
      for (const period of [undefined,'1Q','2H']) {
        const {selected}=await Archive.playerSelection({id:pid,n:50,type:period?'all':'regular',period,conditions:[]});
        logs.push([selected.length,selected.filter(r=>r[1]===id)]);
      }
      const teams=[];
      for (const subject of [8,7]) {
        const {selected}=await Archive.teamSelection({subject,type:'all',n:25,conditions:[]});
        teams.push([Stats.record(selected).rec,selected.filter(r=>r[1]===id).map(r=>[r[6],r[22]])]);
      }
      return {logs,teams,lines:g.lines,starters:g.sides.map(s=>s.starts.length),players:g.sides.map(s=>s.ids.length),
        missing:Updates.missing(g),tv:g.tv,errors:Archive.status().errors};
    },{id,pid});
    const result=await summary();
    console.log(JSON.stringify(result));
    // Independent provider, known ESPN event ID. No final score in this test.
    const res=await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=401910225',
      {signal:AbortSignal.timeout(15000)});
    const espn=await res.json();
    const c=espn.header.competitions[0];
    assert.ok(c.status.type.completed);
    const pair=['away','home'].map(side=>c.competitors.find(t=>t.homeAway===side));
    assert.deepEqual(pair.map(t=>t.team.abbreviation),['HOU','GS']);
    const points=pair.map(t=>Number(t.score));
    assert.deepEqual(result.teams.map(t=>t[1]),[[points],[[...points].reverse()]]);
    assert.deepEqual(result.lines,pair.map(t=>t.linescores.map(q=>Number(q.displayValue))));
    assert.deepEqual(result.starters,[5,5]);
    assert.ok(result.players.every(n=>n>5));
    const shots=espn.plays.filter(p=>p.scoringPlay && p.text.startsWith('Yaxel Lendeborg makes'));
    const pts=(a,b)=>shots.filter(p=>p.period.number>=a && p.period.number<=b).reduce((n,p)=>n+p.scoreValue,0);
    assert.deepEqual(result.logs.map(([,r])=>r.map(x=>x[6])),[[pts(1,10)],[pts(1,1)],[pts(3,4)]]);
    const scoreboard=await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261230',
      {signal:AbortSignal.timeout(15000)}).then(r=>r.json());
    const other=scoreboard.events.find(e=>e.id==='401910224').competitions[0];
    assert.ok(other.status.type.completed);
    const second=await page.evaluate(async()=>{
      const g=await Archive.game(22600475);
      return g.sides.map(s=>[Archive.teams[s.team][0],s.pts,s.periods?.length]);
    });
    assert.deepEqual(second,['away','home'].map((side,i)=>{
      const t=other.competitors.find(x=>x.homeAway===side);
      assert.equal(t.team.abbreviation,['NY','UTAH'][i]);
      return [['NYK','UTA'][i],Number(t.score),t.linescores.length];
    }));
    console.log('Second public game',second);
    await page.click('#dataLink');
    await page.click('#retryData');
    await page.waitForFunction(()=>!updating,null,{timeout:180000});
    assert.deepEqual(await summary(),result);
    await context.setOffline(true);
    assert.deepEqual(result.logs.map(([,r])=>r[0][21]),[9,5,1]);
    const old=await page.evaluate(()=>localStorage.getItem('courtlog-searches'));
    await context.close();
    context=await launch();
    const reopened=await context.newPage();
    await reopened.goto(gameURL);
    await reopened.reload();
    await reopened.waitForSelector('.game-score');
    await verifyDecember(reopened);
    assert.deepEqual(await reopened.evaluate(async({id,pid})=>{
      const g=await Archive.game(id);
      const out=Number(Object.keys(g.sides[0].out).find(p=>g.sides[0].out[p]==='Inactive'));
      const q={n:50,type:'all',conditions:[{kind:'without',side:'opponent',id:out}],mode:'confirmed'};
      const player=await Archive.playerSelection({...q,id:pid,period:'2Q'});
      const team=await Archive.teamSelection({...q,subject:7});
      return [player.selected.find(r=>r[1]===id)?.[21],team.selected.some(r=>r[1]===id)];
    },{id,pid}),[3,true]);
    assert.deepEqual(await recent(reopened),initial);
    assert.deepEqual(await reopened.locator('.game-score small').allTextContents(),['22-11','17-17']);
    assert.equal(await reopened.evaluate(()=>localStorage.getItem('courtlog-searches')),old);
    assert.equal(await reopened.locator('.performers b').count(),4);
    await reopened.locator('.game-tabs button').last().click();
    await reopened.locator('#game .periods button').nth(1).click();
    assert.match(await reopened.innerText('.boxes'),/Lendeborg/);
    assert.ok(await reopened.evaluate(async id=>(await Archive.game(id)).sides.every(s=>s.complete && s.periods),id));
    for (const [i,query] of ['Yaxel Lendeborg stats last 50 games','Yaxel Lendeborg 1Q stats last 50 games',
      'Yaxel Lendeborg second half stats last 50 games','Houston Rockets record last 25 games',
      'Golden State Warriors record last 25 games'].entries()) {
      await reopened.fill('#input',query);
      await reopened.press('#input','Enter');
      await reopened.waitForFunction(()=>!pending && document.activeElement.id!=='input' && !document.getElementById('results').hidden);
      const match=reopened.locator('#rows tr').filter({has:reopened.locator('a[href="#game/0022600476"]')});
      assert.equal(await match.count(),1);
      if (i<3) assert.equal(await match.locator('td').nth(8).innerText(),String(result.logs[i][1][0][6]));
      else assert.ok((await reopened.innerText('#player')).includes(result.teams[i-3][0]));
      if (i===1 || i===2) {
        const [csv]=await Promise.all([reopened.waitForEvent('download'),reopened.click('#export')]);
        const lines=require('node:fs').readFileSync(await csv.path(),'utf8').trim().split(/\r?\n/);
        assert.ok(lines.find(x=>x.includes('12/30/2026')).endsWith(i===1?'"+5"':'"+1"'));
        const margins=lines.slice(1,-2).map(x=>x.split('"').at(-2)).filter(x=>x!=='—').map(Number);
        const sum=margins.reduce((a,b)=>a+b,0);
        assert.equal(Number(lines.at(-1).split('"').at(-2)),sum);
        assert.ok(Math.abs(Number(lines.at(-2).split('"').at(-2))-sum/margins.length)<=0.051);
      }
      console.log(query,await match.innerText());
    }
    console.log('Verified live final, scoring, reciprocal rows, repeat sync and all five UI searches after offline browser restart');
  } finally {
    await context.close();
    rmSync(profile,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
