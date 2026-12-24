// Local reading tools. Keep transcript, highlights, and per-book sync opt-in separate.
(()=>{
'use strict';
function get(key, fallback={}){
 try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}
}
const reader=document.querySelector('.reader[data-chapter]');
const valid=/^[a-zA-Z0-9_-]+$/;
function chapterNotes(){
 const names=get('radar.reading.v1'), rows=[];
 try{
  for(const key of Object.keys(localStorage)){
   const m=/^peak\.note\.([\w-]+)\.([\w-]+)$/.exec(key);
   if(!m)continue;
   const [,book,chapter]=m, text=get(key,'');
   if(typeof text!=='string'||!text.trim())continue;
   const name=names[book]?.title||Object.values(window.readingList||{}).flat().find(b=>b[4]===book)?.[0]||book;
   const title=names[book]?.last===chapter&&names[book].lastTitle||chapter;
   rows.push({book,chapter,name,title,text});
  }
 }catch{}
 return rows.sort((a,b)=>a.name.localeCompare(b.name,'zh')||a.chapter.localeCompare(b.chapter));
}
function checkComplete(){
 if(!reader)return;
 const {book,bookTitle:title,main}=reader.dataset;
 const finished=get('radar.reading.v1')[book]?.chapters;
 if(!main||!main.split(',').every(ch=>finished?.[ch]))return;
 const key='peak.growth.v1', state=get(key,null);
 try{if(!state&&localStorage.getItem(key)!==null)return}catch{return}
 const data=state||{};
 const prior=data.books?.[title];
 if((prior?.slug===book||!prior?.slug)&&prior?.status==='读完')return;
 if(data.editions?.[book]?.status==='读完')return;
 const btn=document.getElementById('mark-read');
 if(!btn||document.getElementById('finish-book'))return;
 const finish=document.createElement('button');
 finish.id='finish-book';finish.className='btn primary';
 finish.textContent='确认整本读完，计入本月';
 finish.onclick=()=>{
  try{
   const latest=JSON.parse(localStorage.getItem(key)||'{}');
   const current=get('radar.reading.v1')[book]?.chapters;
   if(!main.split(',').every(ch=>current?.[ch])){finish.remove();return}
   const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
   latest.books||={};latest.editions||={};
   const record={title,slug:book,status:'读完',finished:day};
   latest.editions[book]=record;
   const same=Object.values(window.readingList||{}).flat().find(b=>b[0]===title);
   const imports=(get('library.picks').imports||[]).filter(b=>b.title===title);
   if(!Object.hasOwn(Object.prototype,title)&&(!same?.[4]||same[4]===book)&&imports.length<=1&&
      (!latest.books[title]?.slug||latest.books[title].slug===book)){
    latest.books[title]={...latest.books[title],...record};
   }
   localStorage.setItem(key,JSON.stringify(latest));
   finish.disabled=true;finish.textContent='已计入本月';
  }catch{finish.textContent='保存失败，点此重试'}
 };
 btn.after(finish);
}
function jobText(job={}){
 if(job.stale)return '暂无近期回执';
 return {connected:'已连接',running:'处理中',ok:'本轮完成',timeout:'超时，下轮重试',volume:'外接盘暂不可读，检查连接及授权',
   failed:'本轮失败，下轮重试',busy:'其他任务处理中',deferred:'等待错峰'}[job.state]||'待确认';
}
window.PeakReading={checkComplete,chapterNotes,valid,jobText};
if(!reader)return;
document.addEventListener('DOMContentLoaded',()=>{
 const mark=document.getElementById('mark-read');
 mark?.addEventListener('click',()=>{
  if(mark.getAttribute('aria-pressed')!=='true')document.getElementById('finish-book')?.remove();
 });
 checkComplete();
 const blocks=Array.from(reader.querySelectorAll('.book-content pre'));
 if(!blocks.length)return;
 const tools=document.querySelector('.pk-read');
 const wrap=document.createElement('button');
 function toggle(on){
  reader.classList.toggle('wrap-code',on);
  wrap.setAttribute('aria-pressed',String(on));
  wrap.textContent=on?'原始排版':'代码折行';
 }
 toggle(get('peak.code.wrap',true));
 wrap.onclick=()=>{
  toggle(!reader.classList.contains('wrap-code'));
  try{localStorage.setItem('peak.code.wrap',JSON.stringify(reader.classList.contains('wrap-code')))}catch{}
 };
 tools.querySelector('details').before(wrap);
 const dialog=document.createElement('dialog');
 dialog.className='code-view';
 dialog.innerHTML='<header><strong>查看代码</strong><button>复制原文</button><button>关闭</button></header><pre dir="ltr"></pre>';
 document.body.append(dialog);
 const [copy,close]=dialog.querySelectorAll('button'), source=dialog.querySelector('pre');
 close.onclick=()=>dialog.close();
 copy.onclick=async()=>{
  try{await navigator.clipboard.writeText(source.textContent);copy.textContent='已复制'}
  catch{copy.textContent='请长按复制'}
 };
 for(const block of blocks){
  const expand=document.createElement('button');
  expand.className='expand-code';expand.textContent='放大代码';
  expand.onclick=()=>{
   source.textContent=block.textContent;copy.textContent='复制原文';
   dialog.showModal();source.scrollTop=0;
  };
  block.before(expand);
 }
});
})();
