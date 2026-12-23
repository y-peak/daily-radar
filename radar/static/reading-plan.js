// Stable device-local shortlist. Each group starts with the local pick, followed by AI alternatives.
(() => {
  'use strict';
  const goals = {
    build:['验证付费需求','产品与创业','经济与商业','心理与人性'],
    write:['写好小说和短剧','文学与叙事','艺术与审美','表达与成长'],
    people:['读懂人和社会','心理与人性','历史与社会','经济与商业'],
    reset:['理清最近的困惑','哲学与思想','心理与人性','文学与叙事'],
    tools:['把 AI 用进作品','科技与工程','产品与创业','艺术与审美'],
    mix:['按我的近况推荐']
  };
  // Prefer books that address the specific problem over a broad subject match.
  const guides={
    build:[
      ['The Mom Test','先问用户上一次怎么解决问题，分清口头支持和真实付费意愿。'],
      ['精益创业','把最容易赔时间的假设，改成一个低成本实验。'],
      ['从0到1','检查你的目标用户为什么愿意放弃现有方案。'],
      ['定位','想清楚潜在用户会拿你的产品和什么作比较。'],
      ['影响力','观察用户是被优惠打动，还是确实需要这个产品。'],
      ['牛奶可乐经济学','从日常定价反推你的工具适合按次还是按月收费。']
    ],
    write:[
      ['故事','拿自己的短剧对照，检查每一场戏有没有改变人物处境。'],
      ['局外人','练习少写心理描写，试试还能让读者看见多少情绪。'],
      ['老人与海','如果短剧只有一处场景，观察冲突如何逐层升级。'],
      ['理解漫画','把文字改成分镜时，练习省略画面之间的过程。'],
      ['写作这回事','拿一段初稿做删改，比较节奏有没有变快。']
    ],
    people:[
      ['社会心理学','从一次团队分歧出发，区分个人选择和环境压力。'],
      ['思考，快与慢','回看一次凭直觉作出的判断，检查遗漏的信息。'],
      ['乡土中国','用熟人社会的视角理解信任是怎么建立的。'],
      ['贫穷的本质','试着把看似不合理的行为放回资源受限的处境里。']
    ],
    reset:[
      ['沉思录','把日常焦虑拆成能采取行动和暂时无法控制的两部分。'],
      ['庄子','换个角度观察眼前的得失，给自己留一点余地。'],
      ['非暴力沟通','分开描述发生的事和自己的感受，再看需要什么。'],
      ['活着','借一个人的经历，安静地想想变化中最想保留什么。']
    ],
    tools:[
      ['深入理解 AI Agent','找一段创作中反复手动完成的操作，考虑交给工具处理。'],
      ['深入理解 AI Infra','把生成时间和使用成本放到一起，评估创作流程能否长期使用。'],
      ['用户体验要素','从用户任务出发，删掉作品里多余的 AI 功能。'],
      ['观看之道','用同一画面的不同解读，检验生成画面是否传达了预期情绪。']
    ]
  };
  const roles=['本周重点','延伸阅读','换个视角'];
  const tracks={
    实用:['产品与创业','科技与工程','表达与成长'],
    认知:['经济与商业','心理与人性','历史与社会','哲学与思想'],
    滋养:['文学与叙事','艺术与审美']
  };
  const track=b=>Object.keys(tracks).find(t=>tracks[t].includes(b.topic));
  const weight={'产品与创业':20,'心理与人性':15,'文学与叙事':15,'科技与工程':5};
  const questions={
    '产品与创业':'哪条假设可以在下次写代码前验证？',
    '经济与商业':'哪种成本或激励容易被我忽略？',
    '文学与叙事':'换一个人讲述，这一幕会发生什么变化？',
    '艺术与审美':'哪个细节最先引导了我的注意力？',
    '表达与成长':'下一次沟通时，我想先改变哪个动作？',
    '心理与人性':'这个判断有多少来自情境而非性格？',
    '历史与社会':'如果换一种制度，人物还会做同样的选择吗？',
    '哲学与思想':'我最不同意哪一点，为什么？',
    '科技与工程':'这个方法在我的项目里有什么使用边界？'
  };
  function eligible(b,records,picked){
    return b!==picked && !['在读','不感兴趣','读完','暂时搁置'].includes(records[b.title]?.status);
  }
  function shortlist({pool,books,records,done,seed,seen={},previous=[],focus=[],mode}){
    const interests={},visits={},covered=new Set(done.map(track));
    for(const b of books){
      const r=records[b.title];
      if(!r)continue;
      const boost=({'想读':3,'在读':4,'读完':2,'不感兴趣':-3})[r.status]||0;
      interests[b.topic]=(interests[b.topic]||0)+boost+(r.feedback==='more'?12:r.feedback==='less'?-15:0);
      if(['在读','读完'].includes(r.status))visits[b.topic]=(visits[b.topic]||0)+1;
    }
    const guide=guides[mode]||[];
    const chosen=[],groups=[];
    const tie=b=>Array.from(b.title).reduce((x,c)=>(Math.imul(x,31)+c.codePointAt(0))>>>0,seed)%101/20;
    const fresh=pool.filter(b=>!previous.includes(b.title));
    const options=fresh.length>=3?fresh:pool;
    function score(b,slot){
      const rec=records[b.title],age=seed-seen[b.title],kind=track(b);
      const bias=Math.max(-20,Math.min(20,interests[b.topic]||0));
      const priority=focus.indexOf(b.topic);
      let n=tie(b)+(weight[b.topic]||10)+(b.slug?4:0)+(rec?.status==='想读'?24:0);
      n+=slot===2?-10*(visits[b.topic]||0)+Math.min(0,bias):bias;
      const match=guide.findIndex(row=>row[0]===b.title);
      if(slot<2&&match>=0)n+=36-match*3;
      if(!covered.has(kind))n+=14;
      if(slot<2&&priority!==-1)n+=slot===0?[80,48,30][priority]:42;
      if(slot===2&&priority!==-1)n-=16;
      if(chosen.some(c=>c.topic===b.topic))n-=120;
      if(chosen.some(c=>track(c)===kind))n-=slot===2?42:12;
      if(age>=0&&age<4)n-=[110,70,36,18][age];
      if(previous.includes(b.title))n-=300;
      if(rec?.status==='待获取')n-=25;
      return n;
    }
    for(let slot=0;slot<3;slot++){
      const available=options.filter(b=>!chosen.includes(b));
      if(!available.length)break;
      const primary=available.filter(b=>b.topic===focus[0]);
      const candidates=slot===0&&primary.length?primary:available;
      chosen.push(candidates.sort((a,b)=>score(b,slot)-score(a,slot))[0]);
    }
    for(const b of chosen){
      const alt=options.filter(x=>x.topic===b.topic&&!chosen.includes(x)&&!groups.flat().includes(x.title)
        && !(seed-seen[x.title]<2));
      alt.sort((a,c)=>score(c,0)-score(a,0));
      groups.push([b.title,...alt.slice(0,2).map(x=>x.title)]);
    }
    return groups;
  }
  function reason(b,slot,records,done,focus,mode){
    const specific=guides[mode]?.find(row=>row[0]===b.title);
    if(specific)return specific[1];
    if(records[b.title]?.status==='想读')return '从你的想读清单里选出，适合这周开始。';
    if(b.imported)return '来自你的个人书库，可以直接读全文。';
    if(focus.includes(b.topic))return ['从这周的问题出发，先读一个具体切口。','沿着这个问题，补充另一种解法。','从相邻领域看同一个问题。'][slot];
    const related=Object.entries(records).find(([title,r])=>r.feedback==='more'&&
      window.readingList[b.topic]?.some(row=>row[0]===title));
    if(related)return '你希望多看《'+related[0]+'》这类书，可以沿这个方向继续。';
    if(done.length&&!done.some(x=>track(x)===track(b)))return '本月还没读完'+track(b)+'类的书，给这个方向留一点时间。';
    return ['先从'+b.topic+'入手，挑一个能用在自己作品里的方法。','从'+b.topic+'里找一个值得对照的场景。','试试'+b.topic+'，给熟悉的问题找一个新角度。'][slot];
  }
  window.readingPlan={goals,roles,tracks,track,questions,eligible,shortlist,reason};
})();
