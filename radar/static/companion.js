// The page supplies context only on request. Drafts and dialogue stay in this chapter.
(()=>{
'use strict';
const reader=document.querySelector('.reader[data-chapter]');
const page=reader?.querySelector('.book-content');
if(!page)return;
const native=window.RadarNative;
const el=document.createElement('aside');
el.className='companion';
el.setAttribute('aria-label','DeepSeek 陪读');
const icon=d=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>';
const x=icon('M6 6l12 12M18 6L6 18');
el.innerHTML=`
<button class="co-orb" aria-label="问 DeepSeek" aria-expanded="false">
<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M13 10Q9 6 2 7v15q6-1 11 2 5-3 11-2v-9M13 10v14"/><path fill="#e4f990" stroke="none" d="M21 0Q22 6 28 7Q22 8 21 14Q20 8 14 7Q20 6 21 0"/></svg></button>
<div class="co-panel" hidden>
<section class="co-card" hidden>
<div class="co-top"><b>✧　DeepSeek</b><button aria-label="收起回答" data-close>${x}</button></div>
<div class="co-body"><div class="co-question"></div><div class="co-lead"></div><div class="co-detail" hidden></div><div class="co-sources"></div></div>
<div class="co-bottom"><button data-more>展开详解</button><button data-review>复盘</button><button data-save>${icon('M5 3h14v18l-7-4-7 4z')}存入笔记</button></div>
</section>
<div class="co-msg" role="status" hidden></div>
<div class="co-input">
<textarea rows="1" maxlength="400" placeholder="问 DeepSeek…" aria-label="输入问题"></textarea>
<button data-mic aria-label="语音输入">${icon('M9 6a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1M12 19v3')}</button>
<button data-send aria-label="发送问题" disabled>${icon('M12 20V4m-7 7 7-7 7 7')}</button></div>
<div class="co-record" hidden><button data-cancel aria-label="取消录音">${x}</button><time></time><div class="co-wave"></div>
<button data-stop aria-label="完成录音">${icon('M5 12l5 5L20 7')}</button></div>
</div>`;
document.body.append(el);
const $=s=>el.querySelector(s);
const orb=$('.co-orb'),panel=$('.co-panel'),card=$('.co-card'),input=$('textarea');
const send=$('[data-send]'),mic=$('[data-mic]'),detail=$('.co-detail'),save=$('[data-save]'),more=$('[data-more]');
const viewport=window.visualViewport;
const settings=document.querySelector('#kb-settings')?.content.cloneNode(true);
const scope=settings?.querySelector('select');
const review=$('[data-review]'),sources=$('.co-sources');
if(settings)document.querySelector('.lib-reading details')?.append(settings);
const turns=[];
let refs=[];
const sourceURL=row=>'/reader/'+row.book+'/'+row.chapter+'.html#kb-'+row.anchor;
const sourceLabel=(row,i)=>'['+(i+1)+'] '+row.name+' · '+row.title;
function clearSources(){
 refs=[];sources.replaceChildren();
}
function showSources(rows,warnings){
 clearSources();
 for(const warning of warnings){
  const tip=document.createElement('small');tip.textContent=warning;sources.append(tip);
 }
 refs=rows;
 if(!rows.length)return;
 const list=document.createElement('details'),caption=document.createElement('summary');
 caption.textContent='查阅原文 · '+rows.length+' 段';
 list.append(caption);
 rows.forEach((row,i)=>{
  const link=document.createElement('a'),quote=document.createElement('small');
  link.href=sourceURL(row);link.textContent=sourceLabel(row,i);
  quote.textContent=row.text.slice(0,94)+(row.text.length>94?'…':'');
  link.append(quote);
  link.onclick=e=>{
   e.preventDefault();
   const url=link.href;
   rememberTrip(url);
   close();
   if(url===location.href)window.dispatchEvent(new Event('hashchange'));
   else location.assign(url);
  };
  list.append(link);
 });
 sources.append(list);
}
// One tab, one pending trip to a citation. Never sync this data to notes or the server.
const returnKey='peak.reader.citation';
function rememberTrip(url){
 if(!reply||pending||url===location.href)return;
 try{
  const id=String(Date.now());
  history.replaceState({...history.state,readerReturn:id},'',location.href);
  sessionStorage.setItem(returnKey,JSON.stringify({id,from:location.href,to:url,y:scrollY,
   question,reply,refs,turns,previous,locked,scope:scope?.value,scroll:$('.co-body').scrollTop,
   saved:save.disabled,draft:input.value,folded:detail.hidden,
   warnings:[...sources.querySelectorAll(':scope > small')].map(n=>n.textContent)}));
 }catch{}
}
function resumeTrip(){
 document.querySelector('.citation-back')?.remove();
 let trip;
 try{
  trip=JSON.parse(sessionStorage.getItem(returnKey));
  if(!trip)return;
  if(Date.now()-Number(trip.id)>600000||![trip.from,trip.to].includes(location.href)){
   sessionStorage.removeItem(returnKey);return;
  }
  if(location.href===trip.to){
   const back=document.createElement('button');
   back.className='citation-back';back.textContent='‹ 返回问答';
   back.onclick=()=>history.back();
   document.body.append(back);
   return;
  }
  if(history.state?.readerReturn!==trip.id)return;
  sessionStorage.removeItem(returnKey);
 }catch{return}
 requestAnimationFrame(()=>{
  scrollTo({top:trip.y,behavior:'instant'});
  if(scope)scope.value=trip.scope||'';
  open();
  previous=trip.previous;locked=trip.locked;question=trip.question;reply=trip.reply;
  turns.splice(0,turns.length,...trip.turns);
  $('.co-question').textContent=question;
  card.hidden=false;detail.hidden=trip.folded;input.value=trip.draft;
  more.textContent=detail.hidden?'展开详解':'只看结论';
  input.placeholder='继续追问…';review.disabled=false;
  save.disabled=trip.saved;save.textContent=trip.saved?'已存入笔记':'存入笔记';
  showSources(trip.refs,trip.warnings);draw();resize();
  $('.co-body').scrollTop=trip.scroll;
 });
}
window.addEventListener('pageshow',resumeTrip);
window.addEventListener('hashchange',resumeTrip);
function forget(){
 turns.length=0;previous='';clearSources();
 $('.co-question').textContent=$('.co-lead').textContent=detail.textContent='';
 reply=question='';
}
if(scope)scope.onchange=()=>{close();forget();input.value=''};
review.onclick=()=>{
 input.value='请根据本次提问复盘，列出需要巩固的概念、容易混淆的地方，并结合书中例子给我一道自测题。';
 resize();input.focus();
};
let y=.36,left=false,drag,locked='',previous='',reply='',question='',pending,voice;
try{
 const pos=JSON.parse(localStorage.getItem('peak.reader.orb'));
 if(pos&&pos.y>=0&&pos.y<=1){y=pos.y;left=!!pos.left}
}catch{}
const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));
function place(){
 const h=viewport?.height||innerHeight,offset=viewport?.offsetTop||0;
 const top=offset+Math.min(64,h*.12),bottom=offset+h-94;
 orb.style.top=clamp(offset+y*h-22,top,bottom-44)+'px';
 orb.classList.toggle('co-left',left);
 if(panel.hidden)return;
 // WebView may resize either the layout viewport or only the visual viewport.
 panel.toggleAttribute('data-compact',h<480);
 const inset=Math.max(0,innerHeight-offset-h);
 panel.style.bottom='calc('+inset+'px + 10px + env(safe-area-inset-bottom))';
 panel.style.maxHeight='min(calc(88vh - 22px - env(safe-area-inset-bottom)),calc('+Math.max(112,h-Math.min(64,h*.12)-22)+'px - env(safe-area-inset-bottom)))';
}
function notice(text=''){
 const msg=$('.co-msg');
 msg.textContent=text;msg.hidden=!text;place();
}
function resize(){
 input.style.height='26px';
 input.style.height=Math.min(108,input.scrollHeight+2)+'px';
 send.disabled=!!pending||!input.value.trim();
 mic.disabled=!!pending;
 place();
}
input.oninput=resize;
window.addEventListener('resize',place);
viewport?.addEventListener('resize',place);
viewport?.addEventListener('scroll',place);
place();
orb.onpointerdown=e=>{
 drag={x:e.clientX,y:e.clientY,moved:false};
 orb.setPointerCapture(e.pointerId);
};
orb.onpointermove=e=>{
 if(!drag||!orb.hasPointerCapture(e.pointerId))return;
 if(!drag.moved&&Math.hypot(e.clientY-drag.y,e.clientX-drag.x)<7)return;
 drag.moved=true;
 native?.readerPanel?.(true);
 y=clamp(e.clientY/innerHeight,0,1);left=e.clientX<innerWidth/2;place();
};
orb.onpointerup=orb.onpointercancel=()=>{
 if(drag?.moved){
  native?.readerPanel?.(false);
  try{localStorage.setItem('peak.reader.orb',JSON.stringify({left,y}))}catch{}
 }
};
function open(selection=''){
 if(selection.length>4000){open();notice('选文超过 4000 字，请缩小范围');return}
 if(!selection&&panel.hidden)locked=visibleText();
 if(selection){
  if(pending||voice)return;
  forget();locked=selection;card.hidden=true;notice();
  input.placeholder='问选中的文字…';
 }
 document.body.classList.add('co-open');
 orb.hidden=true;panel.hidden=false;orb.setAttribute('aria-expanded','true');
 native?.readerPanel?.(true);
 resize();
}
function close(){
 if(panel.hidden)return;
 cancelVoice();
 pending?.abort();pending=null;
 document.body.classList.remove('co-open');
 input.blur();panel.hidden=true;card.hidden=true;orb.hidden=false;
 orb.setAttribute('aria-expanded','false');
 forget();locked='';input.placeholder='问 DeepSeek…';notice();
 native?.readerPanel?.(false);
}
orb.onclick=e=>{if(!drag?.moved||!e.detail)open()};
window.peakReaderClose=close;
window.peakAskSelection=open;
$('[data-close]').onclick=close;
document.addEventListener('click',e=>{
 if(!panel.hidden&&!el.contains(e.target)&&!e.target.closest('.lib-float')&&getSelection()?.isCollapsed)close();
});
document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
window.addEventListener('pagehide',close);

