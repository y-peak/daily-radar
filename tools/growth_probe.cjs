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
    await page.waitForSelector('.selection');
    assert.equal(await page.locator('.selection').count(),3);
    const heading = ()=>el('.selection h3').innerText();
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
    await click('#resume-link');
    await el('.pk-read summary').click();
    assert.equal(await el('.pk-read textarea').inputValue(),'旧笔记');
    await click('#larger');
    await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
    for (const path of ['/#practice','/#pick/mix','/reader/','/#mine','/#discover','/']) {
      await page.goto(url+path);
      await page.waitForTimeout(90);
      const overflow = await page.evaluate(()=>[...document.querySelectorAll('.wrap,.selection,.topics,.book-card')].some(n=>n.scrollWidth>n.clientWidth+2));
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
    await click('label[for=mine-auto]');
    await page.waitForFunction(()=>window.checks===1);
    assert.equal(await el('#mine-auto').isChecked(),true);
    await click('label[for=mine-auto]');
    assert.equal(await el('#mine-auto').isChecked(),false);
    await click('.mine-version');
    await el('label[for=auto-update]').click();
    assert.equal(await page.evaluate(()=>RadarNative.getAutoUpdate()),true);
    assert.deepEqual(errors,[]);
    console.log('PASS 选书、换书、跳过、跨周跨月、阅读与笔记、深色窄屏、更新开关模拟');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
