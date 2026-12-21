// Use only on an isolated Flask test copy.
const {chromium}=require('playwright'), assert=require('node:assert/strict');
const origin='http://127.0.0.1:18193', dir=process.env.D;
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 const errors=[];
 async function device(theme='light'){
  const c=await browser.newContext({viewport:{width:theme==='light'?375:320,height:820},colorScheme:theme});
  await c.addCookies([{name:'radar_token',value:'test-only',url:origin}]);
  const p=await c.newPage();
  p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());p.setDefaultTimeout(8000);
  return p;
 }
 const p=await device();
 const book='/reader/pg-23839/',chapter=book+'part-001.html';
 const visit=async(page,path,name)=>{
  await page.goto(origin+path); await page.waitForTimeout(300);
  if(dir)await page.screenshot({path:dir+'/'+name+'.png'});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
 };
 await visit(p,'/reader/','shelf');
 assert.equal(await p.locator('.book-card:visible').count(),2);
 const fetched=new Set();
 p.on('request',r=>{
  const m=new URL(r.url()).pathname.match(/^\/reader\/(pg-\d+)\//);
  if(m)fetched.add(m[1]);
 });
 await visit(p,'/#pick/full','choices');
 const title=p.locator('.selection').filter({hasText:'论语'});
 await title.locator('[data-growth=later]').click();
 assert.equal(fetched.size,0);
 assert.deepEqual((await (await p.request.get(origin+'/api/reading-picks')).json()).chosen,[]);
 await title.locator('[data-growth=download]').click();
 await p.getByText(/已缓存 20 篇/).waitFor({timeout:25000});
 assert.deepEqual([...fetched],['pg-23839']);
 assert.deepEqual((await (await p.request.get(origin+'/api/reading-picks')).json()).chosen,['pg-23839']);
 await visit(p,'/reader/','chosen');
 assert.equal(await p.locator('.book-card:visible').count(),3);
 await visit(p,book,'book');
 await p.getByText('已缓存 · 更新',{exact:true}).click();
 await p.getByText(/已缓存 20 篇/).waitFor({timeout:25000});
 await p.context().setOffline(true);
 await visit(p,book+'part-019.html','offline');
 await p.locator('.book-content').waitFor();
 await p.context().setOffline(false);
 await visit(p,chapter,'read');
 await p.getByText('阅读设置与同步').click();
 await p.getByText('跨设备同步',{exact:true}).click();
 await p.getByText(/同步已开启/).waitFor();
 await p.locator('.pk-read summary').click();
 await p.locator('.pk-read textarea').fill('我的读书记录');
 await p.evaluate(()=>{document.activeElement.blur();getSelection().removeAllRanges();const r=document.createRange();r.selectNodeContents(document.querySelector('.book-content p'));getSelection().addRange(r)});
 await p.locator('.lib-float').click();
 await p.locator('mark.lib-mark').first().waitFor();
 await p.route('**/api/reading-help',r=>r.fulfill({json:{answer:'模拟陪读'}}));
 await p.getByText('DeepSeek 陪读').click();
 await p.getByText('整理本章',{exact:true}).click();
 await p.getByText('存入本章笔记').click();
 await p.waitForTimeout(2600);
 const q=await device('dark');
 await visit(q,book,'dark');
 await q.getByText('跨设备同步',{exact:true}).click();
 await q.waitForTimeout(850);
 await visit(q,chapter,'dark-read');
 await q.locator('.pk-read summary').click();
 assert.match(await q.locator('.pk-read textarea').inputValue(),/我的读书记录[\s\S]*模拟陪读/);
 assert.equal(await q.locator('mark.lib-mark').count(),1);
 assert.deepEqual(errors,[]);
 console.log('PASS shelf, offline, highlights, answer, two devices, narrow/dark');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
