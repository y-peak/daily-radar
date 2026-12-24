(() => {
'use strict';
const $=s=>document.querySelector(s);
const get=(k,f={})=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};
const put=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
function node(type,label,cls){
 const n=document.createElement(type);
 if(label)n.textContent=label;
 if(cls)n.className=cls;
 return n;
}
function button(label,handler){
 const b=node('button',label);
 b.type='button'; b.onclick=handler;return b;
}
async function api(path,body){
 const response=await fetch('/api/reading'+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Reading':'1'},
   body:JSON.stringify(body),keepalive:JSON.stringify(body).length<18000}:{cache:'no-store'});
 const result=await response.json();
 if(!response.ok)throw Error(result.error||'服务暂不可用');
 return result;
}
const hero=$('[data-resume-book]'),reader=$('.reader[data-chapter]');
const slug=hero?.dataset.resumeBook||reader?.dataset.book;
const chapter=reader?.dataset.chapter;
const tool=node('section','','lib-box'+(reader?' lib-reading':''));
const notice=node('small','','lib-status');
notice.setAttribute('role','status');
const selections='library.picks';
function validPicks(info){
 return Array.isArray(info?.chosen)&&Array.isArray(info?.ready);
}
window.peakSelections=()=>{
 const info=get(selections);
 return validPicks(info)?info:{chosen:[],ready:[]};
};
function showChosen(info){
 for(const card of document.querySelectorAll('[data-optional]')){
  card.hidden=!info.ready.includes(card.dataset.book);
 }
 const owned=$('.owned');
 if(owned)owned.hidden=!owned.querySelector('[data-book]:not([hidden]):not(.shelf-duplicate)');
}
window.peakMatch=async title=>{
 await api('-weread',{title});
 remember(await api('-picks'));
};
function remember(info){
 if(!validPicks(info))return;
 const changed=JSON.stringify(window.peakWeRead)!==JSON.stringify(info.weread);
 window.peakWeRead=info.weread;
 delete info.weread;
 const prior=window.peakSelections();
 put(selections,info);
 showChosen(info);
 if(changed||JSON.stringify(prior)!==JSON.stringify(info))window.dispatchEvent(new Event('books-changed'));
}
if(!slug){
 showChosen(window.peakSelections());
 api('-picks').then(info=>{
  if(!downloading.size)remember(info);
 }).catch(()=>{});
}
const downloading=new Set();
async function download(id){
 if(downloading.has(id))return {slug:id,message:'本书正在下载。'};
 downloading.add(id);
 const status=slug?notice:node('div','','lib-toast');
 if(!slug){document.body.append(status);status.setAttribute('role','status')}
 status.textContent=id.startsWith('pg-')?'正在确认站内正文…':'正在准备离线阅读…';
 try{
  if(id.startsWith('pg-')){
   const selected=window.peakSelections();
   const info=await api('-picks',selected.chosen.includes(id)?undefined:{slug:id});
   remember(info);
   if(!info.ready.includes(id)){
    status.textContent=info.errors?.[id]||'已提交这本书，等待 Mac 在线处理。';
    return {slug:id,message:status.textContent,retry:true};
   }
  }
  if(!window.caches||!navigator.serviceWorker)throw Error('cache');
  await Promise.race([navigator.serviceWorker.ready,new Promise((_,fail)=>setTimeout(fail,6500))]);
  const cache=await caches.open('books-'+id);
  const root='/reader/'+id+'/';
  const seen=new Set();
  async function save(path,html){
   if(seen.has(path))return;
   const res=await fetch(path,{cache:'reload'});
   if(!res.ok||res.redirected)throw Error();
   const doc=html?new DOMParser().parseFromString(await res.clone().text(),'text/html'):null;
   if(doc&&!doc.querySelector('.reader,.book-hero,#growth-shelf'))throw Error();
   await cache.put(path,res);
   seen.add(path);
   if(doc){
    for(const n of doc.querySelectorAll('script[src],link[rel=stylesheet],.book-content img[src]')){
     const url=new URL(n.getAttribute('src')||n.getAttribute('href'),location.origin+path);
     if(url.origin===location.origin&&url.pathname.startsWith('/static/'))await save(url.pathname+url.search,false);
    }
   }
   return doc;
  }
  const index=await save(root,true);
  await save('/reader/',true);
  const links=[...index.querySelectorAll('.toc-link')].map(a=>a.getAttribute('href'));
  if(!links.length)throw Error();
  for(const [i,link] of links.entries()){
   if(!link.startsWith(root))throw Error();
   status.textContent='缓存正文 '+(i+1)+' / '+links.length;
   await save(link,true);
  }
  put('library.cached.'+id,[...seen]);
  status.textContent='已缓存 '+links.length+' 篇，可离线阅读';
  return {slug:id,available:true,message:status.textContent};
 }catch(err){
  const available=!id.startsWith('pg-')||window.peakSelections().ready.includes(id);
  status.textContent=!available?'未能提交下载，请联网重试。':err.message==='cache'?'已加入书库，当前环境不支持离线缓存。':
    err.name==='QuotaExceededError'?'已加入书库，设备空间不足，无法离线保存。':'已加入书库，离线缓存未完成，请联网重试。';
  return {slug:id,available,message:status.textContent,retry:true};
 }
 finally{downloading.delete(id);if(!slug)setTimeout(()=>status.remove(),5000)}
}
window.peakDownload=download;
window.peakAcquire=async(title,id)=>{
 if(!id){
   const found=await api('-find',{title});
   if(!found.slug)return {message:found.error||'未找到可下载版本。',retry:true};
   id=found.slug;
 }
 return download(id);
};
// Only metadata leaves the server until the reader selects a particular edition.
function setupSearch(){
 const form=$('#book-search');
 if(!form)return;
 const query=$('#book-query'),results=$('#book-results'),orders=$('#book-orders');
 const notice=$('#search-note'),more=$('#book-more'),close=$('#book-close');
 let rows=[],jobs={},serial=0,queryText='',timer,revision=0;
 const waiting=new Set();
 function schedule(delay=12000){
  clearTimeout(timer);
  if(!document.hidden)timer=setTimeout(loadOrders,delay);
 }
 function openBook(id){
  const link=node('a','读全文 →');
  link.href='/reader/'+id+'/';
  return link;
 }
 function action(key,slot){
  const job=jobs[key];
  slot.replaceChildren();
  if(job?.slug){slot.append(openBook(job.slug));return}
  if(job?.pending){slot.append(node('small','等 Mac 获取'));return}
  const get=button(job?.error?'重试':'下载到书房',async()=>{
   if(waiting.has(key))return;
   waiting.add(key);
   get.disabled=true;
   get.textContent='提交中…';
   revision++;
   try{
    await api('-orders',{id:key});
    await loadOrders();
   }catch(error){
    get.disabled=false;
    get.textContent='重新提交';
    notice.textContent=error.message||'提交失败，请重试。';
   }finally{waiting.delete(key)}
  });
  slot.append(get);
 }
 function paintOrders(){
  orders.replaceChildren();
  const active=Object.entries(jobs).filter(([,j])=>!j.slug);
  for(const j of Object.values(jobs)){
   if(!j.slug||document.querySelector('.shelf [data-book="'+j.slug+'"]'))continue;
   const line=node('div','','order-line');
   line.append(node('span',j.title+' · 已加入书房'),openBook(j.slug));
   orders.append(line);
  }
  if(active.length){
   const tip=node('small','Mac 每 2 分钟检查一次。');
   orders.append(tip);
   if(active.some(([,j])=>j.pending)){
    api('-jobs').then(({fetch})=>{tip.textContent='Mac 每 2 分钟检查一次 · '+PeakReading.jobText(fetch)})
     .catch(()=>{tip.textContent='暂时无法确认 Mac 状态，订单仍保留。'});
   }
   for(const [key,j] of active){
    const line=node('div','','order-line'),slot=node('div');
    const title=node('span',j.title+' · '+j.source);
    if(j.error)title.append(node('small',j.error));
    else if(j.queued)title.append(node('small','已等待 '+Math.max(0,Math.floor((Date.now()/1000-j.queued)/60))+' 分钟'));
    action(key,slot);
    line.append(title,slot);
    orders.append(line);
   }
  }
  results.querySelectorAll('[data-order]').forEach(slot=>action(slot.dataset.order,slot));
 }
 async function loadOrders(){
  const id=++revision;
  try{
   const data=await api('-orders');
   if(id!==revision)return;
   const changed=Object.entries(data).some(([key,j])=>j.slug&&!jobs[key]?.slug);
   jobs=data;
   paintOrders();
   if(changed)remember(await api('-picks'));
   if(Object.values(jobs).some(j=>j.pending))schedule();
  }catch{
   orders.textContent='暂时无法查询获取进度，联网后自动重试。';
   schedule(30000);
  }
 }
 function result(item){
  const card=node('article'),head=node('div','','order-line');
  const label=node('div'),slot=node('div');
  label.append(node('strong',item.title),node('small',item.author||'作者未标注'));
  slot.dataset.order=item.id;
  if(item.job&&!jobs[item.id])jobs[item.id]=item.job;
  action(item.id,slot);
  head.append(label,slot);
  const line=node('small'),link=node('a',item.source+' ↗');
  link.href=item.url;link.rel='noreferrer';link.target='_blank';
  line.append(link,' · '+item.format+' · '+Math.ceil(item.size/1024)+' KB');
  card.append(head,line);
  if(item.summary)card.append(node('p',item.summary));
  return card;
 }
 async function search(next=false){
  const term=query.value.trim();
  if(!term)return;
  const id=++serial;
  next=next&&queryText===term;
  if(!next){rows=[];results.replaceChildren()}
  queryText=term;
  more.hidden=true;close.hidden=false;
  notice.textContent='正在查找…';
  try{
   const page=await api('-search',{query:term,offset:rows.length});
   if(serial!==id)return;
   if(!next){
    for(const card of document.querySelectorAll('.shelf [data-book-title]')){
     if(card.hidden||!card.dataset.bookTitle.includes(term))continue;
     const row=node('div','','order-line');
     row.append(node('strong',card.dataset.bookTitle+' · 已在书房'),openBook(card.dataset.book));
     results.append(row);
    }
   }
   rows.push(...page.items);
   results.append(...page.items.map(result));
   notice.textContent=page.count?'找到 '+page.count+' 条结果，请核对版本。':
    results.children.length?'已找到站内藏书。':'文硕阁和殆知阁未找到匹配版本。试试原书名、繁体字或作者名。';
   more.hidden=rows.length>=page.count;
  }catch{if(id===serial)notice.textContent='暂时无法搜索，请检查网络后重试。'}
 }
 form.onsubmit=e=>{e.preventDefault();query.blur();search()};
 more.onclick=()=>search(true);
 close.onclick=()=>{
  serial++;query.value='';rows=[];results.replaceChildren();
  notice.textContent='';more.hidden=close.hidden=true;
  if(location.hash.startsWith('#search='))history.replaceState(null,'',location.pathname);
 };
 function fromLink(){
  if(!location.hash.startsWith('#search='))return;
  try{query.value=decodeURIComponent(location.hash.slice(8));search()}catch{}
 }
 window.addEventListener('hashchange',fromLink);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadOrders()});
 loadOrders();fromLink();
}
setupSearch();
if(!slug)return;
const controls=node('div','','lib-row');
tool.append(controls,notice);
if(hero){
 $('.book-hero').after(tool);
 const save=button('离线下载',()=>download(slug));
 controls.append(save);
 const paths=get('library.cached.'+slug,[]);
 if(paths.length&&window.caches)caches.open('books-'+slug).then(async c=>{
  const keys=new Set((await c.keys()).map(k=>k.url));
  if(paths.every(p=>keys.has(location.origin+p)))save.textContent='已缓存 · 更新';
 }).catch(()=>{});
}else {
 const settings=node('details');
 settings.append(node('summary','阅读设置与同步'),controls);
 tool.prepend(settings);
 $('.pk-read').after(tool);
}

