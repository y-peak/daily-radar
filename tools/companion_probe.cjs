// Test only on an isolated static build. Simulated Android recognition and model responses.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const url=process.argv[2];
assert.equal(new URL(url).hostname,'127.0.0.1');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 for(const width of [360,320,390,430]){
  const p=await browser.newPage({viewport:{width,height:780},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  p.setDefaultTimeout(4000);
  const errors=[],calls=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
   window.RadarNative={versionCode(){return 13},readerPanel(open){window.isOpen=open},readerVoice(id,action){
    if(action==='start'){window.sid=id;window.peakVoiceEvent(id,'ready')}
   }};
  });
  await p.route('**/api/**',r=>{
   if(!r.request().url().endsWith('/reading-help'))return r.fulfill({status:503,json:{}});
   calls.push(r.request().postDataJSON());
   if(calls.length===3)return r.fulfill({status:429,json:{error:'已达到限额'}});
   return r.fulfill({contentType:'application/x-ndjson',body:[{sources:[{book:'ai-agent',name:'深入理解 AI Agent',chapter:'ch02',title:'上下文工程',anchor:76,text:'stable_prefix'}]},{text:'stable_prefix 是*'},{text:'*固定的前置上下文**，trajectory 是**消息历史**。'},{text:'\n\n举个例子，模型需要知道可以查订单。`context = stable_prefix'},{text:' + trajectory`[1]\n\n```python\nx = 2 ** 3\n\nprint(x)\n```\n<img src=x onerror=alert(1)>'},{done:true}].map(JSON.stringify).join('\n')+'\n'});
  });
  await p.goto(url+'/reader/ai-agent/ch01.html');
  if(width===320)await p.evaluate(()=>document.body.dataset.pageTone='night');
  const tap=s=>p.locator('.companion '+s).tap();
  const field=p.locator('.companion textarea');
  const y=await p.evaluate(()=>{
   const p=[...document.querySelectorAll('.book-content p')].find(p=>p.textContent.includes('轨迹中没有'));
   window.scrollTo({top:p.getBoundingClientRect().top+scrollY-(innerWidth>400?260:110),behavior:'instant'});
   return scrollY;
  });
  await tap('.co-orb');
  async function dock(selector){
   await p.locator(".co-panel").evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
   const gap=await p.locator(selector).evaluate(el=>visualViewport.height+visualViewport.offsetTop-el.getBoundingClientRect().bottom);
   assert(gap>=8&&gap<=14,String(gap));
   assert(!await p.locator('#peak-nav').isVisible());
  }
  await dock('.co-input');
  await field.fill('为什么');
  await p.setViewportSize({width,height:470});
  await dock('.co-input');
  assert.equal(await field.evaluate(el=>getComputedStyle(el).outlineStyle),'none');
  await p.setViewportSize({width,height:780});
  await tap('[data-mic]');await dock('.co-record');await tap('[data-cancel]');
  await p.evaluate(()=>window.peakVoiceEvent(window.sid,'result','迟到的结果'));
  assert.equal(await field.inputValue(),'为什么');
  await tap('[data-mic]');await tap('[data-stop]');
  await p.evaluate(()=>window.peakVoiceEvent(window.sid,'error','Mac 转写服务未连接，可先打字'));
  await p.getByText('Mac 转写服务未连接，可先打字').waitFor();
  assert.equal(await field.inputValue(),'为什么');
  await tap('[data-mic]');await tap('[data-stop]');
  await tap('[data-cancel]');
  await p.evaluate(()=>window.peakVoiceEvent(window.sid,'result','取消后返回'));
  assert.equal(await field.inputValue(),'为什么');
  await tap('[data-mic]');await tap('[data-stop]');
  await p.evaluate(()=>window.peakVoiceEvent(window.sid,'result','静态前缀每次都要重新拼接？'));
  assert.equal(calls.length,0);
  await tap('[data-send]');
  await p.locator('.co-card [data-more]').waitFor();
  assert.equal(calls[0].book,'ai-agent');
  assert.equal(calls[0].chapter,'ch01');
  assert.equal(calls[0].compare,undefined);
  await tap('[data-review]');assert.match(await field.inputValue(),/复盘/);
  assert.equal(calls.length,1);
  await field.fill('');
  assert.match(calls[0].excerpt,/静态前缀/);
  assert(!calls[0].excerpt.includes('实验 1-2'));
  assert(await p.locator('.co-panel').evaluate(el=>el.scrollWidth<=el.clientWidth));
  if(process.env.D)await p.screenshot({path:process.env.D+'/kb/answer'+width+'.png'});
  await p.locator('.co-detail').waitFor();
  assert.equal(await p.locator('.co-lead b').count(),2);
  assert.equal(await p.locator('.co-detail code').textContent(),'context = stable_prefix + trajectory');
  assert.equal(await p.locator('.co-detail img').count(),0);
  assert.match(await p.locator('.co-detail pre').textContent(),/2 \*\* 3\n\nprint/);
  assert(await p.locator('.co-body').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await dock('.co-input');
  await tap('[data-more]');assert(!await p.locator('.co-detail').isVisible());
  await tap('[data-more]');await p.locator('.co-detail').waitFor();
  assert.equal(await p.locator('.co-cite').textContent(),'[1]');
  await field.fill('继续追问\n'.repeat(5));
  await p.setViewportSize({width,height:348});
  await dock('.co-input');
  await p.evaluate(()=>document.documentElement.style.fontSize='21px');
  await p.locator('.co-body pre').evaluate(el=>el.textContent+='very_long_variable_'.repeat(35));
  await p.locator('.co-panel[data-compact]').waitFor();
  assert(await p.locator('.co-body').evaluate(el=>{
   const rect=s=>document.querySelector(s).getBoundingClientRect();
   el.scrollTop=el.scrollHeight;
   return el.scrollTop>0 && el.clientWidth>=el.scrollWidth &&
     rect('.co-top').top>=0 && rect('.co-bottom').bottom<=rect('.co-input').top &&
     rect('.co-body').bottom<=rect('.co-bottom').top+1;
  }));
  await p.evaluate(()=>document.documentElement.style.fontSize='');
  await p.locator('.co-body pre').evaluate(el=>el.textContent=el.textContent.split('very_long_variable_')[0]);
  await field.fill('');
  await p.setViewportSize({width,height:780});
  await tap('[data-save]');await p.locator('.co-card [data-save]:disabled').waitFor();
  assert.match(await p.locator('.pk-read textarea').inputValue(),/查订单/);
  const note=await p.locator('.pk-read textarea').inputValue();
  assert(!note.includes('`')&&!note.includes('**固定'));
  assert(note.includes('2 ** 3')&&note.includes('trajectory[1]'));
  await field.fill('请换个例子');await tap('[data-send]');
  await p.locator('.co-card [data-more]').waitFor();
  assert.match(calls[1].excerpt,/查订单/);
  await tap('[data-close]');assert(await p.locator('#peak-nav').isVisible());
  assert(Math.abs(await p.evaluate(()=>scrollY)-y)<5);
  await p.evaluate(()=>{
   const t=[...document.querySelectorAll('.book-content p')].find(p=>p.textContent.includes('轨迹中没有')).firstChild;
   getSelection().setBaseAndExtent(t,0,t,7);
  });
  await p.locator('.ask-selection').tap();
  await field.fill('什么意思');await tap('[data-send]');
  await p.getByText('已达到限额').waitFor();
  assert.equal(await field.inputValue(),'什么意思');
  assert(!calls[2].excerpt.includes('查订单'));
  assert.match(calls[2].excerpt,/注意，轨迹/);
  await p.keyboard.press('Escape');
  await p.locator('select[aria-label="陪读检索范围"]').evaluate(s=>{
   s.value='ai-infra';s.dispatchEvent(new Event('change'));
  });
  await tap('.co-orb');await field.fill('对照两本书');await tap('[data-send]');
  await tap('.co-sources summary');
  assert.equal(calls[3].compare,'ai-infra');
  assert(!calls[3].excerpt.includes('查订单'));
  await tap('.co-sources a');
  await p.waitForURL('**/ai-agent/ch02.html#kb-76');
  await p.locator('[data-kb="76"].kb-target').waitFor();
  assert.equal(await p.locator('select[aria-label="陪读检索范围"]').inputValue(),'');
  await p.locator('.citation-back').tap();
  await p.locator('.co-card').waitFor();
  assert.equal(await p.locator('.co-question').textContent(),'对照两本书');
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('peak.reader.citation')),null);
  assert.deepEqual(errors,[]);
  console.log('PASS',width);
  await p.context().close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
