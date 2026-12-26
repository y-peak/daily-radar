// Run against an isolated build. All pages and APIs are served in memory.
const {chromium}=require('playwright'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(process.argv[2]||'public');
const base='https://release.test';
const version='2026-12-26-first',next='2026-12-26-second';

(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  for(const width of [320,390,430,1024]){
   const page=await browser.newPage({viewport:{width,height:840},colorScheme:width===430?'dark':'light',serviceWorkers:'block'});
   page.setDefaultTimeout(3500);
   const errors=[],cards=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('console',m=>{if(m.text().startsWith('notice:'))cards.push(m.text().slice(7))});
   let rendered=version, pages=0, posts=0, jobsOK=true, statusOK=true;
   const failed={kind:'collect',status:'failed',stage:'render',started_at:'2026-12-26T16:33:38',
    finished_at:'2026-12-26T16:37:26',error:'页面生成失败（TypeError）',failed:1,
    modules:[{name:'github_trending',title:'GitHub 日榜',status:'failed',error:'TimeoutError'}]};
   const status={fingerprint:version,latest:'2026-12-26',busy:false,last_run:failed,
    published_at:'2026-12-26T08:05:33',last_collection:failed,
    modules:[{name:'github_trending',title:'GitHub 日榜',latest:'2026-12-25'},
      {name:'market_flow',title:'股市资金流向',latest:'2026-12-26'}]};
   await page.route('**/*',route=>{
    const url=new URL(route.request().url()),p=url.pathname;
    if(url.origin!==base)return route.abort();
    if(p==='/api/status')return route.fulfill({status:statusOK?200:503,json:status});
    if(p==='/api/reading-jobs')return route.fulfill({status:jobsOK?200:503,json:{fetch:{pending:2}}});
    if(p==='/api/refresh'){posts++;return route.fulfill({status:202,json:{started:true}})}
    if(p.startsWith('/api/'))return route.fulfill({json:{}});
    const file=path.resolve(root,'.'+p+(p.endsWith('/')?'index.html':''));
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.fulfill({status:404});
    if(file.endsWith('.html')){
     pages++;
     return route.fulfill({contentType:'text/html; charset=utf-8',
      body:fs.readFileSync(file,'utf8').replace(/data-fingerprint="[^"]*"/,'data-fingerprint="'+rendered+'"')});
    }
    return route.fulfill({path:file});
   });
   await page.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
    const toast=document.querySelector('#toast');
    new MutationObserver(()=>console.log('notice:'+toast.textContent)).observe(toast,{childList:true});
   }));
   const pulse=async()=>{
    const response=page.waitForResponse(r=>r.url()===base+'/api/status');
    await page.evaluate(()=>dispatchEvent(new Event('online')));
    await (await response).finished();
    await page.waitForTimeout(45);
   };
   const toggle=()=>page.locator('.job-info > summary').click();
   await page.goto(base+'/#mine');
   await toggle();
   const body=page.locator('.job-data');
   await body.getByText(/待处理 2/).first().waitFor();
   const text=await body.innerText();
   for(const part of ['最近发布','08:05','最近采集','16:37','页面生成失败','GitHub 日榜超时','2026-12-25','2026-12-26'])
    assert(text.includes(part),'missing '+part);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await toggle();jobsOK=false;
   status.last_run={kind:'build',status:'ok',finished_at:'2026-12-27T00:12:35'};
   status.published_at=status.last_run.finished_at;
   await toggle();
   await body.getByText(/00:12/).first().waitFor();
   assert((await body.innerText()).includes('页面生成失败'));
   await toggle();jobsOK=true;statusOK=false;await toggle();
   await body.getByText(/待处理 2/).first().waitFor();
   await body.getByText(/暂时无法查询/).first().waitFor();
   await toggle();statusOK=true;
   status.busy=true;status.fingerprint=next;
   await pulse();
   assert.equal(cards.length,0);
   status.busy=false;
   await pulse();await pulse();
   assert.equal(pages,1);
   assert.equal(cards.filter(t=>t.includes('有更新')).length,1);
   assert.equal(await page.locator('#refresh-btn').getAttribute('data-update'),'true');
   assert(await page.locator('#toast').evaluate(el=>{
    const style=getComputedStyle(el),color=style.color.match(/\d+/g).slice(0,3).map(Number);
    return el.clientHeight<58 && (matchMedia('(prefers-color-scheme: dark)').matches?color[0]<100:color[0]>200);
   }),'toast wraps or is unreadable');
   rendered=next;
   await Promise.all([page.waitForEvent('load'),page.locator('#refresh-btn').click()]);
   await pulse();await pulse();
   assert.equal(pages,2);
   assert.equal(posts,0);
   assert.equal(cards.length,1,'same release announced twice');
   await page.goto(base+'/market_flow/');
   status.last_run=failed;
   const clickRefresh=async()=>{
    const hit=page.waitForResponse(r=>r.url()===base+'/api/refresh');
    await page.locator('#refresh-btn').click();
    await (await hit).finished();
    await page.waitForTimeout(40);
    await pulse();
   };
   await clickRefresh();
   assert((await page.locator('#toast').innerText()).includes('页面生成失败'));
   assert.equal(await page.locator('#refresh-btn').isEnabled(),true);
   statusOK=false;
   await clickRefresh();
   assert.equal(await page.locator('#refresh-btn').isEnabled(),true);
   assert.equal(posts,2);
   assert.equal(pages,3);
   statusOK=true;status.busy=true;
   await clickRefresh();
   assert.equal(await page.locator('#refresh-btn').isEnabled(),false);
   status.busy=false;status.last_run={kind:'collect',status:'ok'};
   rendered=status.fingerprint='2026-12-27-third';
   const loaded=page.waitForEvent('load');
   await pulse();
   await loaded;
   await pulse();await pulse();
   assert.equal(posts,3);
   assert.equal(pages,4,'single reload for a requested update');
   assert.equal(cards.filter(t=>t==='页面已更新').length,1);
   assert.deepEqual(errors,[]);
   await page.close();
   console.log('PASS publication',width);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
