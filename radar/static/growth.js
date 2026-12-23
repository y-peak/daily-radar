// 本地选书与实践。只写独立的 growth 键，不修改阅读器或 Android 规划。
(() => {
  'use strict';
  const root = document.querySelector('#peak-app, #growth-shelf');
  if (!root) return;
  const shelf = root.id === 'growth-shelf';
  const key = 'peak.growth.v1';
  const topics = Object.keys(window.readingList);
  const books = topics.flatMap(topic => window.readingList[topic].map(
    ([title,author,summary,task,slug]) => ({topic,title,author,summary,task,slug})));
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
  let ctx, state, records, current, picked, done, exercise, batch = 0;
  function selections() {
    if(window.peakSelections)return window.peakSelections();
    try{return JSON.parse(localStorage.getItem('library.picks'))||{chosen:[],ready:[]}}catch{return {chosen:[],ready:[]}}
  }
  function refresh() {
    ctx = period();
    state = load() || {};
    records = {...state.books};
    const external=selections().external||{};
    for(const title of Object.keys(external)){
      if(!records[title])records[title]={status:'在读'};
    }
    current = state.weeks?.[ctx.week] || {};
    picked = find(current.title);
    done = books.filter(b => records[b.title]?.finished?.startsWith(ctx.month));
    exercise = picked?.task || prompts[ctx.seed % prompts.length][2];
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
    const slug=b.slug||external?.slug||last.slug;
    const ready=slug&&(!slug.startsWith('pg-')||info.ready.includes(slug));
    const pending=slug&&info.chosen.includes(slug)&&!ready;
    const msg=busy.has(b.title)?'正在查找并下载…':info.errors?.[slug]||
      (pending?'已提交，等待 Mac 联网处理。打开书房可查看结果。':
      !ready&&external?.error?'本站未下载。'+(last.message||external.error):
      ready&&external?.slug&&!last.available?'已找到你导入的版本，可直接阅读。':last.message||'');
    const open=ready?'<a class="source" href="/reader/'+esc(slug)+'/">读全文 →</a>':'';
    const other=!ready&&!pending?weRead(b,!!msg&&!busy.has(b.title)):'';
    return '<div class="book-fetch" data-fetch="'+esc(b.title)+'">'+
      (msg?'<p role="status">'+esc(msg)+'</p>':'')+'<div class="actions">'+open+
      (busy.has(b.title)||ready&&!last.retry?'':action('download',pending?'查看进度':msg?'重试下载':'尝试下载 ↓',b))+other+'</div></div>';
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
      if(!root.querySelector('textarea:focus'))redraw();
    }
    else if(!location.hash||location.hash==='#today'){
      for(const n of root.querySelectorAll('[data-fetch]'))if(n.dataset.fetch===b.title)n.outerHTML=source(b);
    }
  }
  function goal() {
    const meter = [1,2,3].map(n=>'<i class="'+(done.length>=n?'filled':'')+'"></i>').join('');
    return '<a class="goal" href="/reader/#growth-shelf"><span class="goal-meter" aria-hidden="true">'+meter+'</span>本月读完 <strong>'+done.length+'</strong> / 3 本</a>';
  }
  function hero() {
    const title = picked ? picked.title : current.skip ? '这周按自己的节奏读' : '这周想读点什么？';
    const sub = picked ? picked.topic+' · '+records[picked.title]?.status : current.skip ?
      '可以继续手头的书，随时回来选。' : '选一个感兴趣的方向，先看看三本书。';
    return '<section class="lead"><div class="kicker">每周选书　/　周日更新</div>'+
      '<h2>'+esc(title)+'</h2><p>'+esc(sub)+'</p>'+
      '<a href="/#choose" class="cta">'+(picked?'查看本周选择':current.skip?'重新选书':'选择方向')+'　→</a>'+
      '<img class="growth-art" alt="" src="/static/sprout.svg?v=21sun"></section>';
  }
  function home(resume) {
    refresh();
    const [topic, question] = prompts[new Date(ctx.today).getUTCDay()];
    return '<div class="lineup"><h1>我的成长</h1>'+goal()+'</div>'+hero()+
      '<div class="split"><section><div class="heading lineup"><h2>阅读</h2><a href="/reader/">我的书房 →</a></div>'+
      (picked?'<div class="sheet inset"><small>本周选读 · '+picked.author+'</small><h3>'+picked.title+'</h3>'+source(picked)+'</div>':'')+
      (resume || (!picked?'<a class="sheet inset bookbit" href="/reader/"><span class="spine">书</span><div class="grow"><small>站内书架</small><h3>技术、文学与思想</h3></div>→</a>':''))+
      '</section><section><div class="heading lineup"><h2>今日一问</h2><small>'+topic+'</small></div>'+
      '<div class="sheet inset"><h3>'+question+'</h3>'+note('day.'+ctx.today,'写下今天的想法')+'</div></section></div>'+
      '<div class="heading lineup"><h2>本周实践</h2><a href="/#practice">去记录 →</a></div>'+
      '<a class="sheet inset bookbit" href="/#practice">'+exercise+'</a>';
  }
  function note(id,label) {
    return '<textarea rows="2" data-note="'+esc(id)+'" aria-label="'+label+'" placeholder="'+label+' · 本机自动保存">'+esc(state.notes?.[id])+'</textarea>';
  }
  function practice() {
    refresh();
    const history = Object.entries(state.notes || {}).filter(([id,v])=>v.trim() && id!=='week.'+ctx.week)
      .sort(([a],[b])=>b.slice(5).localeCompare(a.slice(5)));
    return '<div class="lineup"><h1>实践</h1><small>仅保存在此设备</small></div>'+
      '<div class="sheet inset stack"><small>'+ctx.week+' 起 · '+(picked?picked.title:'本周练习')+'</small><h2>'+exercise+'</h2>'+
      note('week.'+ctx.week,'记录尝试、反馈和下一步')+'</div>'+
      '<h2 class="heading">想法与复盘</h2><div class="sheet inset">'+(history.map(([id,v])=>
        '<details><summary>'+esc(id.slice(5))+' · '+(id.startsWith('day')?'今日一问':id.startsWith('book')?'读书笔记':'本周实践')+'</summary>'+
        '<p class="entry">'+esc(v)+'</p></details>').join('')||'<small>写过的每日想法、读书笔记和往期实践会留在这里。</small>')+'</div>';
  }
  const action = (op, label, b, cls='') => '<button class="'+cls+'" data-growth="'+op+'" data-title="'+esc(b?.title)+'">'+label+'</button>';
  function card(b, candidate=false) {
    const rec = records[b.title] || {};
    return '<article class="selection"><small>'+b.topic+' · '+b.author+'</small><h3>'+b.title+'</h3>'+
      '<p>'+b.summary+'</p><p class="try">试一试　'+b.task+'</p>'+source(b)+
      (candidate && b!==picked ? '<div class="actions">'+action('pick',picked?'换成这本':'本周读它',b,'primary-pick')+
        (rec.status ? '<small>'+rec.status+'</small>':action('later','想读',b))+action('hide','不感兴趣',b)+'</div>' :
        '<div class="actions"><label>状态 <select aria-label="'+b.title+'阅读状态" data-status="'+b.title+'">'+
        statuses.map(s=>'<option'+(s===rec.status?' selected':'')+'>'+s+'</option>').join('')+'</select></label>'+
        (b!==picked && rec.status!=='读完'?action('pick',picked?'换成这本':'本周读它',b):'')+
        '</div><details><summary>读书笔记'+(state.notes?.['book.'+b.title]?' · 已记录':'')+'</summary>'+
        note('book.'+b.title,'哪个观点改变了你的想法？')+'</details>')+'</article>';
  }
  function choose(index) {
    refresh();
    const topic = topics[index];
    const mixed = index==='mix', available=index==='full';
    const intro = '<div class="lineup"><h1>每周选书</h1><a class="source" href="/reader/">书房 →</a></div>';
    if (!topic && !mixed && !available) {
      return intro+(picked?'<h2 class="heading">本周选读</h2>'+card(picked):'')+
        '<h2 class="heading">'+(picked?'想换个方向？':'这周对什么感兴趣？')+'</h2>'+
        '<p>每周日 20:00 更新。每周选 0～1 本，每月目标 3 本。</p>'+
        '<div class="topics">'+topics.map((t,i)=>'<a href="/#pick/'+i+'">'+t+' <span>↗</span></a>').join('')+
        '<a href="/#pick/full">可下载书目 <span>↗</span></a><a href="/#pick/mix">跨领域看看 <span>↗</span></a></div>'+
        '<div class="actions">'+action('skip',picked?'本周先不选，保留书架记录':'这周先跳过')+'<a href="/reader/">回书房继续读 →</a></div>';
    }
    const pool = available ? books.filter(b=>b.slug) : books.filter(b=> b!==picked && (mixed||b.topic===topic) &&
      !['不感兴趣','读完','在读','暂时搁置'].includes(records[b.title]?.status));
    const offset = (ctx.seed+batch*3)%Math.max(1,pool.length);
    const ordered = pool.slice(offset).concat(pool.slice(0,offset));
    const candidates = available ? pool : (mixed ? ordered.filter((b,i)=>ordered.findIndex(x=>x.topic===b.topic)===i) : ordered).slice(0,3);
    return intro+'<div class="lineup heading"><h2>'+(available?'可下载书目':topic||'跨领域')+'</h2><a href="/#choose">换个方向</a></div>'+
      '<p>选「本周读它」会尝试下载，也可单独尝试下载。成功后加入书架，未获取时会说明原因。「想读」只收藏。</p>'+
      (picked?'<p>改选后，《'+picked.title+'》仍保留在书房。</p>':'')+
      '<div class="picks">'+(candidates.map(b=>card(b,true)).join('')||'<p>这个方向暂时没有新候选，可到书房调整阅读状态。</p>')+'</div>'+
      '<div class="actions">'+(!available&&pool.length>3?action('batch','换一批'):'')+action('skip','这周先跳过')+'</div>';
  }
  function library() {
    refresh();
    const saved = books.filter(b=>records[b.title]);
    root.innerHTML = '<div class="lineup"><h1>我的书房</h1>'+goal()+'</div>'+
      '<a class="selection prompt" href="/#choose"><small>每周选书</small><h3>'+(picked?picked.title:current.skip?'本周已跳过，重新选择':'从感兴趣的方向开始')+'　→</h3></a>'+
      (saved.length?'<h2 class="heading">我的书单</h2>'+statuses.map(s=>{
        const group = saved.filter(b=>records[b.title].status===s);
        return group.length?'<details class="group" '+(['在读','待获取'].includes(s)?'open':'')+'><summary>'+s+' · '+group.length+'</summary>'+
          group.map(b=>card(b)).join('')+'</details>':'';
      }).join(''):'')+'<p>手动标为「读完」后计入本月。选书记录保存在此设备。</p>';
  }
  function redraw() {
    if (shelf) library();
    else root.innerHTML = choose(location.hash.split('/')[1]);
  }
  function status(data,b,value) {
    data.books ||= {};
    const old = data.books[b.title];
    data.books[b.title] = {status:value, finished:value==='读完' ? old?.finished || ctx.today : null};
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
    if (op==='batch') { batch++; redraw(); scrollTo(0,0); return; }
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
    window.addEventListener('storage',e=>{if (e.key===key) library();});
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
    if(!root.querySelector('textarea:focus')&&(shelf||location.hash==='#choose'||location.hash.startsWith('#pick/')))redraw();
  });
  window.peakGrowth = {home, choose, practice, period};
})();
