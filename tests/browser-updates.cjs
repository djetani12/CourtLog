// Deterministic application and IndexedDB tests; no public provider access.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fixture=require('./sync-fixture.cjs');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const url=pathToFileURL(resolve(process.env.COURTLOG_FILE||'CourtLog.html')).href;
const f=fixture();
const target=url+'#game/00'+f.id;
async function prepare(context,href,denied=false) {
  const page=await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-31T05:35Z'));
  if (denied) await page.addInitScript(()=>Object.defineProperty(window,'indexedDB',{get(){throw Error('denied');}}));
  await page.goto(href);
  await page.waitForFunction(()=>!document.getElementById('input').disabled);
  await page.evaluate(f=>{
    const refresh=Updates.refresh;
    window.checks=0;
    window.f=f;
    window.phase='full';
    Updates.refresh=async opts=>{
      checks++;
      await new Promise(resolve=>setTimeout(resolve,150));
      return refresh({...opts,download:async()=>[],table:async(name,year,params)=>{
        if (phase==='failure') throw Error('fixture outage');
        if (name==='plays') return phase==='full'?{[f.id]:Periods.replay(params.games[f.id],f.events)}:{};
        return [f[name]||[]].flat();
      }});
    };
  },f);
  return page;
}
const idle=page=>page.waitForFunction(()=>Archive.status().attempt && !updating);
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
  try {
    const context=await browser.newContext({offline:true});
    await context.route('https://**',route=>route.abort());
    const a=await prepare(context,url), b=await prepare(context,target);
    for (const page of [a,b]) await page.evaluate(()=>window.phase='partial');
    await a.fill('#input','Atlanta Hawks record last 25 games');
    await a.press('#input','Enter');
    await a.waitForSelector('#rows tr');
    await a.click('#columns th:nth-child(4) button');
    await a.evaluate(()=>{document.querySelector('#viewport').scrollLeft=250;window.scrollTo(0,180);});
    const view=()=>a.evaluate(()=>[localStorage.getItem('courtlog-searches'),scrollY,
      document.querySelector('#viewport').scrollLeft,document.querySelector('#columns th:nth-child(4)').getAttribute('aria-sort')]);
    const before=await view();
    await context.setOffline(false);
    await Promise.all([idle(a),idle(b)]);
    await b.waitForSelector('.game-score');
    assert.equal(await a.evaluate(()=>checks)+await b.evaluate(()=>checks),1);
    await a.waitForSelector('#rows a[href="#game/0022609001"]');
    assert.deepEqual(await view(),before);
    assert.match(await b.innerText('.game-date'),/Final/);
    assert.match(await b.textContent('#pendingGames'),/individual quarters/);
    assert.match(await a.textContent('#freshness'),/Team resultsDec 30, 2026/);
    await b.click('.game-tabs button:last-child');
    await b.click('#game .periods button:nth-child(2)');
    assert.match(await b.innerText('.boxes'),/unavailable/);
    await a.evaluate(()=>window.phase='full');
    const center=await prepare(context,url+'#data/0022609001');
    await center.waitForSelector('#gapList article');
    await center.evaluate(()=>{
      const repair=Updates.repair;
      window.outage=true;
      Updates.repair=(game,opts)=>repair(game,{...opts,json:async()=>null,
        table:async name=>{
          if (outage) throw Error('Target fixture outage');
          return name==='plays'?{[game.id]:Periods.replay(game,f.events)}:[];
        }});
    });
    const targetButton='[data-retry="22609001"]';
    await center.click(targetButton);
    await idle(center);
    await center.waitForFunction(()=>!Center.scanning);
    assert.match(await center.innerText('#gapList'),/Target fixture outage/);
    assert.match(await b.innerText('.boxes'),/unavailable/);
    await center.evaluate(()=>window.outage=false);
    await center.click(targetButton);
    await idle(center);
    await center.waitForFunction(()=>!Center.scanning);
    assert.match(await center.innerText('#gapList'),/Complete and verified/);
    assert.match(await center.innerText('#attemptLog'),/1 improved/);
    await center.click('#retryData');
    await idle(center);
    await a.waitForFunction(()=>Archive.status().periods===20261230);
    assert.match(await center.innerText('#attemptLog'),/retry/);
    await b.waitForSelector('.boxes table[aria-label="Starters"],.boxes .game-scroll[aria-label="Starters"]');
    assert.equal(await b.innerText('#game .periods button[aria-pressed=true]'),'1Q');
    assert.match(await a.textContent('#freshness'),/Individual periodsDec 30, 2026/);
    assert.deepEqual(await view(),before);
    const inspect=()=>a.evaluate(async()=>{
      const q={type:'all',n:1,conditions:[]};
      const log=(await Archive.playerSelection({...q,id:9000001,period:'1H'})).selected[0];
      const team=(await Archive.teamSelection({...q,subject:0,mode:'confirmed',
        conditions:[{id:9000020,kind:'without',side:'subject'}]})).selected[0];
      return [Archive.players.find(p=>p.id===9000001).name,log[6],team[1],team[21],team[22],team[23],
        (await Archive.games(9000001)).length];
    });
    assert.deepEqual(await inspect(),['Test Player9000001',4,f.id,-1,9,1,1]);
    await a.evaluate(()=>window.phase='failure');
    await a.evaluate(()=>update('manual'));
    await idle(a);
    assert.match(await a.textContent('#updateStatus'),/fixture outage/);
    assert.deepEqual(await inspect(),['Test Player9000001',4,f.id,-1,9,1,1]);
    await context.setOffline(true);
    await center.close();
    await b.close();
    await a.reload();
    await a.waitForSelector('#homepage');
    assert.deepEqual(await inspect(),['Test Player9000001',4,f.id,-1,9,1,1]);
    assert.match(await a.textContent('#updateStatus'),/Offline/);
    assert.ok(await a.evaluate(()=>Archive.status().history.some(e=>e.mode==='Game 0022609001' && e.repaired===1)));
    // A cache written at the same through date by the previous HTML must
    // not mask the restored player or delete unrelated synced games.
    await a.evaluate(async()=>{
      const g=await Archive.game(22600142), s=g.sides[1], j=s.ids.indexOf(1641724);
      g.snapshot=20261229;
      s.ids.splice(j,1);s.full.splice(j,1);s.out[1641724]='DNP';s.complete=0;
      g.sides[0].full[0][0]=0;
      const db=await new Promise(resolve=>{
        const r=indexedDB.open('courtlog');r.onsuccess=()=>resolve(r.result);
      });
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('updates','readwrite');
        tx.objectStore('updates').put(g,'game:2:'+g.id);
        tx.oncomplete=resolve;tx.onabort=reject;
      });
      db.close();
    });
    await a.reload();
    await a.waitForSelector('#homepage');
    assert.ok(await a.evaluate(async()=>{
      const g=await Archive.game(22600142);
      return g.sides[0].full[0][0]>0 && g.sides[1].ids.includes(1641724) && !g.sides[1].out[1641724];
    }));
    assert.deepEqual(await inspect(),['Test Player9000001',4,f.id,-1,9,1,1]);
    await context.close();
    for (const denied of [true,false]) {
      const restricted=await browser.newContext({offline:true});
      await restricted.route('https://**',r=>r.abort());
      const p=await prepare(restricted,target,denied);
      if (!denied) await p.evaluate(()=>{
        const put=IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put=function(...args) {
          const result=put.apply(this,args);
          this.transaction.abort();
          return result;
        };
      });
      await restricted.setOffline(false);
      await idle(p);
      await p.waitForSelector('.game-score');
      assert.match(await p.textContent('#updateStatus'),/Memory only/);
      assert.equal(await p.evaluate(async()=>Boolean((await Archive.game(f.id)).sides[0].periods)),true);
      await restricted.setOffline(true);
      await p.reload();
      await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Game not found'));
      await restricted.close();
    }
    console.log('Cross-tab lock, same-date refresh, direct route, scroll/sort/history, delayed splits, offline IDB, denied storage and rollback OK');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
