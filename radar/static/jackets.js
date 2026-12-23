// Reference editions only. Thumbnails are served locally, never look up private imports.
(() => {
  'use strict';
  const editions=new Map(Object.entries({
    '思考，快与慢':'9787508633558','影响力':'9787300072487','The Mom Test':'9781492180746',
    '活着':'9787506365437','老人与海':'9787532723447','万历十五年':'9787108009821',
    '黑客与画家':'9787115249494','乌合之众':'9787801093660','如何阅读一本书':'9787100040945'
  }));
  const designs=new Map(Object.entries({'深入理解 AI Agent':0,'深入理解 AI Infra':1,'呐喊':2,'孙子兵法':3,'史记':4,'论语':5}));
  function cover(name,privateCopy=false) {
    const title=String(name||'阅读');
    const isbn=!privateCopy&&editions.get(title);
    const style=designs.get(title)??Array.from(title).reduce((a,c)=>a+c.codePointAt(0),0)%6;
    const label=document.createElement('b');
    label.textContent=title.replace(/^深入理解 AI /,'AI ').slice(0,15);
    const image=isbn?'<img alt="" loading="lazy" src="/static/covers/'+isbn+'.jpg">':'';
    return '<span aria-hidden="true" class="jacket print-'+style+'">'+label.outerHTML+image+'</span>';
  }
  document.addEventListener('error',e=>{
    if(e.target.matches?.('.jacket img'))e.target.remove();
  },true);
  for(const el of document.querySelectorAll('[data-jacket]')){
    const book=el.closest('[data-book]');
    el.outerHTML=cover(book.dataset.bookTitle,book.dataset.book.startsWith('local-'));
  }
  window.peakCover=cover;
})();