// Share only one book at a time. Conflicting versions are never silently overwritten.
const rk='radar.reading.v1',syncKey='library.sync.'+slug,baseKey='library.base.'+slug;
const prefix='peak.note.'+slug+'.',lineKey='library.lines.'+slug;
const notes=$('.pk-read textarea');
function snapshot(){
 const saved={};
 for(const k of Object.keys(localStorage))if(k.startsWith(prefix))saved[k.slice(prefix.length)]=get(k,'');
 return {reading:get(rk)[slug]||{},notes:saved,lines:get(lineKey)};
}
const sync=button('',()=>{
 if(get(syncKey,false)){put(syncKey,false);paint();notice.textContent='已停止同步，已有记录保留';return}
 if(!confirm('将这本书的进度、书签、划线和章节笔记同步至个人站点与 Mac 外接盘？其他设备需在本书目录开启同步。'))return;
 put(syncKey,true);paint();exchange();
});
function paint(){sync.textContent=get(syncKey,false)?'同步已开':'跨设备同步'}
controls.append(sync);paint();
let running=false,first=true;
function restore(remote){
 const state=get(rk);
 state[slug]=remote.reading;
 put(rk,state);
 for(const [id,text] of Object.entries(remote.notes))put(prefix+id,text);
 put(lineKey,remote.lines);
 if(notes)notes.value=remote.notes[chapter]||'';
}
function signature(obj){return JSON.stringify(obj,(k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
 Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v)}
async function exchange(){
 if(running||!get(syncKey,false))return;
 running=true;
 try{
  const base=get(baseKey),before=signature(snapshot());
  const remote=await api('/'+slug);
  if(!get(syncKey,false))return;
  const local=snapshot(),key=signature(local);
  if(key!==before)return;
  const prior=first&&reader?window.peakPriorBook:null;
  first=false;
  const untouched=prior&&signature({...local,reading:prior})===base.key;
  const clean=!Object.keys(prior||local.reading).length&&!Object.keys(local.notes).length&&!Object.keys(local.lines).length;
  if(remote.version&&signature(remote.data)!==key&&remote.version!==base.version){
   if(!clean&&!untouched&&key!==base.key){
    notice.textContent='两端都有改动，未覆盖。';
    const resolve=button('合并记录',()=>{
     if(signature(snapshot())!==key){exchange();return}
     if(!confirm('保留两端笔记与书签，阅读位置使用较新记录。合并后重新打开本书生效。'))return;
     const other=remote.data,a=local.reading,b=other.reading;
     local.reading={...(a.at>b.at?a:b),chapters:{...b.chapters,...a.chapters},pos:{...b.pos,...a.pos},
       marks:[...new Map([...(b.marks||[]),...(a.marks||[])].map(m=>[m.id,m])).values()]};
     for(const [id,text] of Object.entries(other.notes))local.notes[id]=[...new Set([local.notes[id],text].filter(Boolean))].join('\n\n');
     for(const [id,lines] of Object.entries(other.lines))local.lines[id]=[...new Set([...(local.lines[id]||[]),...lines])];
     restore(local);put(baseKey,{version:remote.version});resolve.remove();exchange();
    });
    notice.append(resolve);return;
   }
   restore(remote.data);
   put(baseKey,{version:remote.version,key:signature(snapshot())});
   notice.textContent='已接收另一台设备的记录，刷新后生效。';
   if(hero||untouched||clean)location.reload();
   return;
  }
  if(remote.version&&signature(remote.data)===key)put(baseKey,{version:remote.version,key});
  else if(!clean){
   const result=await api('/'+slug,{version:remote.version,data:local});
   put(baseKey,{version:result.version,key});
  }
  notice.textContent='同步已开启，离线改动将在联网后重试。';
 }catch(e){notice.textContent='同步未完成，记录仍在此设备。'}
 finally{running=false}
}
exchange();
window.addEventListener('online',exchange);
let delay;
function changed(){clearTimeout(delay);delay=setTimeout(exchange,1800)}
window.addEventListener('reading-change',changed);
if(!reader)return;
notes.addEventListener('input',changed);
window.addEventListener('pagehide',()=>{
 if(!get(syncKey,false)||running||notice.querySelector('button'))return;
 const base=get(baseKey),data=snapshot();
 if(base.version&&base.key!==signature(data))api('/'+slug,{version:base.version,data}).then(r=>
 put(baseKey,{version:r.version,key:signature(data)})).catch(()=>{});
});
const content=$('.book-content');
function select(options,label,key,apply){
 const el=node('select');el.setAttribute('aria-label',label);
 for(const [value,text] of options)el.add(new Option(text,value));
 el.value=get(key,options[0][0]);
 el.onchange=()=>{put(key,el.value);apply(el.value)};
 apply(el.value);controls.append(el);return el;
}
select([['default','系统字体'],['serif','宋体'],['sans-serif','黑体']],'字体','library.font',v=>content.style.fontFamily=v==='default'?'':v);
select([['default','跟随系统'],['sepia','暖纸'],['night','夜读']],'阅读背景','library.theme',v=>document.body.dataset.pageTone=v);
const lineList=node('details'),caption=node('summary');
const floating=button('划线',()=>{
 const lines=get(lineKey);
 lines[chapter]=[...new Set([...(lines[chapter]||[]),floating.dataset.text])];
 put(lineKey,lines);getSelection().removeAllRanges();floating.hidden=true;drawLines();changed();
});
const askSelection=button('问 DeepSeek',()=>{
 const text=askSelection.dataset.text;
 getSelection().removeAllRanges();
 window.peakAskSelection?.(text);
});
askSelection.className='lib-float ask-selection';
askSelection.hidden=true;
document.body.append(askSelection);
askSelection.onmousedown=floating.onmousedown=e=>e.preventDefault();
floating.hidden=true;floating.className='lib-float';document.body.append(floating);
document.addEventListener('selectionchange',()=>{
 const s=getSelection(),text=s.toString().trim();
 floating.hidden=!text||text.length>500||!content.contains(s.anchorNode)||!content.contains(s.focusNode);
 if(!floating.hidden)floating.dataset.text=text;
 askSelection.hidden=!window.peakAskSelection||!text||!content.contains(s.anchorNode)||!content.contains(s.focusNode);
 if(!askSelection.hidden)askSelection.dataset.text=text;
});
function drawLines(){
 for(const mark of content.querySelectorAll('mark.lib-mark'))mark.replaceWith(document.createTextNode(mark.textContent));
 content.normalize();
 const lines=get(lineKey)[chapter]||[];
 caption.textContent='本章划线 · '+lines.length;
 lineList.replaceChildren(caption);
 for(const text of lines){
  const walker=document.createTreeWalker(content,NodeFilter.SHOW_TEXT);
  let n;
  while((n=walker.nextNode())){
   const start=n.data.indexOf(text);
   if(start<0||n.parentElement.closest('mark'))continue;
   const range=document.createRange();range.setStart(n,start);range.setEnd(n,start+text.length);
   range.surroundContents(node('mark','','lib-mark'));break;
  }
  const quote=node('blockquote',text);
  quote.append(button('移除',()=>{
   const all=get(lineKey);all[chapter]=lines.filter(x=>x!==text);
   put(lineKey,all);drawLines();changed();
  }));
  lineList.append(quote);
 }
 if(!lines.length)lineList.append(node('p','长按选中正文，再点「划线」。每段最多 500 字。'));
}
drawLines();tool.append(lineList);
const ai=node('details'),question=node('textarea'),answer=node('div','','lib-answer');
question.placeholder='例如，作者的判断有什么前提？';question.maxLength=400;
answer.setAttribute('aria-live','polite');
const saveAnswer=button('存入本章笔记',()=>{
 notes.value+=(notes.value?'\n\n':'')+answer.textContent;
 notes.dispatchEvent(new Event('input',{bubbles:true}));saveAnswer.hidden=true;
});
saveAnswer.hidden=true;
const ask=button('提问',()=>study(question.value.trim()));
const summarize=button('整理本章',()=>study('整理本章要点、一个值得质疑的观点和一项实践建议。'));
const auto=node('input');auto.type='checkbox';
auto.checked=get('library.auto.'+slug,false);
auto.onchange=()=>put('library.auto.'+slug,auto.checked);
const label=node('label');label.append(auto,' 手动标记已读时自动整理并存入笔记');
async function study(q,save=false){
 if(!q||ask.disabled){if(!q)question.focus();return}
 ai.open=true;ask.disabled=summarize.disabled=true;saveAnswer.hidden=true;
 answer.textContent='正在阅读本章…';
 const text=content.innerText;
 const excerpt=text.length<=6000?text:[0,.25,.5,.75,1].map(f=>text.slice(Math.floor(f*(text.length-1180)),Math.floor(f*(text.length-1180))+1180)).join('\n…\n');
 try{
  const result=await api('-help',{question:q,excerpt});
  answer.textContent=(text.length>6000?'基于本章节选 · ':'')+q+'\n\n'+result.answer;
  saveAnswer.hidden=false;
  if(save)saveAnswer.click();
 }catch(e){answer.textContent='未能生成。'+e.message}
 finally{ask.disabled=summarize.disabled=false}
}
$('#mark-read').addEventListener('click',()=>{
 if(auto.checked&&$('#mark-read').getAttribute('aria-pressed')==='true'){
  ai.scrollIntoView({block:'center'});study('整理本章观点和一个可做的练习。',true);
 }
});
ai.append(node('summary','DeepSeek 陪读'),node('p','使用时发送问题和本章最多 6000 字给 DeepSeek。长章分段取样，每天最多 20 次，按接口计费。'),question,ask,summarize,label,answer,saveAnswer);
tool.append(ai);
})();
