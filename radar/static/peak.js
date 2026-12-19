(()=>{
'use strict';
const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function read(k,f={}){try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}}
function write(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{alert('设备存储不可用，未保存。')}}
const reader=$('.reader[data-chapter]');
if(reader){
 const key='peak.note.'+reader.dataset.book+'.'+reader.dataset.chapter;
 const t=document.createElement('section');t.className='pk-read';
 t.innerHTML='<div><button id="smaller">字−</button><button id="larger">字＋</button></div><button id="voice">朗读本章</button><details><summary>本章笔记</summary><textarea placeholder="记下一个想法，自动保存在此设备"></textarea></details>';
 $('.book-content').before(t);
 let size=read('peak.size',17);
 function resize(by){size=Math.min(27,Math.max(14,size+by));reader.style.setProperty('--readsize',size+'px');write('peak.size',size)}
 resize(0);$('#smaller').onclick=()=>resize(-1);$('#larger').onclick=()=>resize(1);
 const area=t.querySelector('textarea');area.value=read(key,'');area.oninput=()=>write(key,area.value);
 const synth=window.speechSynthesis,btn=$('#voice');let speak=false;
 if(!synth||!window.SpeechSynthesisUtterance)btn.hidden=true;
 else{
 function stop(){speak=false;synth.cancel();btn.textContent='朗读本章'}
 btn.onclick=()=>{
 if(speak)return stop();
 const parts=$('.book-content').innerText.match(/[\s\S]{1,150}[。！？\n]|[\s\S]{1,150}/g)||[];
 speak=true;btn.textContent='停止朗读';
 function next(){if(!speak||!parts.length)return stop();const u=new SpeechSynthesisUtterance(parts.shift());u.lang='zh-CN';u.onend=next;u.onerror=()=>{if(speak){stop();btn.textContent='语音不可用，点此重试'}};synth.speak(u)}next()};
 window.addEventListener('pagehide',stop);
 }
}
const app=$('#peak-app');if(!app)return;
let tab='github',span='weekly',q='',data={boards:{}},brief={},saved=read('peak.saved',{}),funds=read('peak.funds',[]),items=[],page=0;
const fmt=n=>Number(n).toLocaleString('en-US'),link=(url,title)=>'<a class="ext" href="'+esc(url)+'">'+esc(title)+' ↗</a>';
const heading=(t,u,l)=>'<div class="lineup heading"><h2>'+t+'</h2><a href="'+u+'">'+l+' →</a></div>';
const art='<svg class="cover" viewBox="0 0 300 300" fill="none" aria-hidden="true"><g stroke="#a6dcac" opacity=".32">'+[40,70,100,130].map(r=>'<circle cx="150" cy="150" r="'+r+'"/>').join('')+'<path d="M150 0v300M0 150h300M40 40l220 220M260 40L40 260"/></g><path fill="#bcf384" opacity=".16" d="M150 150L55 62A130 130 0 0 1 174 22Z"/><path stroke="#d2fb85" d="M150 150L55 62"/><g fill="#d2fb85"><circle cx="150" cy="150" r="5"/><circle cx="87" cy="93" r="4"/><circle cx="130" cy="53" r="3"/><circle cx="96" cy="219" r="4"/></g><circle stroke="#d2fb85" cx="87" cy="93" r="10"/></svg>';
const skills={'ai-video-generation':'按提示词或图片调用视频生成服务','ai-image-generation':'调用多种模型制作插画和角色参考图','ai-avatar-video':'通过人物图像和声音生成口播视频','twitter-automation':'辅助管理社交媒体发布流程','design-mobile-apps':'移动端界面设计与排版规范','agent-browser':'让智能体操作浏览器并检查页面','find-skills':'按需求查找可用技能','react-best-practices':'React 组件开发与性能优化','vercel-react-best-practices':'检查 React 与 Next.js 性能问题'};
function summary(r){const b=(brief.repos||[]).find(a=>a.full_name===r.repo);return r.url.startsWith('https://skills.sh/')?(skills[r.name]||'查看技能用法与依赖'):(b?.ai_tagline||b?.what||r.desc||'查看项目说明')}
function mark(r){return '<button class="mark '+(saved[r.url]?'on':'')+'" data-idx="'+(items.push(r)-1)+'" aria-label="收藏 '+esc(r.name)+'" aria-pressed="'+!!saved[r.url]+'"><svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4Z"/></svg></button>'}
function row(r,i){
 const skill=r.url.startsWith('https://skills.sh/'),detail=!skill&&(brief.repos||[]).find(b=>b.full_name===r.repo);
 return '<div class="row"><span class="numx">'+String(i+1).padStart(2,'0')+'</span><div class="grow"><h3><a rel="noreferrer" target="_blank" href="'+esc(r.url)+'">'+esc(r.name)+'</a></h3><p class="clip">'+esc(summary(r))+'</p><div><span class="rank">'+(skill?'安装 ':'★ +')+fmt(r.n)+'</span><small>'+esc(r.tag)+'</small>'+(r.state==='saved'?'<span class="tagx">已存 Mac</span>':'')+'</div><details><summary style="font-size:12px;color:var(--text-faint)">详情与来源</summary><p>'+esc([detail?.ai_detail,detail?.ai_usage,r.desc].filter(Boolean).join(' · ')||r.tag)+'</p>'+link(r.url,skill?'技能说明':'项目主页')+'　'+(r.url===r.source?'':link(r.source,skill?'源仓库':'榜单来源'))+'</details></div>'+mark(r)+'</div>'
}
const rows=a=>'<div class="sheet">'+(a.length?a.map(row).join(''):'<div class="emptyx">暂无记录</div>')+'</div>';
function book(){
 const last=Object.entries(read('radar.reading.v1')).filter(([,b])=>b.last).sort((a,b)=>b[1].at-a[1].at)[0];
 const [slug,b]=last||['ai-agent',{last:'ch02',title:'深入理解 AI Agent',lastTitle:'上下文工程'}];
 return '<a class="sheet inset bookbit" href="/reader/'+encodeURIComponent(slug)+'/'+encodeURIComponent(b.last)+'.html"><span class="spine">AI</span><div class="grow"><small>'+(last?'继续阅读':'推荐章节')+' · '+esc(b.title)+'</small><h3>'+esc(b.lastTitle||b.last)+'</h3></div>→</a>'
}
function home(){
 const g=data.boards['github-daily']||[],s=data.boards['skills-weekly']||[];
 const x=g.find(a=>a.name==='heygen-com/hyperframes')||g[0];
 return '<div class="lineup"><h1>今日速览</h1><small>'+new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})+'</small></div>'+
 (x?'<section class="lead">'+art+'<div class="kicker">GITHUB　/　日榜精选</div><h2>'+esc(x.name.split('/')[1])+'</h2><p>'+esc(summary(x))+'</p><a class="cta" href="'+esc(x.url)+'" rel="noreferrer" target="_blank">查看项目　↗</a></section>':'<p>暂未收到榜单。'+link('/github_trending/','查看每日简报')+'</p>')+
 '<div class="split"><section>'+heading('书房','/reader/','全部书籍')+book()+heading('开源项目','#discover','完整榜单')+rows(g.slice(0,4))+'</section><section>'+heading('技能周选','#skills','技能榜')+rows(s.slice(0,3))+heading('资讯摘要','/news/','全部资讯')+'<div class="sheet inset"><small>'+esc(brief.news_date||'')+' · AI 导读</small><p class="quoted">'+esc((brief.digest||'暂无导读').slice(0,210))+((brief.digest||'').length>210?'…':'')+'</p></div></section></div><p>榜单采集于 '+esc(data.time||'暂无数据')+'</p>'
}
function chips(k,arr,current){return '<div class="chipsx">'+arr.map(([v,l])=>'<button class="'+(current===v?'on':'')+'" data-'+k+'="'+v+'">'+l+'</button>').join('')+'</div>'}
function list(){
 items=[];const all=data.boards[tab+'-'+span]||[],r=all.filter(x=>[x.name,x.tag,x.desc,summary(x)].join(' ').toLowerCase().includes(q.toLowerCase()));
 $('#list').innerHTML='<small>共 '+r.length+' 条　·　'+esc(data.time||'待同步')+'</small>'+rows(r);
}
function discover(){
 const sk=tab==='skills';
 app.innerHTML='<div class="lineup"><h1>发现</h1>'+link('/github_trending/','每日深读')+'</div>'+chips('type',[['github','GitHub 项目'],['skills','Agent Skills']],tab)+chips('period',[['daily',sk?'24 小时':'今日'],['weekly','本周'],['monthly',sk?'近四周':'本月']],span)+'<input type="search" id="find" placeholder="搜索名称、介绍或技术栈"><p>'+(sk?(span==='daily'?'skills.sh 24 小时趋势样本，含站外技能。':'按 skills.sh 累计榜样本最近'+(span==='monthly'?'四周':'一周')+'的安装量排序。'):'GitHub Trending 综合及语言榜去重，按期间增星排序。')+'</p><div id="list" class="stack"></div>';
 $('#find').value=q;$('#find').oninput=e=>{q=e.target.value.trim();list()};list();
}
function mine(){
 app.innerHTML='<h1>我的</h1><div class="stack sheet inset">'+link('/settings/','阅读与通知设置')+link('/news/','新闻资讯')+link('/app','下载 Android 客户端')+'<small>收藏、基金列表、笔记与阅读进度保存在此设备。收藏记录保存的是当时的榜单数据。</small></div>'+heading('我的收藏 · '+Object.keys(saved).length,'#discover','去发现')+rows(Object.values(saved).reverse());
}
function fundPage(){
 app.innerHTML='<h1>我的持仓</h1><p>按基金代码关注已公布的单位净值，无需输入金额。</p><form id="addfund" class="sheet inset"><input name="code" inputmode="numeric" required pattern="[0-9]{6}" maxlength="6" placeholder="6 位基金代码"><input name="title" required maxlength="32" placeholder="自定义名称（含份额类别）"><button class="solid">加入关注</button><small>查询时仅将代码发送给本站及东方财富。覆盖场外基金，非实时行情。</small></form><div class="stack" id="fundlist"></div>'+heading('市场跟踪','/market_flow/','市场概览')+link('/watchlist/','查看原有自选股');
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
 items=[];page=location.hash.slice(1)||'today';if(page==='skills'){tab='skills';page='discover'}else if(page==='discover')tab='github';
 document.querySelectorAll('#peak-nav a').forEach(a=>a.classList.toggle('selected',a.dataset.tab===page));
 if(page==='discover')discover();else if(page==='mine')mine();else if(page==='funds')fundPage();else app.innerHTML=home();
}
app.onclick=e=>{
 const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.type||d.period){tab=d.type||tab;span=d.period||span;q='';discover()}
 if(d.idx!==undefined){const r=items[+d.idx];if(saved[r.url])delete saved[r.url];else saved[r.url]=r;write('peak.saved',saved);b.classList.toggle('on',!!saved[r.url]);b.setAttribute('aria-pressed',!!saved[r.url]);if(page==='mine')mine()}
 if(d.remove){funds=funds.filter(f=>f.code!==d.remove);write('peak.funds',funds);fundPage()}
};
async function get(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error(r.status);return r.json()}
window.addEventListener('hashchange',()=>{q='';span='weekly';render();scrollTo(0,0)});
Promise.all([get('/api/rankings').catch(()=>read('peak.cache',data)),get('/api/desk').catch(()=>({}))]).then(([d,b])=>{data=d;brief=b;if(data.time)try{localStorage.setItem('peak.cache',JSON.stringify(data))}catch{}render()})
})();
