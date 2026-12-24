// 本地选书、书房和笔记。只写独立的 growth 键，不修改阅读器或 Android 规划。
(() => {
  'use strict';
  const root = document.querySelector('#peak-app, #growth-shelf');
  if (!root) return;
  const shelf = root.id === 'growth-shelf';
  const key = 'peak.growth.v1';
  const topics = Object.keys(window.readingList);
  const plan=window.readingPlan;
  const catalog = topics.flatMap(topic => window.readingList[topic].map(
    ([title,author,summary,task,slug]) => ({topic,title,author,summary,task,slug})));
  let books=catalog;
  const find = title => books.find(b => b.title === title);
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const statuses = ['在读','待获取','想读','读完','暂时搁置','不感兴趣'];
  const prompts = [
    ['产品观察','你最近一次放弃使用某个工具，卡在了哪一步？','请一个朋友试用你的作品，先不解释，记录他的第一次停顿。'],
    ['商业思考','如果你的工具明天开始收费，谁会愿意续费？','找一款你持续付费的产品，写下你舍不得放弃的一个具体场景。'],
    ['写作与表达','拿掉人物的台词，观众还能看懂他的动机吗？','用三个动作表现一个人有事隐瞒，试着拍成十秒短片。'],
    ['独立判断','有什么证据出现时，你会改变最近的一个决定？','为当前最想做的项目写一条可能让你放弃它的证据。'],
    ['技术实践','哪一步让你每次创作都要反复返工？','先计时，再尝试用一个小脚本省掉这一步，比较前后差别。'],
    ['视觉观察','昨天看过的画面里，你还记得什么？','选一张喜欢的海报，遮住文字，画出最显眼的三个形状。'],
    ['理解他人','最近一次有人不同意你，他在担心什么？','从对方视角重述一个分歧，找他确认你理解得是否准确。']
  ];
  // 按北京时间周日 20:00 换周。月度只统计手动标为读完的书。
  function period() {
    const day = 86400000;
    const now = new Date(Date.now() + 8*3600000);
    const shifted = new Date(+now - 20*3600000);
    const sunday = new Date(+shifted - shifted.getUTCDay()*day);
    return {week:sunday.toISOString().slice(0,10), month:now.toISOString().slice(0,7),
      today:now.toISOString().slice(0,10), seed:Math.floor(+sunday/(7*day))};
  }
  function load() {
    try { return JSON.parse(localStorage.getItem(key)) || {}; }
    catch { return null; }
  }
  function update(change) {
    const data = load();
    try {
      if (!data) throw Error();
      change(data);
      localStorage.setItem(key, JSON.stringify(data));
      return true;
    } catch {
      alert('本机未能保存，请检查存储权限和剩余空间。');
      return false;
    }
  }
  let ctx, state, records, current, picked, done, rotate = false;
  function selections() {
    if(window.peakSelections)return window.peakSelections();
    try{
      const info=JSON.parse(localStorage.getItem('library.picks'));
      if(Array.isArray(info?.chosen)&&Array.isArray(info?.ready))return info;
    }catch{}
    return {chosen:[],ready:[]};
  }
  const readingKey='radar.reading.v1';
  let progress={};
  function refresh() {
    ctx = period();
    state = load() || {};
    records = {...state.books};
    const imports=new Map();
    const acquired=new Map();
    for(const row of selections().imports||[]){
      if(!/^local-[a-f0-9]{20}$/.test(row.slug)||!row.title||Object.prototype.hasOwnProperty.call(Object.prototype,row.title))continue;
      if(row.acquired)acquired.set(row.title,row);
      imports.set(row.title,imports.has(row.title)?null:row.slug);
    }
    books=catalog.map(b=>!b.slug&&imports.get(b.title)?{...b,slug:imports.get(b.title),imported:true}:b);
    for(const [title,slug] of imports){
      if(!slug||find(title))continue;
      books.push({title,slug,imported:true,author:acquired.get(title)?.author||'个人导入',topic:'我的藏书',
        summary:'这本书已在站内书架，适合从目录里挑一章开始。',task:'提炼一个观点，再举一个自己的例子。'});
    }
    for(const title of acquired.keys()){
      if(imports.get(title)&&(!records[title]||records[title].status==='待获取'))records[title]={...records[title],status:'在读'};
    }
    const external=selections().external||{};
    for(const title of Object.keys(external)){
      if(!records[title])records[title]={status:'在读'};
    }
    // 直接从藏书进入章节不会产生选书记录。只推导显示状态，保留手动分组。
    try { progress=JSON.parse(localStorage.getItem(readingKey))||{}; }
    catch { progress={}; }
    const info=selections();
    for(const b of books){
      const edition=state.editions?.[b.slug];
      if(edition&&edition.title===b.title)records[b.title]={...records[b.title],...edition};
      const record=records[b.title];
      if(record?.status && record.status!=='待获取')continue;
      const {slug,ready}=readState(b,info);
      const entry=ready&&progress[slug];
      if(entry&&(loadReading(slug)||Object.values(entry.chapters||{}).some(Boolean))){
        records[b.title]={...record,status:'在读'};
      }
    }
    current = state.weeks?.[ctx.week] || {};
    picked = find(current.title);
    done = books.filter(b => records[b.title]?.finished?.startsWith(ctx.month));
    for(const record of Object.values(state.editions||{})){
      if(record.finished?.startsWith(ctx.month)&&!done.some(b=>b.slug?b.slug===record.slug:b.title===record.title)){
        done.push(record);
      }
    }
  }
  const busy=new Set();
  function weRead(b,failed) {
    const sync=window.peakWeRead;
    if(!sync?.titles.includes(b.title))return failed?action('match','匹配微信读书',b):'';
    const item=sync.items?.[b.title];
    const at=sync.at?' · '+new Date(sync.at*1000).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';
    const label=sync.error||(!sync.at?'未连接，请在 Mac 运行「连接微信读书」':
      !item?'等待 Mac 下次同步':item.message||(Number.isInteger(item.progress)?'已读 '+item.progress+'%':'已匹配，暂无进度'));
    const url=item?.reader||item?.detail||'';
    const link=/^https:\/\/([a-z0-9-]+\.)*weread\.qq\.com\//.test(url)?
      '<a class="source" rel="noreferrer" href="'+esc(url)+'">'+(item.reader?'打开阅读':'查看详情')+' ↗</a>':'';
    return '<div style="flex-basis:100%"><small>微信读书 · '+esc(label+at)+'</small> '+link+'</div>';
  }
  function source(b) {
    const info=selections();
    const external=info.external?.[b.title];
    const last=state.downloads?.[b.title]||{};
    const {slug,ready}=readState(b);
    const pending=slug&&info.chosen.includes(slug)&&!ready;
    const msg=busy.has(b.title)?'正在查找并下载…':info.errors?.[slug]||
      (pending?'已提交，等待 Mac 联网处理。每 30 分钟检查一次，查看「我的 → 后台状态」。':
      !ready&&external?.error?'本站未下载。'+(last.message||external.error):
      ready&&b.imported?'已加入书房，可以直接阅读。':ready&&external?.slug&&!last.available?'已找到你导入的版本，可直接阅读。':last.message||'');
    const open=ready?'<a class="source" href="/reader/'+esc(slug)+'/">读全文 →</a>':'';
    const search=!ready&&!pending?'<a class="source" href="/reader/#search='+encodeURIComponent(b.title)+'">搜其他书源 →</a>':'';
    const other=!ready&&!pending?weRead(b,!!msg&&!busy.has(b.title)):'';
    return '<div class="book-fetch" data-fetch="'+esc(b.title)+'">'+
      (msg?'<p role="status">'+esc(msg)+'</p>':'')+'<div class="actions">'+open+
      (busy.has(b.title)||ready&&!last.retry?'':action('download',pending?'查看进度':msg?'重试下载':'尝试下载 ↓',b))+search+other+'</div></div>';
  }
  async function obtain(b) {
    if(busy.has(b.title))return;
    busy.add(b.title);
    let result;
    try{
      result=await window.peakAcquire(b.title,b.slug);
    }catch{
      result={message:'暂时无法连接书库，请检查网络并重试。',retry:true};
    }finally{busy.delete(b.title)}
    refresh();
    update(data=>{
      data.downloads ||= {};
      data.downloads[b.title]=result;
      const prior=data.books?.[b.title]?.status;
      if(!prior||['想读','待获取'].includes(prior)){
        status(data,b,result.available||selections().external?.[b.title]?'在读':'待获取');
      }
    });
    refresh();
    if(shelf||location.hash==='#choose'||location.hash.startsWith('#pick/')){
      if(!root.querySelector('textarea:focus')){
        redraw();
        if(!shelf&&location.hash.startsWith('#pick/')&&result.message&&!root.querySelector('[data-fetch="'+CSS.escape(b.title)+'"]')){
          window.RadarUpdates?.toast(result.message,3600);
        }
      }
    }
    else if(!location.hash||location.hash==='#today'){
      for(const n of root.querySelectorAll('[data-fetch]'))if(n.dataset.fetch===b.title)n.outerHTML=source(b);
    }
  }
  function goal() {
    const meter = [1,2,3].map(n=>'<i class="'+(done.length>=n?'filled':'')+'"></i>').join('');
    return '<a class="goal" href="/#choose"><span class="goal-meter" aria-hidden="true">'+meter+'</span>本月读完 <strong>'+done.length+'</strong> / 3 本</a>';
  }
  function hero() {
    const title = picked ? picked.title : current.skip ? '这周按自己的节奏读' : '这周想读点什么？';
    const sub = picked ? picked.topic+' · '+records[picked.title]?.status : current.skip ?
      '可以继续手头的书，随时回来选。' : '按这周的问题挑书，也可以继续读手上的书。';
    return '<section class="lead"><div class="kicker">每周选书　/　周日更新</div>'+
      '<h2>'+esc(title)+'</h2><p>'+esc(sub)+'</p>'+
      '<a href="/#choose" class="cta">'+(picked?'查看本周选择':current.skip?'重新选书':'挑本书')+'　→</a>'+
      '<img class="growth-art" alt="" src="/static/sprout.svg?v=21sun"></section>';
  }
  function home(resume) {
    refresh();
    const [topic, question] = prompts[new Date(ctx.today).getUTCDay()];
    const weekly='<a class="weekly-link cta" href="/#choose"><span>每周选书</span><strong>'+
      (picked?esc(picked.title):current.skip?'这周按自己的节奏读':'这周想读点什么？')+'</strong><span>→</span></a>';
    return '<div class="lineup"><h1>我的成长</h1>'+goal()+'</div>'+
      (resume?resume+weekly:hero())+
      '<div class="heading lineup"><h2>今日一问</h2><small>'+topic+'</small></div>'+
      '<div class="sheet inset"><h3>'+question+'</h3>'+note('day.'+ctx.today,'写下今天的想法')+'</div>'+
      '<div class="heading lineup"><a href="/reader/">我的书房 →</a><a href="/#notes">查看笔记 →</a></div>';
  }
  function note(id,label) {
    return '<textarea rows="2" data-note="'+esc(id)+'" aria-label="'+label+'" placeholder="'+label+' · 本机自动保存">'+esc(state.notes?.[id])+'</textarea>';
  }
  function notebook() {
    refresh();
    const history=Object.entries(state.notes||{}).filter(([,v])=>typeof v==='string'&&v.trim()).reverse();
    const chapters=PeakReading.chapterNotes();
    const list=chapters.map(n=>'<details><summary>'+esc(n.name)+' · '+esc(n.title)+'</summary>'+
      '<p class="entry">'+esc(n.text)+'</p><a class="source" href="/reader/'+n.book+'/'+n.chapter+'.html#chapter-notes">回到本章 →</a></details>');
    for(const [id,text] of history){
      const label=id.startsWith('day.')?'今日一问':id.startsWith('book.')?'读书笔记':id.startsWith('month.')?'月度复盘':'历史记录';
      list.push('<details><summary>'+esc(id.slice(id.indexOf('.')+1))+' · '+label+'</summary><p class="entry">'+esc(text)+'</p></details>');
    }
    return '<div class="lineup"><h1>我的笔记</h1><a href="#mine">返回我的</a></div>'+
      '<div class="sheet inset stack">'+(list.join('')||'<p>章节笔记、陪读中保存的回答和每日想法会收在这里。</p>')+'</div>';
  }
  const action = (op, label, b, cls='') => '<button class="'+cls+'" data-growth="'+op+'" data-title="'+esc(b?.title)+'">'+label+'</button>';
  function readState(b,info=selections()) {
    const slug=b.slug||info.external?.[b.title]?.slug||state.downloads?.[b.title]?.slug;
    const ready=slug&&(!slug.startsWith('pg-')||info.ready.includes(slug));
    const we=window.peakWeRead?.items?.[b.title];
    const status=ready?'站内可读':info.errors?.[slug]?'下载未完成':info.chosen.includes(slug)?'等待下载':
      Number.isInteger(we?.progress)?'微信读书 · 已读 '+we.progress+'%':
      info.external?.[b.title]?'站外在读 · 未下载':slug?'按需下载':state.downloads?.[b.title]?.retry?'待获取':'需核对版本';
    return {slug,ready,status};
  }
  function loadReading(slug){
    const last=progress[slug]?.last;
    return typeof last==='string'&&/^[a-zA-Z0-9_-]+$/.test(last)?last:'';
  }
  function card(b, candidate=false, detail='', reason='') {
    const rec=records[b.title]||{},saved=shelf&&!candidate;
    const {status:access,ready,slug}=readState(b);
    const key=esc(b.title);
    const direct=saved&&ready&&/^(?:local-[0-9a-f]{20}|pg-\d{5}|ai-(?:agent|infra))$/.test(slug);
    const last=direct&&loadReading(slug);
    const href=direct?'/reader/'+slug+'/'+(last?last+'.html':''):'';
    const current=last&&progress[slug];
    const pct=current?.pos?.[last]?.p;
    const recent=current?.lastTitle?'<small>'+esc(current.lastTitle)+(Number.isFinite(pct)?' · '+Math.round(pct)+'%':'')+'</small>':'';
    const cover=peakCover(b.title,b.imported)+'<span class="volume-text">'+
      (detail||'<small>'+esc(b.topic)+'</small>')+'<strong>'+key+'</strong><small>'+esc(b.author)+'</small>'+recent+
      '<span class="book-access">'+(direct?(last?'继续阅读 →':'打开目录 →'):esc(access))+'</span></span>';
    const title='<summary>'+(direct?'<a class="volume-open" href="'+href+'">'+cover+'</a>':cover)+
      (direct?'<span class="volume-manage">管理</span>':'')+'<i class="volume-chevron" aria-hidden="true"></i></summary>';
    const body='<div class="inside"><p>'+esc(b.summary)+'</p>'+reason+'<p class="try">'+esc(b.task)+'</p>'+
      (candidate?'':('<div class="actions"><label>阅读状态 <select aria-label="'+key+'阅读状态" data-status="'+key+'">'+
        statuses.map(s=>'<option'+(s===rec.status?' selected':'')+'>'+s+'</option>').join('')+'</select></label>'+
        (b!==picked && rec.status!=='读完'?action('pick',picked?'换成这本':'本周读它',b):'')+'</div>'+
        (['在读','读完','暂时搁置'].includes(rec.status)?feedback(b):'')+
        '<details data-note-panel><summary>读书笔记'+(state.notes?.['book.'+b.title]?' · 已记录':'')+'</summary>'+
        note('book.'+b.title,'哪个观点改变了你的想法？')+'</details>'))+
      (saved?source(b):'')+'</div>';
    const picks=candidate&&b!==picked?'<div class="actions decisions">'+action('pick',picked?'改选并获取':ready?'本周读它':'选读并尝试下载',b,'primary-pick')+
      (rec.status?'<small>'+rec.status+'</small>':action('later','想读',b))+action('hide','不感兴趣',b)+'</div>':'';
    const outside=!saved&&(!candidate||ready||location.hash==='#pick/full'||state.downloads?.[b.title]);
    return '<article class="volume"><details data-volume="'+key+'" '+(saved||candidate?'':'open')+'>'+title+body+
      (!outside&&!saved?source(b):'')+'</details>'+
      (candidate?'<p class="blurb">'+esc(b.summary)+'</p>':'')+picks+(outside?source(b):'')+'</article>';
  }
  function feedback(b) {
    const value=records[b.title]?.feedback;
    return '<div class="actions feedback"><small>以后推荐</small>'+['more','less'].map((op,i)=>
      '<button data-growth="'+op+'" aria-pressed="'+(op===value)+'" data-title="'+esc(b.title)+'">'+
      (i?'少看同类':'多看同类')+'</button>').join('')+'</div>';
  }
  function monthReview(){
    const paths=Object.keys(plan.tracks).map(t=>{
      const count=done.filter(b=>plan.track(b)===t).length;
      return '<span class="'+(count?'covered':'')+'">'+t+' '+count+'</span>';
    });
    return '<section class="month-path"><div class="lineup"><strong>本月读完 '+done.length+' / 3 本</strong></div>'+
      '<div class="tracks">'+paths.join('')+'</div>'+
      (done.length?'<details><summary>回顾读过的书</summary>'+done.map(b=>'<p>《'+esc(b.title)+'》</p>'+feedback(b)).join('')+
      note('month.'+ctx.month,'这月用上了什么？下月想继续什么？')+'</details>':'')+'</section>';
  }
  function menu(intro){
    return intro+(picked?'<h2 class="heading">本周选读</h2>'+card(picked):'')+
      '<h2 class="heading">'+(picked?'想换个方向？':'这周最想解决什么？')+'</h2>'+
      '<p>周日 20:00 换周，每周选 0～1 本。</p>'+
      '<div class="topics intents">'+Object.entries(plan.goals).map(([key,[label]])=>
        '<a href="/#pick/'+key+'">'+label+'<span>↗</span></a>').join('')+'</div>'+
      '<div class="actions"><a class="source" href="/reader/">继续读手上的书 →</a>'+
      action('skip',picked?'本周先不选，保留书架记录':'这周先跳过')+'</div>'+
      monthReview()+'<h2 class="heading">按领域挑书</h2><div class="topics">'+topics.map((t,i)=>
        '<a href="/#pick/'+i+'">'+t+' <span>↗</span></a>').join('')+
      '<a href="/#pick/full">可下载书目 <span>↗</span></a></div>'+
      '<small>本机根据想读、最近推荐和读后反馈调整顺序。实用、认知和滋养是阅读建议，任选即可。</small>';
  }
  function saveList(mode,list) {
    update(data=>{
      data.lists ||= {};
      data.lists[mode]=list;
      data.seen ||= {};
      for(const item of list.items)data.seen[item.title]=ctx.seed;
    });
  }
  function weekly(mode,pool,focus){
    const cached=state.lists?.[mode];
    const valid=cached?.week===ctx.week && cached.items.every(item=>pool.some(b=>b.title===item.title))
      && cached.groups.flat().every(title=>pool.some(b=>b.title===title));
    if(valid&&!rotate&&cached.items.length===Math.min(3,pool.length))return cached;
    if(!rotate&&cached?.week===ctx.week&&!valid){
      const keep=cached.items.filter(item=>pool.some(b=>b.title===item.title));
      if(keep.length&&keep.length<cached.items.length){
        const next=pool.filter(b=>!cached.items.some(item=>item.title===b.title));
        const replacements=plan.shortlist({pool:next,books,records,done,seed:ctx.seed,seen:state.seen,focus,mode});
        const groups=cached.groups.map((group,i)=>{
          if(!keep.includes(cached.items[i]))return replacements.shift()?.slice(0,1);
          return [cached.items[i].title];
        }).filter(Boolean);
        const list={week:ctx.week,groups,items:groups.map(([title])=>({title}))};
        saveList(mode,list);
        return list;
      }
    }
    const previous=valid?cached.items.map(x=>x.title):[];
    const groups=plan.shortlist({pool,books,records,done,seed:ctx.seed,seen:state.seen,previous,focus,mode});
    const list={week:ctx.week,groups,items:groups.map(([title])=>({title}))};
    saveList(mode,list);
    rotate=false;
    return list;
  }
  function advisor(list){
    if(!list.items.length||list.groups.flat().some(title=>find(title)?.imported))return '';
    if(list.ai)return '<small>DeepSeek 已按本周目标精选 · 仅保存在本机</small>';
    return '<details class="advice"><summary>让 DeepSeek 帮我细选</summary>'+
      '<p>只发送本周方向、下方补充和公开候选书目，不发送笔记。与陪读共用每日 20 次额度。</p>'+
      '<textarea rows="2" maxlength="120" aria-label="补充选书需求" placeholder="选填，例如我想验证一个付费工具的需求"></textarea>'+
      '<div class="actions">'+action('advise','生成个性化书单')+'<small role="status"></small></div></details>';
  }
  async function advise(btn){
    const panel=btn.closest('details'),hint=panel.querySelector('small');
    const mode=location.hash.split('/')[1],list=state.lists?.[mode];
    if(!list||list.week!==ctx.week)return;
    const target=topics[mode]||plan.goals[mode][0];
    const goal=target+' '+panel.querySelector('textarea').value.trim();
    btn.disabled=true;
    hint.textContent='正在比较候选书…';
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),30000);
    try{
      const res=await fetch('/api/reading-advice',{method:'POST',signal:controller.signal,
        headers:{'Content-Type':'application/json','X-Reading':'1'},body:JSON.stringify({goal,groups:list.groups})});
      const result=await res.json();
      if(!res.ok){hint.textContent=result.error||'暂时不可用，已保留本机推荐。';return;}
      refresh();
      if(!btn.isConnected||list.week!==ctx.week||JSON.stringify(state.lists?.[mode])!==JSON.stringify(list))return;
      if(result.items.length!==list.groups.length||result.items.some((x,i)=>!list.groups[i].includes(x.title)||
        !plan.eligible(find(x.title),records,picked)))throw Error();
      saveList(mode,{...list,ai:true,items:result.items});
      redraw();
    }catch{hint.textContent='暂时无法生成，已保留本机推荐。';}
    finally{clearTimeout(timeout);btn.disabled=false;}
  }
  function choose(index) {
    refresh();
    const topic=/^[0-8]$/.test(index)?topics[index]:null, available=index==='full';
    const goal=Object.prototype.hasOwnProperty.call(plan.goals,index)?plan.goals[index]:null;
    const intro='<div class="lineup"><h1>每周选书</h1><a class="source" href="/reader/">书房 →</a></div>';
    if(!topic&&!goal&&!available)return menu(intro);
    const focus=goal?goal.slice(1):[topic];
    const pool=available?books.filter(b=>b.slug):books.filter(b=>(!topic||b.topic===topic)&&plan.eligible(b,records,picked));
    const list=available?null:weekly(index,pool,focus);
    const items=available?pool.map(b=>({title:b.title})):list.items;
    const cards=items.map((item,i)=>{
      const b=find(item.title);
      const label=topic?'候选 '+(i+1):plan.roles[i];
      const detail=available?'':'<span class="intent">'+label+' · '+(plan.track(b)||'个人书库')+'</span>';
      const reason=available?'':'<div class="pick-why">'+esc(item.why||(topic?'':plan.reason(b,i,records,done,focus,index)))+
        '<p>'+esc(item.question||plan.questions[b.topic]||'哪一页值得我回头再看？')+'</p></div>';
      return card(b,true,detail,reason);
    });
    return intro+'<div class="lineup heading"><h2>'+(available?'可下载书目':topic||goal[0])+'</h2><a class="source" href="/#choose">换个方向</a></div>'+
      '<p>点书名看导读。选定一本才尝试下载，「想读」只收藏。</p>'+
      (picked?'<p>改选后，《'+esc(picked.title)+'》仍留在书房。</p>':'')+
      (list?advisor(list):'')+
      '<div class="picks">'+(cards.join('')||'<p>这个方向暂时没有新候选，可到书房调整阅读状态。</p>')+'</div>'+
      '<div class="actions">'+(!available&&pool.length>3?action('batch','换一批'):'')+action('skip','这周先跳过')+'</div>';
  }
  function library() {
    refresh();
    const saved=books.filter(b=>records[b.title]).sort((a,b)=>(progress[b.slug]?.at||0)-(progress[a.slug]?.at||0));
    const shown=new Set(saved.map(b=>readState(b).slug).filter(Boolean));
    for(const card of document.querySelectorAll('.owned [data-book]')){
      card.classList.toggle('shelf-duplicate',shown.has(card.dataset.book));
    }
    const owned=document.querySelector('.owned');
    if(owned)owned.hidden=![...owned.querySelectorAll('[data-book]')].some(el=>!el.hidden&&!shown.has(el.dataset.book));
    const header=document.getElementById('shelf-title');
    header.innerHTML='<h1>我的书房</h1>'+goal();
    const resume=document.getElementById('resume');
    const lastSlug=document.getElementById('resume-link')?.pathname.split('/')[2];
    resume.classList.toggle('shelf-duplicate',shown.has(lastSlug));
    if(!resume.hidden&&!resume.querySelector('.jacket')){
      const link=document.getElementById('resume-link');
      link.insertAdjacentHTML('afterbegin',peakCover(document.getElementById('resume-book').textContent,link.pathname.includes('/local-')));
    }
    // Re-rendering after a download or a status change should not lose the reader's place.
    const expanded=[...root.querySelectorAll('[data-volume][open]')].map(n=>n.dataset.volume);
    const notes=[...root.querySelectorAll('[data-note-panel][open]')].map(n=>n.closest('[data-volume]').dataset.volume);
    const open=new Map([...root.querySelectorAll('.group')].map(n=>[n.dataset.group,n.open]));
    root.innerHTML='<a class="weekly-link" href="/#choose"><span>每周选书</span><strong>'+
      (picked?esc(picked.title):current.skip?'本周已跳过，重新选择':'这周想读什么？')+'</strong><span>→</span></a>'+
      statuses.map(s=>{
        const group=saved.filter(b=>records[b.title].status===s);
        return group.length?'<details class="group" data-group="'+s+'"><summary>'+s+' <span>'+group.length+'</span></summary>'+
          group.map(b=>card(b)).join('')+'</details>':'';
      }).join('');
    for(const group of root.querySelectorAll('.group')){
      group.open=open.get(group.dataset.group)??['在读','待获取'].includes(group.dataset.group);
    }
    for(const el of root.querySelectorAll('[data-volume]')){
      if(!expanded.includes(el.dataset.volume))continue;
      el.closest('.group').open=el.open=true;
      if(notes.includes(el.dataset.volume))el.querySelector('[data-note-panel]').open=true;
    }
  }
  function redraw() {
    if (shelf) library();
    else {
      const expanded=[...root.querySelectorAll('[data-volume][open]')].map(el=>el.dataset.volume);
      root.innerHTML=choose(location.hash.split('/')[1]);
      for(const el of root.querySelectorAll('[data-volume]'))if(expanded.includes(el.dataset.volume))el.open=true;
    }
  }
  function status(data,b,value) {
    data.books ||= {};
    const old = data.books[b.title];
    const slug=readState(b).slug;
    if(slug&&data.editions?.[slug])delete data.editions[slug];
    data.books[b.title] = {...old,slug,status:value, finished:value==='读完' ? old?.finished || ctx.today : null};
    if (value==='不感兴趣' && data.weeks?.[ctx.week]?.title===b.title) delete data.weeks[ctx.week];
  }
  root.addEventListener('input',e=>{
    const id = e.target.dataset.note;
    if (!id) return;
    const ok = update(data=>{data.notes ||= {}; data.notes[id] = e.target.value;});
    if (ok) state = load();
  });
  root.addEventListener('change',e=>{
    const b = find(e.target.dataset.status);
    if (!b) return;
    refresh();
    update(data=>status(data,b,e.target.value));
    redraw();
  });
  root.addEventListener('click',e=>{
    const btn = e.target.closest('[data-growth]');
    if (!btn) return;
    const op = btn.dataset.growth, b = find(btn.dataset.title);
    refresh();
    if (op==='match') {
      btn.disabled=true;
      window.peakMatch(b.title).catch(err=>{btn.disabled=false;btn.textContent=err.message||'匹配失败，重试';});
      return;
    }
    if (op==='download') { btn.disabled=true;btn.textContent='正在查找…';obtain(b);return; }
    if(op==='advise'){advise(btn);return;}
    if(op==='more'||op==='less'){
      update(data=>{
        data.books ||= {};
        const record=data.books[b.title] ||= {...records[b.title]};
        record.feedback=record.feedback===op?'':op;
        data.lists={};
      });
      const value=load()?.books?.[b.title]?.feedback;
      for(const row of root.querySelectorAll('.feedback button')){
        if(row.dataset.title===b.title)row.setAttribute('aria-pressed',String(value===row.dataset.growth));
      }
      return;
    }
    if (op==='batch') { rotate=true; redraw(); scrollTo(0,0); return; }
    if (!update(data=>{
      data.weeks ||= {};
      if (op==='skip') data.weeks[ctx.week] = {skip:true};
      if (op==='pick') {
        data.weeks[ctx.week] = {title:b.title};
        status(data,b,records[b.title]?.status==='在读'?'在读':'待获取');
      }
      if (op==='later' || op==='hide') status(data,b,op==='later'?'想读':'不感兴趣');
    })) return;
    if (op==='skip') location.href='/#today';
    if (op==='pick' && !shelf) location.href='/#choose';
    if (shelf || location.hash==='#choose' || op==='later' || op==='hide') redraw();
    if (op==='pick') { scrollTo(0,0); obtain(b); }
  });
  if (shelf) {
    library();
    window.addEventListener('pageshow', e=>{if (e.persisted) library();});
    window.addEventListener('storage',e=>{if ((!e.key||e.key===key||e.key===readingKey)&&!root.querySelector('textarea:focus')) library();});
  }
  window.addEventListener('books-changed',()=>{
    const info=window.peakSelections?.();
    refresh();
    const ready=books.filter(b=>records[b.title]?.status==='待获取' && info?.ready.includes(b.slug||state.downloads?.[b.title]?.slug));
    if(ready.length)update(data=>ready.forEach(b=>{
      status(data,b,'在读');
      if(data.downloads)delete data.downloads[b.title];
    }));
    if(!shelf&&(!location.hash||location.hash==='#today')){
      for(const n of root.querySelectorAll('[data-fetch]')){
        const b=find(n.dataset.fetch);
        if(b)n.outerHTML=source(b);
      }
    }
    if(!root.querySelector('textarea:focus,.advice[open]')&&(shelf||location.hash==='#choose'||location.hash.startsWith('#pick/')))redraw();
  });
  window.peakGrowth = {home, choose, notebook, period};
})();
