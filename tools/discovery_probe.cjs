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
    const dialog=page.locator('.tool-report');
    const back=async()=>{await click('[data-back]');await dialog.waitFor({state:'hidden'})};
    await first.locator('strong').tap();
    await dialog.waitFor();
    assert.equal(await dialog.locator('.report-sources a').first().getAttribute('href'),firstUrl);
    if(d.insights[firstUrl].deep)assert((await dialog.locator('section').count())>=7);
    const high=d.insights[firstUrl].deep?.thinking==='high';
    assert.equal(await dialog.locator('.report-lead').getByText(/深度思考/).count(),high?1:0);
    assert.equal(await dialog.getByText('什么时候值得用',{exact:true}).count(),high?1:0);
    assert.equal(page.url(),base+'/#discover');
    await page.goBack();
    await dialog.waitFor({state:'hidden'});
    await first.locator('.purpose').tap();
    await back();
    for(const kind of ['github','skills']){
      await click('[data-type='+kind+']');
      for(const period of ['daily','monthly','weekly']){
        await click('[data-period='+period+']');
        const rows=d.boards[kind+'-'+period];
        assert.equal(await count(),Math.min(20,rows.length));
        while(await page.locator('[data-load]').count())await click('[data-load]');
        assert.equal(await count(),rows.length);
        assert.deepEqual(await page.locator('.tool-card .tool-entry strong').allTextContents(),rows.map(x=>x.name));
        assert.deepEqual(await page.locator('.purpose').allTextContents(),rows.map(x=>d.insights[x.url].summary));
      }
    }
    await page.fill('#find','视频');
    assert(await count()>0 && await count()<100);
    await page.fill('#find','hyperframes');
    await click('.tool-card .tool-entry');
    assert(await page.locator('.relative-tool').count()>0);
    await click('[data-add]');
    await page.locator('[data-add][aria-pressed=true]').waitFor();
    await back();
    assert.equal(await page.inputValue('#find'),'hyperframes');
    assert.equal(await page.locator('[data-tab=practice]').count(),0);
    assert.equal(await first.locator('.mark').getAttribute('aria-pressed'),'true');
    await page.evaluate(()=>localStorage.setItem('peak.trials.v1',JSON.stringify({old:{name:'旧工具',url:'https://github.com/example/demo',task:'历史记录'}})));
    await page.reload();await page.waitForSelector('.tool-card');await page.goto(base+'/#notes');
    await page.waitForSelector('[data-untry]');
    await click('[data-untry]');
    assert.equal(await page.locator('[data-untry]').count(),0);
    await click('[data-tab=mine]');
    await page.waitForSelector('.tool-card');
    assert.equal(await count(),1);
    assert(await first.locator('.tool-entry').isVisible());
    await click('[data-tab=discover]');
    assert.equal(await page.inputValue('#find'),'hyperframes');
    await page.fill('#find','');
    await click('[data-type=skills]');
    await click('[data-period=monthly]');
    await click('[data-load]');
    await page.evaluate(()=>window.scrollTo(0,900));
    await page.waitForTimeout(230);
    await click('[data-tab=mine]');
    await click('[data-tab=discover]');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('[data-type=skills]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('[data-period=monthly]').getAttribute('aria-pressed'),'true');
    assert.equal(await count(),40);
    assert(Math.abs(await page.evaluate(()=>scrollY)-900)<25);
    await click('[data-type=mcp]');
    assert.equal(await count(),d.mcps.length);
    await click('.tool-entry');
    assert.equal(await dialog.locator('.report-sources a').first().getAttribute('href'),d.mcps[0].url);
    await back();
    assert.equal(await page.locator('[data-period]').count(),0);
    await click('[data-type=picks]');
    assert(await count()>0);
    await page.emulateMedia({colorScheme:'dark'});
    await page.setViewportSize({width:320,height:720});
    for(const kind of ['github','skills','mcp','picks']){
      await click('[data-type='+kind+']');
      await click('.tool-card .tool-entry');
      assert(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
      await back();
      assert(!await page.evaluate(()=>[...document.querySelectorAll('.wrap,.tool-card,.tool-search')].some(x=>x.scrollWidth>x.clientWidth+1)));
    }
    await page.route('**/api/rankings',route=>route.abort());
    await page.reload();
    await page.getByText(/本机缓存/).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS 6 boards, MCP, curated picks, links, search, trials, favourites, narrow dark, offline');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
