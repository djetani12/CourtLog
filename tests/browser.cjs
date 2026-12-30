// Set COURTLOG_HTML to the packaged file to test offline, or use the local web server.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const path=require('node:path');
const packaged=process.env.COURTLOG_HTML;
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
  try{
    const page=await browser.newPage({viewport:{width:1366,height:880}});
    const errors=[];
    page.setDefaultTimeout(6500);
    page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
    if (packaged) {
      // Fulfill only the initial navigation with the exact file bytes. All external requests fail.
      await page.route('**/*',route=>route.request().isNavigationRequest()
        ? route.fulfill({path:path.resolve(packaged),contentType:'text/html; charset=utf-8'}) : route.abort());
      await page.context().setOffline(true);
    }
    await page.goto(process.env.COURTLOG_URL||'http://127.0.0.1:3000/',{timeout:30000});
    const nrows=async n=>page.waitForFunction(n=>document.querySelectorAll('#rows tr').length===n,n);
    async function search(query,n) {
      await page.fill('#input',query);
      await page.press('#input','Enter');
      await nrows(n);
    }
    await nrows(50);
    await page.waitForFunction(()=>document.querySelector('#headshot img').naturalWidth>0);
    assert.equal(await page.textContent('h1'),'Luka Dončić');
    assert.equal(await page.locator('#rows .badge').count(),100);
    assert.equal(await page.locator('#rows td').count(),50*28);
    assert.equal(await page.locator('#summary tr').count(),2);
    console.log('Initial 50 rows, photos, team logos and summaries OK');
    if (!packaged) {
      await page.waitForFunction(()=>!document.querySelector('#refreshData').disabled,{timeout:35000});
      console.log('Network update:',await page.textContent('#updateStatus'));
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
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
