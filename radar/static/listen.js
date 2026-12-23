// Chapter narration. Unlock audio in the tap handler, prefetch just one segment.
(()=>{
'use strict';
const btn=document.getElementById('voice'),reader=document.querySelector('.reader[data-chapter]');
if(!btn||!reader)return;
const get=(key,f)=>{try{return JSON.parse(localStorage.getItem(key))??f}catch{return f}};
const save=(key,v)=>{try{localStorage.setItem(key,JSON.stringify(v))}catch{}};
const key='listen.'+reader.dataset.book+'.'+reader.dataset.chapter;
const panel=document.createElement('section');
panel.className='listen-panel';panel.hidden=true;
panel.innerHTML=`<div class="listen-caption"><strong>听本章</strong><span role="status"></span><button data-close aria-label="停止并收起">×</button></div>
<p class="listen-line"></p><input type="range" min="1" step="1" aria-label="听书段落">
<div class="listen-transport"><button data-prev>上一段</button><button data-play>播放</button><button data-next>下一段</button></div>
<div class="listen-options"><select aria-label="声音"><option value="ai">AI 自然声</option></select>
<select aria-label="朗读速度"><option>0.8</option><option>1</option><option>1.2</option><option>1.5</option><option>1.8</option></select>
<select aria-label="朗读定时" id="sleep-read"><option value="0">不限时</option><option value="15">15 分钟</option><option value="30">30 分钟</option><option value="60">60 分钟</option></select></div>
<small>AI 语音由私人服务器联网生成，按段保存本机听书进度。</small>`;
btn.closest('.pk-read').after(panel);
const $=s=>panel.querySelector(s);
const slider=$('input'),status=$('[role=status]'),play=$('[data-play]');
const [voice,rate,sleep]=panel.querySelectorAll('select');
for(const opt of rate.options){opt.value=opt.text;opt.text+='×'}
rate.value=get('listen.rate','1');sleep.value=get('library.timer','0');
const synth=window.speechSynthesis;
function voices(){
 if(!synth||!window.SpeechSynthesisUtterance)return;
 const selected=get('listen.voice','ai');
 const local=synth.getVoices().filter(v=>v.localService&&/^zh/i.test(v.lang));
 voice.length=1;
 for(const v of local)voice.add(new Option(v.name,v.voiceURI));
 if([...voice.options].some(o=>o.value===selected))voice.value=selected;
}
voices();synth?.addEventListener?.('voiceschanged',voices);
let parts=[],index=0,active=false,paused=false,generation=0,ctx,source,utterance,timer;
const cache=new Map();
function split(){
 const copy=document.querySelector('.book-content').cloneNode(true);
 copy.querySelectorAll('script,style,pre,svg,math,button,[aria-hidden=true]').forEach(n=>n.remove());
 copy.querySelectorAll('p,li,h1,h2,h3,h4,br,blockquote,tr').forEach(n=>n.after('\n'));
 for(const line of copy.textContent.split(/\n+/)){
  let rest=line.replace(/\s+/g,' ').trim();
  while(rest){
   const chars=Array.from(rest),limit=parts.length?54:32;
   let cut=Math.min(chars.length,limit);
   if(chars.length>limit){
    const window=chars.slice(0,limit).join('');
    const pos=Math.max(...Array.from('。！？；，、：,;.!?').map(c=>window.lastIndexOf(c)));
    if(pos>=10)cut=Array.from(window.slice(0,pos+1)).length;
   }
   const text=chars.slice(0,cut).join('').trim();
   if(/[\p{L}\p{N}]/u.test(text)){
    const last=parts.length-1;
    if(last>=0&&parts[last].length<10&&parts[last].length+text.length<66){
     parts[last]+=(/[。！？!?]$/.test(parts[last])?' ':'。')+text;
    }else parts.push(text);
   }
   rest=chars.slice(cut).join('').trim();
  }
 }
 index=Math.max(0,Math.min(parts.length-1,Number(get(key,0))||0));
 slider.max=String(parts.length||1);
}
function draw(message){
 status.textContent=message||('第 '+(index+1)+' / '+parts.length+' 段');
 $('.listen-line').textContent=parts[index]||'本章没有可朗读的文字。';
 slider.value=index+1;
 $('[data-prev]').disabled=index===0;
 $('[data-next]').disabled=index>=parts.length-1;
 play.disabled=!parts.length;
 play.textContent=active&&!paused?'暂停':index||paused?'继续':'播放';
 btn.textContent=panel.hidden?'听本章':'收起听书';
}
function resetTimer(){
 clearTimeout(timer);
 if(+sleep.value&&active)timer=setTimeout(()=>{stop();draw('定时结束')},+sleep.value*60000);
}
function stop(){
 generation++;active=paused=false;clearTimeout(timer);
 for(const job of cache.values())job.abort.abort();
 cache.clear();
 if(source){source.onended=null;source.stop();source=null}
 if(utterance){utterance.onend=utterance.onerror=null;synth.cancel();utterance=null}
}
function clip(i){
 if(cache.has(i))return cache.get(i).promise;
 const abort=new AbortController();
 const timeout=setTimeout(()=>abort.abort(),45000);
 const promise=fetch('/api/reading-voice',{method:'POST',headers:{'Content-Type':'application/json','X-Reading':'1'},
  body:JSON.stringify({text:parts[i],speed:+rate.value}),signal:abort.signal,cache:'no-store'})
 .then(async r=>{
  if(!r.ok)throw Error();
  return ctx.decodeAudioData(await r.arrayBuffer());
 }).finally(()=>clearTimeout(timeout));
 cache.set(i,{abort,promise});
 return promise;
}
function fail(id){
 if(generation!==id)return;
 stop();draw(navigator.onLine?'语音暂不可用，请重试或换声音':'当前离线，请联网或选设备语音');
}
function advance(id){
 if(id!==generation)return;
 source=null;utterance=null;cache.delete(index);
 if(index===parts.length-1){
  stop();index=0;save(key,0);draw('本章已播完');return;
 }
 index++;save(key,index);draw();
 if(!paused)run(id);
}
async function run(id){
 try{
  if(voice.value!=='ai'){
   utterance=new SpeechSynthesisUtterance(parts[index]);
   utterance.voice=synth.getVoices().find(v=>v.voiceURI===voice.value&&v.localService);
   if(!utterance.voice)throw Error();
   utterance.lang=utterance.voice.lang;utterance.rate=+rate.value;
   utterance.onend=()=>advance(id);utterance.onerror=()=>fail(id);
   synth.speak(utterance);return;
  }
  ctx??=new AudioContext();
  if(ctx.state!=='running')await ctx.resume();
  if(generation!==id)return;
  if(!cache.has(index))draw('正在生成语音…');
  const buffer=await clip(index);
  if(generation!==id)return;
  source=ctx.createBufferSource();source.buffer=buffer;
  source.connect(ctx.destination);source.onended=()=>advance(id);
  source.start();draw(paused?'已暂停':'');
  const next=index+1;
  if(next<parts.length)clip(next).catch(()=>{if(id===generation)cache.delete(next)});
 }catch{fail(id)}
}
function start(){
 if(!parts.length)return;
 active=true;paused=false;resetTimer();draw();run(++generation);
}
function jump(to){
 const resume=active&&!paused;
 stop();index=Math.max(0,Math.min(parts.length-1,to));save(key,index);draw();
 if(resume)start();
}
function close(){
 stop();panel.hidden=true;draw();
 if(ctx){ctx.close().catch(()=>{});ctx=null}
}
btn.onclick=()=>{
 if(!panel.hidden)return close();
 if(!parts.length)split();
 panel.hidden=false;draw();start();
};
$('[data-close]').onclick=close;
play.onclick=()=>{
 if(!active)return start();
 paused=!paused;
 if(utterance){if(paused)synth.pause();else synth.resume()}
 else if(ctx){
  const id=generation;
  (paused?ctx.suspend():ctx.resume()).catch(()=>fail(id));
  if(!paused&&!source&&!cache.has(index))run(id);
 }
 draw(paused?'已暂停':'');
};
$('[data-prev]').onclick=()=>jump(index-1);
$('[data-next]').onclick=()=>jump(index+1);
slider.onchange=()=>jump(+slider.value-1);
rate.onchange=()=>{
 save('listen.rate',rate.value);
 if(active)jump(index);
};
voice.onchange=()=>{save('listen.voice',voice.value);jump(index)};
sleep.onchange=()=>{save('library.timer',sleep.value);resetTimer()};
window.addEventListener('pagehide',close);
})();
