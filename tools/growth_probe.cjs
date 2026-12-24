// 在隔离构建上运行。node tools/growth_probe.cjs http://127.0.0.1:18191
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const url = process.argv[2];
assert.equal(new URL(url).hostname, '127.0.0.1');
(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage({viewport:{width:360,height:800},serviceWorkers:'block'});
    const errors = [];
    page.setDefaultTimeout(4000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/api/**', route=>route.fulfill({status:503,body:'{}'}));
    await page.clock.setFixedTime(new Date('2026-12-20T19:59:00+08:00'));
    await page.goto(url);
    const el = selector=>page.locator(selector).first();
    const click = selector=>el(selector).click();
    assert.equal(await el('#plans-btn').isVisible(),false);
    const old = {'peak.saved':{},'peak.funds':[],'peak.note.ai-agent.ch02':'旧笔记',
      'radar.reading.v1':{'ai-agent':{title:'Agent',last:'ch02',at:12,lastTitle:'上下文工程'}}};
    await page.evaluate(entries=>{
      for(const [k,v] of Object.entries(entries))localStorage.setItem(k,JSON.stringify(v));
    },old);
    await page.reload();
    await el('a[href="/reader/ai-agent/ch02.html"]').waitFor();
    await el('[data-note]').fill('保留这个想法');
    await click('.cta');
    await click('.topics a');
    await page.waitForSelector('.picks .volume');
    assert.equal(await page.locator('.picks .volume').count(),3);
    const heading = ()=>el('.picks .volume .volume-text strong').innerText();
    const first = await heading();
    await click('[data-growth=batch]');
    assert.notEqual(await heading(),first);
    const removed = await heading();
    await click('[data-growth=hide]');
    assert.notEqual(await heading(),removed);
    await click('[data-growth=later]');
    await click('[data-growth=pick]');
    await page.waitForURL('**/#choose');
    await click('.topics a');
    await click('[data-growth=pick]');
    await page.waitForURL('**/#choose');
    await el('[data-status]').selectOption('读完');
    await click('#peak-nav [data-tab=today]');
    assert.equal(await el('.goal strong').innerText(),'1');
    assert.equal(await el('[data-note]').inputValue(),'保留这个想法');
    await page.clock.setFixedTime(new Date('2026-12-20T20:00:00+08:00'));
    await page.reload();
    await page.getByText('这周想读点什么？').waitFor();
    await click('.cta');
    await click('[data-growth=skip]');
    await page.getByText('这周按自己的节奏读').waitFor();
    await page.clock.setFixedTime(new Date('2027-01-01T07:00:00+08:00'));
    await page.reload();
    assert.equal(await el('.goal strong').innerText(),'0');
    assert.deepEqual(await page.evaluate(keys=>Object.fromEntries(keys.map(k=>[k,JSON.parse(localStorage.getItem(k))])),Object.keys(old)),old);
    await click('#peak-nav [data-tab=reader]');
    await el('.group').waitFor();
    // 从藏书直接打开过的书也应进入在读，手动状态优先。
    const shelf=await browser.newPage({viewport:{width:360,height:800},serviceWorkers:'block'});
    shelf.setDefaultTimeout(4000);
    await shelf.route('**/api/**',r=>r.fulfill({status:503,body:'{}'}));
    await shelf.goto(url);
    await shelf.evaluate(()=>{
      localStorage.setItem('peak.growth.v1',JSON.stringify({books:{'思考，快与慢':{status:'在读'}}}));
      localStorage.setItem('radar.reading.v1',JSON.stringify({
        'ai-agent':{last:'ch02',chapters:{ch01:true}},'ai-infra':{last:'ch03'}
      }));
    });
    await shelf.goto(url+'/reader/');
    const reading=shelf.locator('[data-group="在读"] [data-volume]');
    assert.equal(await reading.count(),3);
    const agent=reading.filter({hasText:'深入理解 AI Agent'});
    assert.match(await agent.locator('.volume-open').getAttribute('href'),/ai-agent\/ch02\.html$/);
    await agent.locator('.volume-manage').click();
    await agent.locator('select[data-status]').selectOption({label:'暂时搁置'});
    await shelf.reload();
    assert.equal(await reading.count(),2);
    assert.equal(await shelf.locator('[data-group="暂时搁置"] [data-volume="深入理解 AI Agent"]').count(),1);
    await shelf.context().close();
    // The book status must never pick up the update screen's landscape or height.
    await page.route('**/api/reading-picks',r=>r.fulfill({json:{chosen:[],ready:[],
      external:{'思考，快与慢':{slug:'ai-agent'}}}}));
    await page.reload();
    const row=el('[data-volume="思考，快与慢"] > summary');
    await row.waitFor();
    assert((await row.boundingBox()).height<155);
    await row.locator('.volume-manage').click();
    await el('[data-fetch="思考，快与慢"] a').waitFor();
    await row.locator('.volume-open').click();
    await page.waitForURL('**/reader/ai-agent/ch02.html');
    await el('.pk-read summary').click();
    assert.equal(await el('.pk-read textarea').inputValue(),'旧笔记');
    await click('#larger');
    await click('#voice');
    await page.getByText(/语音暂不可用/).waitFor();
    await click('[data-next]');
    assert.equal(await el('.listen-panel input').inputValue(),'2');
    await click('[data-close]');
    assert.equal(await el('.listen-panel').isVisible(),false);
    assert.equal(await el('.pk-read textarea').inputValue(),'旧笔记');
    await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
    for (const path of ['/#practice','/#pick/mix','/reader/','/#mine','/#discover','/']) {
      await page.goto(url+path);
      await page.waitForTimeout(90);
      const overflow = await page.evaluate(()=>[...document.querySelectorAll('.wrap,.picks .volume,.topics,.book-card')].some(n=>n.scrollWidth>n.clientWidth+2));
      assert(!overflow,path);
    }
    await page.goto(url+'/settings/');
    assert.equal(await el('#set-native').isVisible(),false);
    await page.addInitScript(()=>{
      let auto=false;
      window.checks=0;
      window.RadarNative={versionName:()=>'1.8',versionCode:()=>9,getAutoUpdate:()=>auto,
        setAutoUpdate:b=>{auto=b},canInstall:()=>true,checkForUpdate:()=>window.checks++};
    });
    await page.goto(url+'/#mine');
    await page.getByText('未能检查，点此重试').waitFor();
    await page.route('**/api/app',route=>route.fulfill({json:{versionCode:10,versionName:'1.9'}}));
    await page.reload();
    await page.getByText('可更新至 v1.9').waitFor();
    assert.equal(await el('#peak-nav .has-update').getAttribute('data-tab'),'mine');
    assert.equal(await page.evaluate(()=>window.checks),0);
    assert.equal(await el('#mine-auto').count(),0);
    await click('.mine-version');
    await el('#set-dl').waitFor();
    assert.equal(await el('#auto-update').count(),0);
    assert.equal(await page.evaluate(()=>RadarNative.getAutoUpdate()),false);
    await page.evaluate(()=>{
      window.progress = -1;
      RadarNative.downloadBookUpdate = ()=>{window.progress=35};
      RadarNative.bookUpdateProgress = ()=>window.progress;
    });
    await click('#set-dl');
    await el('#set-book.busy').waitFor();
    await page.getByText('已下载 35%').waitFor();
    await page.evaluate(()=>{window.progress=-4});
    await el('#set-dl').waitFor();
    assert.equal(await el('#set-book.busy').count(),0);
    await click('#set-dl');
    await el('#set-book.busy').waitFor();
    await page.evaluate(()=>{window.progress=-5});
    await page.getByText('已下载，请在系统窗口确认安装。').waitFor();
    assert.equal(await el('#set-book.busy').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS 选书、换书、跳过、跨周跨月、阅读与笔记、深色窄屏、手动下载模拟');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
