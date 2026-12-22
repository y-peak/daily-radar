// Isolated test site only. Pass the path to a public ranking snapshot with insights.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('fs');
const [base,file] = process.argv.slice(2);
assert.equal(new URL(base).hostname,'127.0.0.1');
const d=JSON.parse(fs.readFileSync(file));
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const page=await browser.newPage({viewport:{width:360,height:800},hasTouch:true,serviceWorkers:'block'});
    page.setDefaultTimeout(4500);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/api/**',route=>route.fulfill({json:route.request().url().endsWith('/rankings')?d:{}}));
    const click=s=>page.locator(s).first().click();
    const count=()=>page.locator('.tool-card').count();
    await page.goto(base+'/#discover');
    await page.waitForSelector('.tool-card');
    const first=page.locator('.tool-card').first();
    const firstUrl=d.boards['github-weekly'][0].url;
    await page.route(firstUrl,route=>route.fulfill({body:'Mock project'}));
    await first.locator('h3').tap();
    await page.waitForURL(firstUrl);
    await page.goBack();
    await first.locator('.purpose').tap();
    assert(await first.locator('.tool-info[open]').count());
    await first.locator('.tool-toggle').tap();
    assert.equal(await first.locator('.tool-info[open]').count(),0);
    for(const kind of ['github','skills']){
      await click('[data-type='+kind+']');
      for(const period of ['daily','monthly','weekly']){
        await click('[data-period='+period+']');
        const rows=d.boards[kind+'-'+period];
        assert.equal(await count(),rows.length);
        assert.deepEqual(await page.locator('.tool-entry').evaluateAll(nodes=>nodes.map(n=>n.href)),rows.map(x=>x.url));
        assert.deepEqual(await page.locator('.tool-card h3').allTextContents(),rows.map(x=>x.name));
        assert.deepEqual(await page.locator('.purpose').allTextContents(),rows.map(x=>d.insights[x.url].summary));
      }
    }
    await page.fill('#find','视频');
    assert(await count()>0 && await count()<100);
    await page.fill('#find','hyperframes');
    await click('.tool-card summary');
    await click('.tool-card details details summary');
    assert(await page.locator('.relative-tool').count()>0);
    await click('[data-trial]');
    await click('.mark');
    await click('[data-tab=practice]');
    await page.waitForSelector('[data-untry]');
    await click('[data-untry]');
    assert.equal(await page.locator('[data-untry]').count(),0);
    await click('[data-tab=mine]');
    await page.waitForSelector('.tool-card');
    assert.equal(await count(),1);
    assert(await first.locator('.tool-entry').isVisible());
    await click('[data-tab=discover]');
    await click('[data-type=mcp]');
    assert.equal(await count(),d.mcps.length);
    assert.equal(await first.locator('.tool-entry').getAttribute('href'),d.mcps[0].url);
    assert.equal(await page.locator('[data-period]').count(),0);
    await click('[data-type=picks]');
    assert(await count()>0);
    await page.emulateMedia({colorScheme:'dark'});
    await page.setViewportSize({width:320,height:720});
    for(const kind of ['github','skills','mcp','picks']){
      await click('[data-type='+kind+']');
      await click('.tool-card summary');
      assert(!await page.evaluate(()=>[...document.querySelectorAll('.wrap,.tool-card,.tool-search')].some(x=>x.scrollWidth>x.clientWidth+1)));
    }
    await page.route('**/api/rankings',route=>route.abort());
    await page.reload();
    await page.getByText(/本机缓存/).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS 6 boards, MCP, curated picks, links, search, trials, favourites, narrow dark, offline');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
