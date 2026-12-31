// COURTLOG_HTML supplies offline bytes; COURTLOG_FILE opens a real file URL offline.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const packaged=process.env.COURTLOG_HTML;
const disk=process.env.COURTLOG_FILE;
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
  try{
    const page=await browser.newPage({viewport:{width:1366,height:880}});
    const errors=[];
    page.setDefaultTimeout(6500);
    page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
    if (disk) {
      await page.context().setOffline(true);
    } else if (packaged) {
      // Fulfill only the initial navigation with the exact file bytes. All external requests fail.
      await page.route('**/*',route=>route.request().isNavigationRequest()
        ? route.fulfill({path:path.resolve(packaged),contentType:'text/html; charset=utf-8'}) : route.abort());
      await page.context().setOffline(true);
    } else {
      // Freeze the snapshot and exercise the failure path without hitting the provider.
      await page.route('https://www.kaggle.com/**',route=>route.abort());
      await page.route('https://cdn.nba.com/**',route=>route.abort());
    }
    await page.goto(disk?pathToFileURL(path.resolve(disk)).href:process.env.COURTLOG_URL||'http://127.0.0.1:3000/',{timeout:30000});
    const nrows=async n=>page.waitForFunction(n=>document.querySelectorAll('#rows tr').length===n,n);
    async function search(query,n) {
      await page.fill('#input',query);
      await page.press('#input','Enter');
      await page.waitForFunction(()=>document.activeElement.id!=='input');
      await nrows(n);
    }
    await nrows(50);
    await page.waitForFunction(()=>document.querySelector('#headshot img').naturalWidth>0);
    assert.equal(await page.textContent('h1'),'Luka Dončić');
    assert.equal(await page.locator('#rows .badge').count(),100);
    assert.equal(await page.locator('#rows td').count(),50*28);
    assert.equal(await page.locator('#summary tr').count(),2);
    console.log('Initial 50 rows, photos, team logos and summaries OK');
    if (!packaged && !disk) {
      await page.waitForFunction(()=>!document.querySelector('#refreshData').disabled);
      assert.match(await page.textContent('#updateStatus'),/Saved games are still available/);
    } else {
      assert.equal(await page.evaluate(()=>navigator.onLine),false);
    }
    await search('Luka Donic stats last 25 games',25);
    assert.equal(await page.innerText('#summary tr:last-child td:nth-child(6)'),'912');
    await page.click('#range');
    await page.getByText('Last 100 games',{exact:true}).last().click();
    await nrows(100);
    await page.click('#range');
    await page.fill('#custom','157');
    await page.press('#custom','Enter');
    await nrows(157);
    await page.click('#season');
    await page.locator('#typeList').getByText('Playoffs',{exact:true}).click();
    await nrows(55);
    assert.match(await page.textContent('#notice'),/55/);
    await search('Stephen Curry stats last 100 games',100);
    await page.click('#columns [data-idx="8"]');
    const pts=await page.locator('#rows td:nth-child(9)').allTextContents();
    assert.equal(+pts[0],Math.max(...pts.map(Number)));
    const pending=page.waitForEvent('download');
    await page.click('#export');
    const csv=fs.readFileSync(await (await pending).path(),'utf8').trim().split(/\r?\n/);
    assert.equal(csv.length,103);
    assert.match(csv[1],/Stephen Curry/);
    assert.match(csv.at(-2),/Average/);
    assert.match(csv.at(-1),/Total/);
    console.log('Preset, custom, playoff, limited careers, sorting and CSV OK');
    await page.click('#right');
    await page.waitForFunction(()=>document.querySelector('#right').hidden);
    const first=await page.locator('#rows td:nth-child(3)').first().boundingBox();
    const wrap=await page.locator('#viewport').boundingBox();
    assert.ok(Math.abs(first.x-wrap.x)<1);
    await page.click('#left');
    await page.waitForFunction(()=>document.querySelector('#viewport').scrollLeft===0);
    await page.fill('#input','unknown player last 25 games');
    await page.waitForSelector('.problem');
    await page.click('#clear');
    await page.fill('#input','Nikola Jokic last 68 games');
    await page.press('#input','ArrowDown');
    await page.press('#input','Enter');
    await nrows(68);
    await page.click('#history');
    await page.locator('#recent>button').nth(1).click();
    await nrows(100);
    await search('Michael Jordan career',1072);
    await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
    await page.waitForTimeout(150);
    assert.ok((await page.locator('#sticky').boundingBox()).y>=81);
    await page.click('#toTop');
    await page.waitForFunction(()=>scrollY===0);
    console.log('Horizontal scroll, sticky name, keyboard, search history and career OK');
    await page.click('#help');
    await page.locator('#examples button').last().click();
    await nrows(30);
    await page.click('#home');await nrows(50);
    await page.setViewportSize({width:390,height:844});
    await page.click('#range');await page.fill('#custom','75');await page.press('#custom','Enter');await nrows(75);
    await search('Shai Gilgeous-Alexander last 20 games',20);
    for (const width of [320,375,390,640,641,768,970,1280,1600]) {
      await page.setViewportSize({width,height:850});
      const dimensions=await page.evaluate(()=>[document.documentElement.scrollWidth,window.innerWidth]);
      assert.equal(dimensions[0],dimensions[1]);
    }
    assert.deepEqual(errors,[]);
    console.log('Mobile and desktop layout checks OK');
    await page.setViewportSize({width:1366,height:880});
    await page.evaluate(()=>{historyItems=[{id:201939,n:10,type:'regular'}]});
    await page.click('#history');
    await page.locator('#recent>button').first().click();
    await nrows(10);
    assert.equal(await page.innerText('h1'),'Stephen Curry');
    // Delay the first request until a different player's search has completed.
    await page.evaluate(()=>{
      const games=Archive.games;
      Archive.games=async id=>{
        if (id===203507) await new Promise(resolve=>window.finishSlowSearch=resolve);
        return games(id);
      };
      window.restoreGames=()=>{Archive.games=games};
    });
    await page.fill('#input','Giannis last 5 home games');
    await page.press('#input','Enter');
    await page.waitForFunction(()=>!!window.finishSlowSearch);
    await search('Nikola Jokic last 17 road games',17);
    await page.evaluate(()=>{window.restoreGames();window.finishSlowSearch()});
    await page.waitForTimeout(200);
    assert.equal(await page.innerText('h1'),'Nikola Jokić');
    await search('Luka Donic stats last 25 games vs. Stephen Curry',24);
    assert.match(await page.innerText('#season'),/Regular \+ playoffs/);
    assert.match(await page.innerText('#notice'),/24 of 25/);
    assert.equal(await page.innerText('#summary tr:last-child td:nth-child(6)'),'782');
    const chooseSeason=async(name,n)=>{
      await page.click('#season');
      await page.locator('#typeList').getByText(name,{exact:true}).click();
      await nrows(n);
    };
    await chooseSeason('Regular season',19);
    await page.click('#range');
    await page.fill('#custom','13');
    await page.press('#custom','Enter');
    await nrows(13);
    assert.match(await page.inputValue('#input'),/regular season.*13 games vs Stephen Curry/);
    await chooseSeason('Playoffs',5);
    await page.click('#range');
    await page.locator('#ranges').getByText('Career',{exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#input').value.includes('career'));
    assert.equal(await page.innerText('#season'),'Playoffs');
    await page.fill('#input','Luka vs Curry last 25 games at home');
    await page.press('#input','Enter');
    await page.locator('#suggestions').getByText('Stephen Curry',{exact:true}).waitFor();
    await page.press('#input','ArrowDown');
    await page.press('#input','Enter');
    await nrows(12);
    assert.equal(await page.locator('#filters button').count(),3);
    await page.getByRole('button',{name:'Remove At home'}).click();
    await nrows(24);
    await page.fill('#input','Luka vs LA last 25 games');
    await page.press('#input','Enter');
    await page.locator('#suggestions').getByText('Los Angeles Lakers',{exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#filters').textContent.includes('Lakers'));
    await search('Luka last 25 games vs Warriors without Stephen Curry',7);
    assert.match(await page.innerText('#notice'),/Confirmed absences only/);
    const gameLinks=()=>page.locator('#rows td:nth-child(4) a').evaluateAll(links=>links.map(a=>a.href).sort());
    const before=await gameLinks();
    assert.ok(before.some(link=>link.includes('0022500866')));
    await page.click('#columns [data-idx="8"]');
    assert.deepEqual(await gameLinks(),before);
    const filtered=page.waitForEvent('download');
    await page.click('#export');
    const download=await filtered;
    assert.match(download.suggestedFilename(),/warriors-withoutstephencurry/);
    const lines=fs.readFileSync(await download.path(),'utf8').trim().split(/\r?\n/);
    assert.equal(lines.length,10);
    const points=await page.locator('#rows td:nth-child(9)').allTextContents();
    assert.deepEqual(lines.slice(1,-2).map(line=>line.split(',')[7]),points.map(p=>'"'+p+'"'));
    assert.match(lines.at(-2),/"Average".*"25.7","8.4","8.4"/);
    assert.match(lines.at(-1),/"Total".*"180","59","59"/);
    await page.getByText('Clear filters',{exact:true}).click();
    await nrows(25);
    assert.ok(await page.isHidden('#filters'));
    await page.click('#history');
    await page.locator('#recent>button').nth(1).click();
    await nrows(7);
    assert.deepEqual(await gameLinks(),before);
    await search('LeBron James vs Michael Jordan career',0);
    assert.equal(await page.locator('#summary tr').count(),0);
    assert.ok(await page.isDisabled('#export'));
    assert.match(await page.innerText('#notice'),/No matching games/);
    await search('Stephen Curry last 25 games vs Lakers without Luka Doncic',1);
    assert.match(await page.innerText('#rows'),/2\/6\/2025/);
    await page.setViewportSize({width:320,height:750});
    await search('Luka last 25 games at home vs Warriors without Stephen Curry',3);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    await page.evaluate(()=>{document.querySelector('#viewport').scrollLeft=650});
    await page.waitForFunction(()=>document.querySelector('#columns').scrollLeft===650);
    const pinned=await page.locator('#rows td:nth-child(3)').first().boundingBox();
    assert.ok(Math.abs(pinned.x-(await page.locator('#viewport').boundingBox()).x)<1);
    await search('Luka last 25 games without Austin Reaves',25);
    assert.equal(await page.innerText('#summary tr:last-child td:nth-child(6)'),'809');
    await search('Stephen Curry last 25 games without Draymond Green',25);
    assert.equal(await page.innerText('#summary tr:last-child td:nth-child(6)'),'588');
    await search('Luka Doncic stats last 50 games',50);
    assert.ok(await page.isHidden('#filters'));
    assert.equal(await page.innerText('#season'),'Regular season');
    assert.deepEqual(errors,[]);
    console.log('Matchups, absences, typed and suggested queries, controls, history, empty logs, filtered CSV and mobile sticky name OK');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
