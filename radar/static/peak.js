(()=>{
'use strict';
const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function read(k,f={}){try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}}
function write(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch{alert('设备存储不可用，未保存。');return false}}
const reader=$('.reader[data-chapter]');
if(reader){
 const key='peak.note.'+reader.dataset.book+'.'+reader.dataset.chapter;
 const t=document.createElement('section');t.className='pk-read';
 t.innerHTML='<div><button id="smaller">字−</button><button id="larger">字＋</button></div><button id="voice">听本章</button><details><summary>本章笔记</summary><textarea placeholder="记下一个想法，自动保存在此设备"></textarea></details>';
 $('.book-content').before(t);
 let size=read('peak.size',17);
 function resize(by){size=Math.min(27,Math.max(14,size+by));reader.style.setProperty('--readsize',size+'px');write('peak.size',size)}
 resize(0);$('#smaller').onclick=()=>resize(-1);$('#larger').onclick=()=>resize(1);
 const notes=t.querySelector('details');notes.id='chapter-notes';
 if(location.hash==='#chapter-notes'){notes.open=true;requestAnimationFrame(()=>notes.scrollIntoView())}
 const area=t.querySelector('textarea');area.value=read(key,'');area.oninput=()=>write(key,area.value);

}
const app=$('#peak-app');if(!app){versionSummary();return}
let tab='github',span='weekly',q='',data={boards:{}},brief={},saved=read('peak.saved',{}),funds=read('peak.funds',[]),items=[],page=0;
const fmt=n=>Number(n).toLocaleString('en-US'),link=(url,title)=>'<a class="ext" href="'+esc(url)+'">'+esc(title)+' ↗</a>';
const heading=(t,u,l)=>'<div class="lineup heading"><h2>'+t+'</h2><a href="'+u+'">'+l+' →</a></div>';
const category = r => r.url.startsWith('https://skills.sh/')?'skills':
 r.url.startsWith('https://registry.modelcontextprotocol.io/')?'mcp':'github';
const docLabels = {'readme':'Mac · README','skill-file':'Mac · SKILL.md',
 'public-readme':'公开 README','skill-page':'技能详情页','registry':'MCP 注册表','description':'仅仓库简介'};
const insight = r => data.insights?.[r.url] || r.insight || {};
const daily = r => category(r)==='github' && (brief.repos||[]).find(x=>x.full_name===r.repo);
const summary = r => insight(r).summary || daily(r)?.ai_tagline || daily(r)?.what || r.desc || '资料不足，功能待核实';
const allowedSource = url => /^https:\/\/(github\.com|skills\.sh|registry\.modelcontextprotocol\.io|raw\.githubusercontent\.com)\//.test(url);
const safeSource = (url,title) => allowedSource(url)?link(url,title):'';
let group='', connections=new Map(), trials=read('peak.trials.v1',{}), offline=false;
function connect(){
 connections=new Map();
 for(const row of [...Object.values(data.boards).flat(),...(data.mcps||[])]){
   if(!row.repo)continue;
   const k=row.repo.toLowerCase();
   if(!connections.has(k))connections.set(k,new Map());
   connections.get(k).set(row.url,row);
 }
}
function mark(r){
 return '<button class="mark '+(saved[r.url]?'on':'')+'" data-idx="'+(items.push(r)-1)+'" aria-label="收藏 '+esc(r.name)+'" aria-pressed="'+!!saved[r.url]+'"><svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4Z"/></svg></button>';
}
function evidence(a){
 const d=a.deep;
 if(d?.review)return '已核对源码片段';
 if(d?.files?.length)return d.structure?'源码结构分析':'源码索引解读';
 return docLabels[a.kind]||'公开资料';
}
function row(r,i){
 const type=category(r), sk=type==='skills', mcp=type==='mcp', a=insight(r);
 const metric=mcp?'MCP · '+(r.modes||[]).join(' / '):(tab==='picks'?(sk?'Skill · ':'项目 · '):'')+(sk?'安装 ':'★ +')+fmt(r.n);
 const pos=mcp||page==='mine'||tab==='picks'?'':String(i+1).padStart(2,'0')+'　';
 const tag=sk&&!r.repo?'独立网站 · '+r.tag:r.tag;
 const idx=items.length;
 return '<article class="tool-card"><div class="lineup"><small>'+pos+esc(metric)+'</small>'+
    (a.group?'<span class="tagx">'+esc(a.group)+'</span>':'')+mark(r)+'</div>'+
    '<button type="button" class="tool-entry" data-read="'+idx+'" aria-haspopup="dialog">'+
    '<strong>'+esc(r.name)+'</strong><span class="purpose">'+esc(summary(r))+'</span>'+
    (tab==='picks'?'<span class="picked-example">'+esc(a.example)+'</span>':'')+
    '<span class="tool-tail"><small>'+esc(tag)+' · '+esc(evidence(a))+'</small>'+
    '<span>'+(a.deep?'阅读详解':'查看资料')+' →</span></span></button></article>';
}
const report=document.createElement('dialog');
report.className='tool-report';
report.setAttribute('aria-labelledby','report-title');
document.body.append(report);
let currentTool;
function openReport(r,push=true){
 const a=insight(r), d=a.deep||{}, type=category(r), mcp=type==='mcp', sk=type==='skills';
 const related=Array.from(connections.get(r.repo?.toLowerCase())?.values()||[]).filter(x=>x.url!==r.url);
 const kind=mcp?'MCP':sk?'Skill':'开源项目';
 const label=evidence(a);
 const section=(title,value)=>value?'<section><h3>'+title+'</h3><p>'+esc(value)+'</p></section>':'';
 const files=(d.files||[]).map(f=>safeSource('https://github.com/'+r.repo+'/blob/'+a.rev+'/'+f.path+'#L'+f.line,
    (f.label?f.label+' · ':'')+f.path.split('/').pop()+':'+f.line)).join('');
 const source=a.guide||a.ref;
 const action='<button data-add aria-pressed="'+!!saved[r.url]+'">'+(saved[r.url]?'已收藏':'收藏')+'</button>';
 currentTool=r;
 report.innerHTML='<header><button data-back autofocus>‹ 返回</button><span>'+kind+'详解</span>'+action+'</header>'+
  '<main><div class="report-lead"><small>'+esc(a.group||kind)+'　/　'+esc(label)+(d.thinking==='high'?' · 深度思考':'')+'</small>'+
  '<h2 id="report-title">'+esc(r.name)+'</h2><p>'+esc(summary(r))+'</p></div>'+
  (a.deep?'':'<p class="report-note">这条目前只有简要资料，尚未生成详解。</p>')+
  section('适合谁',d.audience)+section('使用条件',a.needs||daily(r)?.ai_usage)+
  section('第一步怎么试',a.example)+section('解决什么问题',d.problem)+
  section('一次完整的使用场景',d.workflow||daily(r)?.ai_detail)+
  section(d.review?'源码里的关键设计':d.files?.length?'从源码结构看实现':sk?'技能如何组织任务':'工作方式',d.design)+
  (files?'<div class="report-files"><b>对应代码 · '+esc(a.rev?.slice(0,8))+'</b>'+files+'</div>':'')+
  section('什么时候值得用',d.tradeoff)+
  section('做独立产品可以借鉴什么',d.lesson)+section('使用前要知道',d.limits)+
  '<section class="report-sources"><h3>资料与出处</h3><small>'+esc(docLabels[a.kind]||'公开资料')+
  (d.review?' · 已核对所列代码片段':d.model?' · DeepSeek Flash 解读':'')+
  (d.thinking==='high'?(d.review?' · 选型建议由 DeepSeek Flash 深度思考生成':' · 高强度思考'):'')+
  (d.structure?' · 本地静态提取函数范围、调用标识及控制结构，词法线索需复核':d.files?.length&&!d.review?' · 静态抽取文件与函数标识':'')+
  (a.rev?' · 归档 '+esc(a.rev.slice(0,8)):'')+(mcp?' · v'+esc(r.version):'')+
  (d.at?' · '+esc(d.at.slice(0,10)):'')+(a.previous||r.previous?' · 沿用上次资料':'')+
  '。未运行验证。</small>'+safeSource(r.url,mcp?'注册记录':sk?'技能原文':'项目主页')+
  (source!==r.url?safeSource(source,'查看说明文档'):'')+
  (r.source!==r.url?safeSource(r.source,sk||mcp?'源仓库':'榜单来源'):'')+
  (r.desc?'<details><summary>原始简介</summary><p>'+esc(r.desc)+'</p></details>':'')+'</section>'+
  (related.length?'<section><h3>同仓项目与技能</h3>'+related.map(x=>
    '<div class="relative-tool">'+safeSource(x.url,x.name)+'<p>'+esc(summary(x))+'</p></div>').join('')+'</section>':'')+'</main>';
 if(push)history.pushState({tool:r.url},'',location.href);
 document.body.classList.add('reading-tool');
 report.showModal();
 report.scrollTop=0;
}
function hideReport(){
 report.close();
 document.body.classList.remove('reading-tool');
 currentTool=null;
}
function leaveReport(){
 if(history.state?.tool)history.back();else hideReport();
}
report.oncancel=e=>{e.preventDefault();leaveReport()};
report.onclick=e=>{
 if(e.target.closest('[data-back]'))return leaveReport();
 const add=e.target.closest('[data-add]');
 if(add&&currentTool){
   const r=currentTool;
   toggleSaved(r);
   add.textContent=saved[r.url]?'已收藏':'收藏';
   add.setAttribute('aria-pressed',!!saved[r.url]);
   if(page==='mine')mine();
   else if(page==='discover')list();
 }
};
window.addEventListener('popstate',e=>{
 if(report.open)hideReport();
 const r=e.state?.tool&&items.find(x=>x.url===e.state.tool);
 if(r)openReport(r,false);
});
function toggleSaved(r){
 if(saved[r.url])delete saved[r.url];
 else saved[r.url]={...r,insight:insight(r)};
 if(!write('peak.saved',saved)){saved=read('peak.saved',{});return}
 RadarUpdates.toast(saved[r.url]?'已加入「我的收藏」':'已取消收藏',1400);
}
const rows=a=>'<div class="sheet">'+(a.length?a.map(row).join(''):'<div class="emptyx">暂无记录</div>')+'</div>';
function book(){
 const records=read('peak.growth.v1').books||{};
 const last=Object.entries(read('radar.reading.v1')).filter(([id,b])=>
   b?.last&&PeakReading.valid.test(id)&&PeakReading.valid.test(b.last)&&
   !['暂时搁置','不感兴趣','读完'].includes(records[b.title]?.status)).sort((a,b)=>b[1].at-a[1].at)[0];
 if(!last)return '';
 const [slug,b]=last;
 const point=b.pos?.[b.last]?.p;
 const pct=Number.isFinite(point)?' · 本章 '+Math.max(0,Math.min(100,Math.round(point)))+'%':'';
 return '<a class="bookbit home-book" href="/reader/'+encodeURIComponent(slug)+'/'+encodeURIComponent(b.last)+'.html">'+
   peakCover(b.title,slug.startsWith('local-'))+'<span class="grow"><small>继续阅读'+pct+'</small><strong>'+esc(b.title)+'</strong>'+
   esc(b.lastTitle||b.last)+'</span>→</a>';
}
function chips(k,arr,current){return '<div class="chipsx filter-'+k+'">'+arr.map(([v,l])=>'<button aria-pressed="'+(current===v)+'" class="'+(current===v?'on':'')+'" data-'+k+'="'+v+'">'+l+'</button>').join('')+'</div>'}
// 按当前周榜顺序各取一个相关工具，保留真实来源，并避免同仓占满推荐。
function picks(){
 const repos=new Set(), result=[];
 const pool=[...(data.boards['github-weekly']||[]),...(data.boards['skills-weekly']||[]),...(data.mcps||[])];
 for(const [type,g] of [['github','视频创作'],['skills','产品设计'],['mcp','自动化'],
                         ['skills','写作阅读'],['github','学习资料'],['skills','视频创作'],['mcp','开发工具']]){
   const row=pool.find(r=>category(r)===type && !repos.has(r.repo||r.url) && insight(r).group===g && insight(r).example);
   if(row){result.push(row);repos.add(row.repo||row.url)}
 }
 return result;
}
let rankingsLoading=true,requested=false,limit=20,restoreY=0;
const viewKey='peak.discovery.v2';
let views={};
try{views=JSON.parse(sessionStorage.getItem(viewKey))||{}}catch{}
function saveView(){
 if(page!=='discover')return;
 views.tab=tab;
 views[tab]={span,q,group,limit,y:restoreY};
 try{sessionStorage.setItem(viewKey,JSON.stringify(views))}catch{}
}
function selectView(next){
 tab=['github','skills','mcp','picks'].includes(next)?next:'github';
 const v=views[tab]||{};
 span=['weekly','monthly','daily'].includes(v.span)?v.span:'weekly';
 q=typeof v.q==='string'?v.q:'';
 group=typeof v.group==='string'?v.group:'';
 limit=Math.min(100,Math.max(20,Number(v.limit)||20));
 restoreY=Math.max(0,Number(v.y)||0);
}
let saveTimer;
window.addEventListener('scroll',()=>{
 if(page!=='discover'||rankingsLoading||report.open)return;
 restoreY=scrollY;clearTimeout(saveTimer);saveTimer=setTimeout(saveView,160);
},{passive:true});
window.addEventListener('pagehide',saveView);
function restoreList(){
 if(rankingsLoading)return;
 const y=restoreY;
 requestAnimationFrame(()=>{if(page==='discover'&&!report.open)scrollTo({top:y,behavior:'instant'})});
}
function filter(){
 limit=20;restoreY=0;saveView();list();
}

function list(){
 if(rankingsLoading&&!data.time){
   $('#list').innerHTML='<div class="sheet emptyx" role="status">正在加载榜单…</div>';
   return;
 }
 items=[];
 const all=tab==='picks'?picks():tab==='mcp'?data.mcps||[]:data.boards[tab+'-'+span]||[];
 const groups=[...new Set(all.map(r=>insight(r).group).filter(Boolean))];
 if(!groups.includes(group))group='';
 $('#tool-group').innerHTML='<option value="">全部用途</option>'+groups.map(g=>
    '<option '+(g===group?'selected':'')+'>'+esc(g)+'</option>').join('');
 const stamp=tab==='mcp'?all[0]?.checked?.replace('T',' '):data.time;
 const matched=all.map((r,i)=>({r,i})).filter(({r})=>{
   const a=insight(r);
   return (!group||a.group===group)&&[r.name,r.tag,r.repo,r.desc,summary(r),a.group,a.example,a.needs]
     .join(' ').toLowerCase().includes(q.toLowerCase());
 });
 $('#list').innerHTML='<small class="rank-count">共 '+matched.length+' 项　·　'+(offline?'本机缓存 ':'')+esc(stamp||'待同步')+'</small>'+
    (matched.length?'<div class="sheet">'+matched.slice(0,limit).map(({r,i})=>row(r,i)).join('')+'</div>'+
     (matched.length>limit?'<button class="load-tools" data-load>再看 '+Math.min(matched.length-limit,20)+' 项 ↓</button>':''):
    '<div class="sheet emptyx">'+(all.length?'没有匹配的条目，请换个关键词或用途。':'暂无数据，请稍后刷新。')+'</div>');
}
function discover(){
 const sk=tab==='skills', mcp=tab==='mcp';
 const intro=tab==='picks'?'按独立开发、写作与视频创作，从周榜和 MCP 精选中跨仓选取。':
   mcp?'让助手连接外部工具。来自 MCP 注册表，按选题展示，收录不代表已安装。':
   sk?'教 AI 完成具体任务的技能。按 skills.sh '+(span==='daily'?'24 小时趋势取样。':span==='weekly'?'近一周安装量排序。':'近四周安装量排序。'):
   '可研究和使用的开源项目。按 GitHub Trending 综合及分类样本的期间增星排序。';
 app.innerHTML='<div class="lineup"><h1>发现</h1></div>'+
   chips('type',[['github','项目'],['skills','Skills'],['mcp','MCP'],['picks','精选']],tab)+
   '<div class="period-row">'+(mcp||tab==='picks'?'':chips('period',[['weekly','本周'],['monthly',sk?'近四周':'本月'],['daily',sk?'24 小时':'今日']],span))+
   (tab==='github'?'<a class="source" href="/github_trending/">每日深读 →</a>':'')+'</div>'+
   '<div class="tool-search"><input type="search" id="find" aria-label="搜索功能" placeholder="搜功能、场景或名称"><select id="tool-group" aria-label="筛选用途"></select></div>'+
   '<details class="rank-source"><summary>榜单说明</summary><p>'+intro+'</p></details>'+
   '<div id="list" class="stack"></div>';
 $('#find').value=q;
 $('#find').oninput=e=>{q=e.target.value.trim();filter()};
 $('#tool-group').onchange=e=>{group=e.target.value;filter()};
 list();restoreList();loadRankings();
}
function showTrials(){
 if(!Object.keys(trials).length)return;
 const section=document.createElement('section');
 section.innerHTML='<h2 class="heading">以前保存的工具</h2><div class="sheet">'+Object.values(trials).map((r,i)=>
   '<div class="inset">'+safeSource(r.url,r.name)+'<p>'+esc(r.task)+'</p><button data-untry="'+i+'">移出记录</button></div>').join('')+'</div>';
 app.querySelector('.stack').after(section);
}
const menuPaths = {
 book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 note:'M15 4H5v16h14v-8M20 2l2 2-10 10-3 1 1-3z',
 chart:'M3 4v16h18M6 15l5-6 4 3 6-8',
 bell:'M5 10a7 7 0 0 1 14 0q0 5 2 7H3q2-2 2-7M10 20q2 3 4 0',
 download:'M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5'
};
function menuRow(icon,url,label){
 return '<a class="menu-row" href="'+url+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+menuPaths[icon]+'"/></svg>'+label+'</a>';
}
function versionSummary(){
 const native=window.RadarNative;
 if(!native)return;
 const status=$('#mine-version'),tab=$('#peak-nav [data-tab=mine]');
 let code;
 try{code=native.versionCode()}catch{}
 RadarUpdates.latest().then(o=>{
   if(!(code>0))throw Error();
   const newer=o.versionCode>code;
   tab.classList.toggle('has-update',newer);
   tab.setAttribute('aria-label',newer?'我的，有新版本':'我的');
   status?.closest('.mine-version').classList.toggle('newer',newer);
   if(status)status.textContent=newer?'可更新至 v'+(o.versionName||o.versionCode):'已是最新版本';
 }).catch(()=>{if(status)status.textContent='未能检查，点此重试'});
}
function releaseSummary(st){
 const stamp=value=>value?String(value).replace('T',' ').slice(0,16):'暂无记录';
 const phases={collect:'正在采集',render:'正在生成页面',publish:'正在发布',prune:'正在清理历史'};
 const row=(label,value)=>'<p class="site-line"><span>'+esc(label)+'</span><span>'+esc(value)+'</span></p>';
 const task=(label,run)=>{
  if(!run)return row(label,'暂无记录');
  const failed=run.status==='failed'||run.status==='interrupted';
  const running=run.status==='running';
  const missing=(run.modules||[]).filter(m=>m.status==='failed').map(m=>
   (m.title||m.name)+(m.error==='TimeoutError'?'超时':'未更新'));
  const detail=running?(phases[run.stage]||'进行中'):failed?(run.error||'未完成').replace(/（\w+）$/,''):
   run.failed?'部分来源未更新':run.finished_at?'已完成':'开始时间';
  return row(label,stamp(run.finished_at||run.started_at))+'<small>'+esc(detail)+'</small>'+
   (missing.length?'<small>'+esc(missing.join('、'))+'</small>':'');
 };
 const last=st.last_run;
 let content=row(st.published_at?'最近发布':'页面生成',stamp(st.published_at||st.generated_at));
 if(last?.kind==='build'){
  if(last.status==='ok')content+='<small>仅重建页面，沿用已有数据</small>';
  else content+=task('最近重建',last);
 }
 content+=task('最近采集',st.last_collection||(last?.kind!=='build'?last:null));
 const sources=(st.modules||[]).map(m=>row(m.title||m.name,m.latest||'暂无数据')).join('');
 return content+(sources?'<h3>各页数据日期</h3>'+sources:'');
}
function queryJobs(body){
 const site=document.createElement('div'), mac=document.createElement('div');
 site.className='site-status';
 site.textContent='正在查询发布记录…';
 mac.textContent='正在查询 Mac 任务…';
 body.replaceChildren(site,mac);
 get('/api/status').then(st=>{site.innerHTML=releaseSummary(st)})
  .catch(()=>{site.textContent='暂时无法查询发布记录，收起再打开可重试。'});
 get('/api/reading-jobs').then(result=>{
  const names={fetch:'搜书下载',books:'选书与笔记同步',query:'书内查询',vectors:'书内向量',hints:'章节提炼',deep:'榜单详解'};
  mac.innerHTML='<h3>Mac 任务</h3>';
  for(const [id,label] of Object.entries(names)){
   const job=result[id]||{},node=document.createElement('p');
   node.textContent=label+' · '+PeakReading.jobText(job);
   if(job.pending)node.textContent+=' · 待处理 '+job.pending;
   const time=document.createElement('small');
   time.textContent=id==='query'?(job.at?'上次连接回执 '+new Date(job.at*1000).toLocaleString('zh-CN'):'未连接，仅使用全文检索'):job.success?'上次成功 '+new Date(job.success*1000).toLocaleString('zh-CN'):'暂无成功记录';
   node.append(time);mac.append(node);
  }
 }).catch(()=>{mac.textContent='暂时无法查询 Mac 任务，收起再打开可重试。'});
}
function mine(){
 const native=window.RadarNative;
 let name='';
 try{if(native)name=' · v'+esc(native.versionName())}catch{}
 app.innerHTML='<h1>我的</h1><section class="sheet mine-card">'+
   '<a class="mine-version" href="/settings/"><img src="/static/icons/icon-192.png?v=20261221sun" alt="" width="54" height="54">'+
   '<span><strong>版本与更新'+name+'</strong><small id="mine-version" role="status">'+(native?'正在检查…':'浏览器 · 查看安卓版本')+'</small></span></a>'+
   '</section><div class="sheet mine-menu">'+menuRow('book','/reader/','我的书房')+menuRow('note','#notes','我的笔记')+
   menuRow('chart','#funds','自选基金与市场')+(native?menuRow('bell','/settings/#set-remind','规划与通知设置'):menuRow('download','/app','下载 Android 客户端'))+
   '</div><details class="sheet inset job-info"><summary>后台状态</summary><div class="job-data" role="status"></div></details><small class="mine-note">收藏和自选保存在这台设备，阅读记录可按书同步。</small>'+
   heading('我的收藏 · '+Object.keys(saved).length,'#discover','去发现')+
   (Object.keys(saved).length?rows(Object.values(saved).reverse()):'<a class="sheet emptyx" href="#discover">在「发现」中点收藏图标，把想试的工具留在这里。</a>');
 const jobs=app.querySelector('.job-info');
 jobs.ontoggle=()=>{if(jobs.open)queryJobs(jobs.querySelector('.job-data'))};
 if(native)versionSummary();
}
function fundPage(){
 app.innerHTML='<h1>自选基金</h1><p>按基金代码关注已公布的单位净值，无需输入金额。</p><form id="addfund" class="sheet inset"><input name="code" inputmode="numeric" required pattern="[0-9]{6}" maxlength="6" placeholder="6 位基金代码"><input name="title" required maxlength="32" placeholder="自定义名称（含份额类别）"><button class="solid">加入关注</button><small>查询时仅将代码发送给本站及东方财富。覆盖场外基金，非实时行情。</small></form><div class="stack" id="fundlist"></div>'+heading('市场跟踪','/market_flow/','市场概览')+menuRow('chart','/news/','财经快讯')+link('/watchlist/','查看原有自选股');
 $('#addfund').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),code=f.get('code'),name=f.get('title').trim();if(!name||!/^\d{6}$/.test(code))return;funds=[{code,name},...funds.filter(a=>a.code!==code)];write('peak.funds',funds);fundPage()};
 if(!funds.length)$('#fundlist').innerHTML='<div class="sheet emptyx">尚未添加基金<p>请核对购买平台显示的代码与 A / C 等份额类别。</p></div>';
 funds.forEach(async f=>{
 const el=document.createElement('section');el.className='sheet inset';$('#fundlist').append(el);
 el.innerHTML='<div class="lineup"><h3>'+esc(f.name)+' · '+esc(f.code)+'</h3><button data-remove="'+esc(f.code)+'">移除</button></div><div>查询中…</div>'+link('https://fund.eastmoney.com/'+encodeURIComponent(f.code)+'.html','天天基金 · 核对产品与公告');
 const view=el.children[1];try{
 const {rows}=await get('/api/funds/'+encodeURIComponent(f.code));if(!rows?.length)throw Error();
 const a=rows.map(x=>+x.nav).filter(Number.isFinite).reverse(),min=Math.min(...a),range=Math.max(...a)-min;
 const points=a.map((v,i)=>i*300/Math.max(1,a.length-1)+','+(45-40*(v-min)/(range||1))).join(' ');
 view.innerHTML='<p>'+esc(rows[0].date)+' · 单位净值</p><h2>'+esc(rows[0].nav)+'　<small>日涨跌 '+(rows[0].change?esc(rows[0].change)+'%':'暂无')+'</small></h2><svg class="chart" viewBox="0 0 300 50" preserveAspectRatio="none"><polyline points="'+points+'" fill="none" stroke="currentColor" stroke-width="2"/></svg><small>近 '+a.length+' 个公布日 · 单位净值（未复权）</small>';
 }catch{view.textContent='未取到净值，请核对基金代码或稍后重试。'}
 });
}
function render(){
 saveView();
 items=[];page=location.hash.slice(1)||'today';
 if(['skills','mcp','discover'].includes(page)){
  selectView(page==='discover'?views.tab:page);page='discover';
 }
 const picking=page==='choose'||page.startsWith('pick/');
 const active=picking?'reader':['funds','practice','notes'].includes(page)?'mine':page;
 document.querySelectorAll('#peak-nav a').forEach(a=>{
   a.classList.toggle('selected',a.dataset.tab===active);
   if(a.dataset.tab===active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
 });
 if(page==='discover')discover();else if(page==='mine')mine();else if(page==='funds')fundPage();else if(picking)app.innerHTML=peakGrowth.choose(page.split('/')[1]);
 else if(page==='practice'||page==='notes'){app.innerHTML=peakGrowth.notebook();showTrials()}
 else app.innerHTML=peakGrowth.home(book());
}
app.onclick=e=>{
 const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.type){saveView();selectView(d.type);saveView();discover()}
 if(d.period){span=d.period;group='';q='';limit=20;restoreY=0;saveView();discover()}
 if('load' in d){limit+=20;saveView();list()}
 if(d.idx!==undefined){const r=items[+d.idx];toggleSaved(r);
   b.classList.toggle('on',!!saved[r.url]);b.setAttribute('aria-pressed',!!saved[r.url]);if(page==='mine')mine()}
 if(d.read!==undefined)openReport(items[+d.read]);
 if(d.untry!==undefined){
   delete trials[Object.keys(trials)[+d.untry]];
   if(!write('peak.trials.v1',trials))trials=read('peak.trials.v1',{});render();
 }
 if(d.remove){funds=funds.filter(f=>f.code!==d.remove);write('peak.funds',funds);fundPage()}
};
async function get(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error(r.status);return r.json()}
window.addEventListener('hashchange',()=>{render();if(page!=='discover')scrollTo(0,0)});
let stamp=peakGrowth.period();
function checkDate(){
 const now=peakGrowth.period();
 if((now.week!==stamp.week||now.today!==stamp.today)&&!app.querySelector('textarea:focus')){
   stamp=now;
   if(page!=='discover'&&page!=='funds')render();
 }
}
window.addEventListener('pageshow',e=>{if(e.persisted)render()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDate()});
setInterval(checkDate,60000);
render();
if(page!=='mine')versionSummary();
function loadRankings(){
 if(requested)return;
 requested=true;
 Promise.all([get('/api/rankings').catch(()=>{offline=true;return read('peak.cache',data)}),get('/api/desk').catch(()=>({}))]).then(([d,b])=>{
 rankingsLoading=false;data=d;brief=b;connect();
 if(data.time)try{localStorage.setItem('peak.cache',JSON.stringify(data))}catch{}
 if(page==='discover'){list();restoreList()}
 const activeTool=history.state?.tool&&items.find(x=>x.url===history.state.tool);
 if(activeTool&&!report.open)openReport(activeTool,false);
});
}
})();
