'use strict';
const $ = s=>document.querySelector(s);
const zh = document.documentElement.lang.startsWith('zh');
const say = (en,cn)=>zh?cn:en;
const cp=$('.copy');
cp.addEventListener('click',async()=>{
  const el=$('#snippet');
  try{
    await navigator.clipboard.writeText(el.textContent);
    cp.textContent=say('Copied ✓','已复制 ✓');
  }catch{
    const range=document.createRange();range.selectNodeContents(el);
    getSelection().removeAllRanges();getSelection().addRange(range);
    cp.textContent=say('Selected · copy manually','已选中，请手动复制');
  }
});
const frame=$('#demo');
if(frame){
  const buttons=[...document.querySelectorAll('[data-track]')], cover=$('#play'), note=$('#note');
  let seq=0;
  function show(mode){
    const id=++seq;
    const paused=mode!=='play', src=mode==='after'?frame.dataset.after:frame.dataset.before;
    const fallback=()=>{if(id!==seq)return;note.textContent=say('Open the scene on a local web server with WebGL enabled.','请通过本地网址打开，浏览器需支持 WebGL。');frame.hidden=true;cover.hidden=false};
    if(location.protocol==='file:'){fallback();return}
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.track===mode)));
    note.textContent=say('Loading the 3D scene…','正在加载三维场景…');
    const unlock=()=>{buttons.forEach(b=>b.disabled=false);cover.disabled=false};
    buttons.forEach(b=>b.disabled=true);cover.disabled=true;
    const expiry=setTimeout(()=>{frame.onload=null;fallback();unlock()},15000);
    frame.onload=()=>{
      if(seq!==id)return;
      try{
        const w=frame.contentWindow;
        if(!w.READY||!w.STAGE)throw Error('WebGL');
        w.STAGE.playing=!paused;w.seekTo(paused?9.4:0);
        frame.hidden=false;cover.hidden=true;
        note.textContent=mode==='after'?say('9.4s · 4 × 1 × 5 = 20 cubes · $20 million','9.4 秒 · 4 × 1 × 5 = 20 块 · 2,000 万美元'):mode==='before'?say('9.4s · 2 × 1 × 5 = 10 cubes · $10 million','9.4 秒 · 2 × 1 × 5 = 10 块 · 1,000 万美元'):say('Original scene · 24s · local WebGL preview','原始场景 · 24 秒 · 本地 WebGL 预览');
      }catch{fallback()}finally{clearTimeout(expiry);unlock()}
    };
    frame.hidden=false;
    frame.src=src+'?aspect=16:9&hud='+(paused?'0':'1');
  }
  cover.addEventListener('click',()=>show('play'));
  buttons.forEach(b=>b.addEventListener('click',()=>show(b.dataset.track)));
}