// Read visible text nodes only. A paragraph or code block can span many screens.
function visibleText(){
 const top=Math.max(0,document.querySelector('header.topbar')?.getBoundingClientRect().bottom||0);
 const bottom=panel.hidden?Math.min(innerHeight,document.getElementById('peak-nav')?.getBoundingClientRect().top||innerHeight):panel.getBoundingClientRect().top;
 const walk=document.createTreeWalker(page,NodeFilter.SHOW_TEXT),r=document.createRange();
 let n,out='',last;
 while((n=walk.nextNode())&&out.length<4000){
  if(!n.data.trim()||n.parentElement.closest('script,style,button,[hidden],[aria-hidden=true]'))continue;
  r.selectNodeContents(n);
  const box=r.getBoundingClientRect();
  if(!box.width||box.bottom<=top||box.top>=bottom)continue;
  const block=n.parentElement.closest('p,pre,li,td,h1,h2,h3,h4,blockquote');
  const clip=n.parentElement.closest('pre')?.getBoundingClientRect();
  const lo=Math.max(0,clip?.left||0),hi=Math.min(innerWidth,clip?.right||innerWidth);
  if(last!==block)out+='\n';
  last=block;
  function collect(a,b){
   r.setStart(n,a);r.setEnd(n,b);
   const box=r.getBoundingClientRect();
   if(box.bottom<=top||box.top>=bottom||box.right<=lo||box.left>=hi)return;
   if(b-a<=2||(box.top>=top&&box.bottom<=bottom&&box.left>=lo&&box.right<=hi)){
    out+=n.data.slice(a,b);return;
   }
   let mid=(a+b)>>1;
   if(n.data.charCodeAt(mid)>=0xdc00&&n.data.charCodeAt(mid)<=0xdfff)mid++;
   collect(a,mid);collect(mid,b);
  }
  collect(0,n.length);
 }
 return out.trim().slice(0,4000);
}
// Only create trusted elements. Model text, including HTML examples, stays literal.
function prose(parent,text){
 const citation=/\[(\d{1,2})\]/g;
 let last=0;
 for(const m of text.matchAll(citation)){
  if(!refs[Number(m[1])-1])continue;
  const mark=document.createElement('span');
  mark.className='co-cite';
  mark.textContent=m[0];
  parent.append(text.slice(last,m.index),mark);
  last=m.index+m[0].length;
 }
 parent.append(text.slice(last));
}
function inline(parent,line,streaming){
 const tokens=/`([^`]*)`|\*\*(\S(?:.*?\S)?)\*\*/g;
 let last=0;
 for(const match of line.matchAll(tokens)){
  prose(parent,line.slice(last,match.index));
  const node=document.createElement(match[1]!==undefined?'code':'b');
  if(match[1]!==undefined)node.textContent=match[1];
  else inline(node,match[2],false);
  parent.append(node);
  last=match.index+match[0].length;
 }
 let tail=line.slice(last);
 if(streaming)tail=tail.replace(/`(?=[^`]*$)|\*\*(?=\S|$)|\*$/g,'');
 prose(parent,tail);
}
function draw(streaming=false){
 const body=$('.co-body'),scroll=body.scrollTop;
 const lead=$('.co-lead');
 lead.replaceChildren();
 detail.replaceChildren();
 let parent=lead,block=null,paragraph=null;
 const lines=reply.trim().split(/\r?\n/);
 lines.forEach((line,i)=>{
  if(/^\s*```/.test(line)){
   if(block)block=null;
   else{
    paragraph=null;
    block=document.createElement('pre');
    parent.append(block);
   }
   return;
  }
  if(block){
   if(streaming&&i===lines.length-1&&/^`{1,2}$/.test(line))return;
   block.append(line+(i<lines.length-1?'\n':''));
   return;
  }
  if(!line.trim()){
   if(parent===lead&&lead.textContent.trim())parent=detail;
   paragraph=null;
   return;
  }
  if(!paragraph){
   paragraph=document.createElement('div');
   paragraph.className='co-para';
   parent.append(paragraph);
  }else paragraph.append('\n');
  const heading=line.match(/^#{1,6}\s+(.+)/);
  const target=heading?document.createElement('b'):paragraph;
  if(heading)paragraph.append(target);
  inline(target,heading?heading[1]:line.replace(/^[-*]\s+/,'• '),streaming&&i===lines.length-1);
 });
 if(!lead.textContent)lead.textContent='正在思考…';
 body.scrollTop=scroll;
 more.hidden=!detail.textContent.trim();
 more.setAttribute('aria-expanded',String(!detail.hidden));
 place();
}
more.onclick=()=>{
 detail.hidden=!detail.hidden;
 more.setAttribute('aria-expanded',String(!detail.hidden));
 $('.co-body').scrollTop=0;
 more.textContent=detail.hidden?'展开详解':'只看结论';
 place();
};
function plainReply(){
 return Array.from(el.querySelectorAll('.co-para,.co-body pre'),node=>node.textContent).map(s=>s.trim()).filter(Boolean).join('\n\n');
}
save.onclick=()=>{
 const notes=document.querySelector('.pk-read textarea');
 const citations=refs.map((row,i)=>sourceLabel(row,i)+' '+sourceURL(row)).join('\n');
 const text=notes.value+(notes.value?'\n\n':'')+question+'\n'+plainReply()+(citations?'\n\n检索原文\n'+citations:'');
 notes.value=text;
 notes.dispatchEvent(new Event('input',{bubbles:true}));
 try{
  if(JSON.parse(localStorage.getItem('peak.note.'+reader.dataset.book+'.'+reader.dataset.chapter))!==text)throw Error();
  save.disabled=true;save.textContent='已存入笔记';
 }catch{notice('笔记未保存，请检查设备存储')}
};
async function stream(response,onText,onSources){
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let buffer='';
 while(true){
  const {value,done}=await reader.read();
  if(done)throw Error('回答中断，请重试');
  buffer+=decoder.decode(value,{stream:true});
  const lines=buffer.split('\n');buffer=lines.pop();
  for(const line of lines){
   const item=JSON.parse(line);
   if(item.error)throw Error('回答未完成，请稍后重试');
   if(item.done)return;
   if(item.sources)onSources(item.sources,item.warnings||[]);
   if(item.text)onText(item.text);
  }
 }
}
send.onclick=async()=>{
 const q=input.value.trim();
 if(!q||pending||voice)return;
 input.blur();
 if(!locked)locked=visibleText();
 if(!locked){notice('请滚动到正文后再提问，也可以长按选文');return}
 const excerpt=[reader.dataset.bookTitle,reader.dataset.chapterTitle,locked,previous&&'本次问答（按时间顺序）：'+previous].join('\n').slice(0,6000);
 const job=pending=new AbortController();
 const timeout=setTimeout(()=>job.abort(),60000);
 clearSources();review.disabled=true;question=q;reply='';card.hidden=false;save.disabled=true;save.textContent='存入笔记';
 detail.hidden=false;more.textContent='只看结论';
 $('.co-body').scrollTop=0;$('.co-question').textContent=q;
 input.value='';input.placeholder='正在回答…';notice();resize();draw();
 try{
  const r=await fetch('/api/reading-help',{method:'POST',headers:{'Content-Type':'application/json','X-Reading':'1'},
   body:JSON.stringify({mode:'screen',question:q,excerpt,book:reader.dataset.book,chapter:reader.dataset.chapter,compare:scope?.value||undefined}),signal:job.signal,cache:'no-store'});
  if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'暂时无法回答，请重试');
  if(r.headers.get('Content-Type')?.includes('ndjson')){
   await stream(r,part=>{if(job===pending){reply+=part;draw(true)}},(rows,warnings)=>{if(job===pending)showSources(rows,warnings)});
  }else{
   const data=await r.json();if(job!==pending)return;
   reply=data.answer||'';
  }
  if(job!==pending)return;
  if(!reply.trim())throw Error('未收到回答，请重新发送');
  draw();
  turns.push(question+'\n'+plainReply().slice(0,360));
  if(turns.length>4)turns.shift();
  previous=turns.join('\n').slice(-1700);
  review.disabled=false;
  save.disabled=false;input.placeholder='继续追问…';
 }catch(e){
  if(job!==pending)return;
  if(!reply)card.hidden=true;
  if(!input.value)input.value=q;
  input.placeholder='问 DeepSeek…';
  notice(e.name==='AbortError'?'回答超时，请重试':e instanceof TypeError?'网络不可用，请重试':e.message);
 }finally{
  clearTimeout(timeout);
  if(job===pending){pending=null;resize()}
 }
};

const record=$('.co-record'),wave=$('.co-wave'),stop=$('[data-stop]');
for(let n=0;n<22;n++)wave.append(document.createElement('i'));
function cancelVoice(){
 if(!voice)return;
 const v=voice;voice=null;notice();
 clearInterval(v.timer);clearTimeout(v.timeout);
 if(v.browser){try{v.browser.abort()}catch{}}
 else native?.readerVoice?.(v.id,'cancel');
 record.hidden=true;$('.co-input').hidden=false;
 resize();
}
function limit(ms){
 const v=voice;
 clearTimeout(v.timeout);
 v.timeout=setTimeout(()=>{
  if(voice!==v)return;
  if(v.ready&&!v.waiting&&!v.browser&&native?.versionCode?.()>=13){
   clearInterval(v.timer);
   native.readerVoice(v.id,'hold');
   $('time').textContent='1:00';wave.hidden=true;
   notice('录音已满一分钟，点对号转写或取消');
  }else if(v.ready&&!v.waiting)stop.click();
  else{cancelVoice();notice('语音识别超时，原问题已保留')}
 },ms);
}
window.peakVoicePending=id=>voice?.id===id&&!panel.hidden;
window.peakVoiceEvent=(id,type,value)=>{
 if(!voice||voice.id!==id)return;
 const v=voice;
 if(type==='ready'&&!v.ready&&!v.waiting){
  v.ready=true;stop.disabled=false;limit(60000);
  const start=Date.now();
  const tick=()=>{
   const s=Math.floor((Date.now()-start)/1000);
   $('time').textContent='0'+Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  };
  tick();v.timer=setInterval(tick,500);
 }else if(type==='level'&&!v.waiting){
  const bar=wave.firstElementChild;
  bar.style.height=clamp((Number(value)-1)*3,3,31)+'px';wave.append(bar);
 }else if(type==='waiting'&&!v.waiting){
  notice();v.waiting=true;stop.disabled=true;clearInterval(v.timer);
  $('time').textContent='转写中…';wave.hidden=true;limit(v.browser?12000:105000);
 }else if(['result','error','cancel'].includes(type)){
  cancelVoice();
  if(type==='error'){
   const legacy=value?.includes('系统语音识别')||value?.includes('系统没有语音识别');
   notice(legacy?'请在「我的」更新至 1.12，使用与 Remote 相同的 Mac 语音转写':value);
  }
  if(type==='result'){
   const text=(value||'').trim();
   if(!text)return notice('没听清，请再说一次');
   if((input.value+text).length>400)return notice('合计超过 400 字，请缩短问题再试');
   input.value+=text;resize();
  }
 }
};
$('[data-cancel]').onclick=cancelVoice;
stop.onclick=()=>{
 if(!voice||voice.waiting)return;
 const v=voice;
 window.peakVoiceEvent(v.id,'waiting');
 if(v.browser)v.browser.stop();else native.readerVoice(v.id,'stop');
};
mic.onclick=()=>{
 if(pending||voice)return;
 notice();
 const BrowserSpeech=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!native?.readerVoice&&(native||!BrowserSpeech)){
  input.focus();
  return notice(native?'请更新至 1.12，或使用输入法语音':'浏览器不支持语音识别，请使用输入法语音');
 }
 document.querySelector('.listen-panel:not([hidden]) [data-close]')?.click();
 input.blur();
 const id=Date.now().toString(36)+'_'+Math.random().toString(36).slice(2);
 voice={id};
 $('.co-input').hidden=true;record.hidden=false;wave.hidden=false;
 for(const bar of wave.children)bar.style.height='3px';
 stop.disabled=true;$('time').textContent='准备中…';place();limit(20000);
 const emit=(type,value)=>window.peakVoiceEvent(id,type,value);
 try{
  if(native?.readerVoice)return native.readerVoice(id,'start');
  const rec=voice.browser=new BrowserSpeech();
  rec.lang='zh-CN';rec.interimResults=false;
  rec.onstart=()=>emit('ready');
  rec.onresult=e=>emit('result',e.results[0][0].transcript);
  rec.onerror=()=>emit('error','识别失败，请检查麦克风权限或使用输入法语音');
  rec.onend=()=>emit('error','没有听清，请再试一次');
  rec.start();
 }catch{emit('error','语音输入不可用，请使用输入法语音')}
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelVoice()});
})();
