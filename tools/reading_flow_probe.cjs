// Only for an isolated mirror. Never writes to a real book, account or service.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.argv[2];
assert.equal(new URL(base).hostname,'127.0.0.1');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  for(const width of [320,390,430]){
   const p=await browser.newPage({viewport:{width,height:780},serviceWorkers:'block',hasTouch:true,
     colorScheme:width===320?'dark':'light'});
   const calls=[],errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   p.setDefaultTimeout(3800);
   await p.route('**/api/**',r=>{
    const key=new URL(r.request().url()).pathname;
    calls.push(key);
    const responses={
     '/api/reading-jobs':{fetch:{state:'volume',pending:1}},
     '/api/reading-picks':{ready:[],chosen:[]}
    };
    return r.fulfill({json:responses[key]||{}});
   });
   await p.goto(base);
   await p.evaluate(()=>{
    const chapters={};for(let i=2;i<=10;i++)chapters['ch'+('0'+i).slice(-2)]=1;
    localStorage.setItem('radar.reading.v1',JSON.stringify({'ai-agent':{
      title:'深入理解 AI Agent',last:'ch01',lastTitle:'AI Agent 入门',at:20,chapters}}));
    localStorage.setItem('peak.note.ai-agent.ch01',JSON.stringify('陪读笔记 <test>'));
    localStorage.setItem('peak.growth.v1',JSON.stringify({notes:{'week.2026-12-01':'旧记录'}}));
   });
   await p.reload();
   assert.equal(await p.locator('#peak-nav a').count(),4);
   assert(!calls.includes('/api/rankings'));
   assert(!calls.includes('/api/desk'));
   await p.locator('.home-book').click();
   await p.waitForURL('**/ch01.html');
   const pre=p.locator('.book-content pre');
   assert(await pre.count()>0);
   assert(await pre.evaluateAll(ns=>ns.every(n=>n.scrollWidth<=n.clientWidth+1)));
   await p.locator('.expand-code').first().click();
   assert.equal(await pre.first().textContent(),await p.locator('.code-view pre').textContent());
   await p.locator('.code-view button').last().click();
   await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));
   await p.waitForTimeout(250);
   assert.equal(await p.locator('#mark-read').getAttribute('aria-pressed'),'false');
   await p.locator('#mark-read').click();
   await p.locator('#finish-book').waitFor();
   assert.equal(await p.evaluate(()=>JSON.parse(localStorage['peak.growth.v1']).editions),undefined);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await p.locator('#finish-book').click();
   await p.goto(base+'/reader/');
   assert.equal(await p.locator('.goal strong').innerText(),'1');
   assert.equal(await p.locator('[data-group="读完"] [data-volume]').count(),1);
   assert.equal(await p.locator('.owned [data-book="ai-agent"]:visible,#resume:visible').count(),0);
   await p.goto(base+'/#notes');
   await p.getByText('深入理解 AI Agent · AI Agent 入门',{exact:true}).click();
   await p.getByText('陪读笔记 <test>',{exact:true}).waitFor();
   assert((await p.locator('#peak-app').textContent()).includes('旧记录'));
   await p.locator('[data-tab=mine]').click();
   await p.locator('.job-info summary').click();
   await p.getByText(/外接盘暂不可读/).waitFor();
   assert.deepEqual(errors,[]);
   console.log('PASS reading',width);
   await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
