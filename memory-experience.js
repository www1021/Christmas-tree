// One lifecycle coordinates the 3D locket, modal reader and return journey.
import { swipePage } from './touch-gestures.js';

export function createMemoryExperience({ getScene, getPhotos, getTitle, beforeOpen, notify }) {
  const dialog=document.querySelector('#memory-dialog');
  const paper=dialog.querySelector('.memory-paper');
  const image=document.querySelector('#memory-image');
  const title=document.querySelector('#memory-title');
  const counter=document.querySelector('#memory-position');
  const progress=document.querySelector('#memory-progress');
  const previous=document.querySelector('#memory-previous');
  const next=document.querySelector('#memory-next');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let current=0,phase='idle',epoch=0,paperAnimation=null,returnFocus=null;
  const immediate=()=>reduced.matches||Boolean(getScene()?.paused);

  function setPhase(value) {
    phase=value;dialog.dataset.phase=value;
    document.body.classList.toggle('memory-journey',value!=='idle');
    document.body.classList.toggle('memory-reading',value==='reading'||value==='reveal'||value==='changing');
    previous.disabled=next.disabled=value!=='reading';
    dialog.setAttribute('aria-busy',String(['approach','changing','return'].includes(value)));
    paper.setAttribute('aria-hidden',String(value==='idle'||value==='approach'||value==='return'));
    paper.inert=value==='idle'||value==='approach'||value==='return';
    progress.textContent=value==='approach'?'这段回忆，正在靠近。':value==='return'?'把回忆，轻轻放回树上。':'';
  }
  function preload(source) {
    return new Promise((resolve,reject)=>{
      const photo=new Image();
      const timer=setTimeout(()=>finish(new Error('Photo loading timed out')),8000);
      function finish(error){clearTimeout(timer);photo.onload=photo.onerror=null;error?reject(error):resolve();}
      photo.onload=()=>finish();photo.onerror=()=>finish(new Error('Photo could not be loaded'));photo.src=source;
    });
  }
  function setPhoto(index,source) {
    current=index;image.src=source;image.alt=`第 ${index+1} 张回忆照片`;
    title.textContent=getTitle(index);counter.textContent=`${index+1} / ${getPhotos().length}`;
  }
  function rectTransform(rect) {
    const box=paper.getBoundingClientRect();
    if(!rect||!box.width||!box.height)return 'translateY(18px) scale(.84) rotate(0deg)';
    const x=rect.x-(box.left+box.width/2),y=rect.y-(box.top+box.height/2);
    const scale=Math.min(.86,Math.max(.18,Math.min(rect.width/box.width,rect.height/box.height)));
    return `translate(${x}px,${y}px) scale(${scale}) rotate(0deg)`;
  }
  async function animatePaper(keyframes,duration) {
    paperAnimation?.cancel();
    const animation=paper.animate(keyframes,{duration:immediate()?0:duration,easing:'cubic-bezier(.22,.75,.24,1)'});
    paperAnimation=animation;
    try{await animation.finished;}catch{}
    if(paperAnimation===animation)paperAnimation=null;
  }
  async function open(index) {
    if(phase==='return'||(phase!=='idle'&&phase!=='reading'))return;
    const photos=getPhotos();if(!photos.length)return;
    const chosen=((index%photos.length)+photos.length)%photos.length;
    const source=photos[chosen],ticket=++epoch;
    if(phase==='reading') {
      setPhase('changing');
      try{
        await preload(source);if(ticket!==epoch)return;
        await animatePaper([{opacity:1},{opacity:.15,transform:'translateX(-8px) rotate(-1deg)'}],110);
        if(ticket!==epoch)return;
        setPhoto(chosen,source);
        await animatePaper([{opacity:.15,transform:'translateX(8px) rotate(-1deg)'},{opacity:1,transform:'rotate(-1deg)'}],210);
        if(ticket===epoch)setPhase('reading');
      }catch{if(ticket===epoch){setPhase('reading');notify('这张照片暂时没能打开，请再试一次。');}}
      return;
    }
    const active=document.activeElement;
    returnFocus=active?.closest('.drawer')?document.querySelector('#open-album'):active?.matches('button,a')?active:document.querySelector('#scene');
    beforeOpen();setPhase('approach');
    image.src='/assets/memory-cover.svg';counter.textContent=`${chosen+1} / ${photos.length}`;
    title.textContent='一段回忆，正在靠近';
    dialog.showModal();
    try{
      const [rect]=await Promise.all([getScene()?.focusMemory(chosen,{immediate:immediate()}),preload(source)]);
      if(ticket!==epoch)return;
      setPhoto(chosen,source);setPhase('reveal');
      const origin=rectTransform(rect);
      getScene()?.setMemoryRevealed(true);
      await animatePaper([{opacity:0,transform:origin,filter:'blur(3px)'},{opacity:1,transform:'rotate(-1deg)',filter:'blur(0px)'}],410);
      if(ticket===epoch)setPhase('reading');
    }catch{
      if(ticket===epoch){notify('照片没有读成功，请再打开一次。');await close();}
    }
  }
  async function close() {
    if(phase==='idle'||phase==='return')return;
    const wasReading=['reading','reveal','changing'].includes(phase);
    const ticket=++epoch;
    // Capture the visible pose before cancelling an in-flight reveal or page change.
    const visibleTransform=getComputedStyle(paper).transform;
    const visibleOpacity=getComputedStyle(paper).opacity;
    paperAnimation?.cancel();paperAnimation=null;
    setPhase('return');
    if(wasReading){
      await animatePaper([{opacity:visibleOpacity,transform:visibleTransform},{opacity:0,transform:rectTransform(getScene()?.memoryRect),filter:'blur(2px)'}],260);
      if(ticket!==epoch)return;
    }
    await getScene()?.returnMemory({immediate:immediate()});
    if(ticket!==epoch)return;
    dialog.close();image.src='/assets/memory-cover.svg';setPhase('idle');
    returnFocus?.focus({preventScroll:true});
  }
  previous.addEventListener('click',()=>open(current-1));
  next.addEventListener('click',()=>open(current+1));
  dialog.querySelector('.memory-close').addEventListener('click',close);
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('click',event=>{
    if(event.target.closest('button,.memory-paper,.memory-navigation'))return;
    close();
  });
  dialog.addEventListener('keydown',event=>{
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
      event.preventDefault();event.stopPropagation();if(phase==='reading')open(current+(event.key==='ArrowLeft'?-1:1));
    }
  });
  dialog.addEventListener('close',()=>{
    // Handle an external/native close without leaving a locket detached.
    if(phase!=='idle'&&phase!=='return'){
      ++epoch;paperAnimation?.cancel();getScene()?.returnMemory({immediate:true});
      image.src='/assets/memory-cover.svg';setPhase('idle');
    }
  });

  // Touch-only page turn. Desktop click/Escape paths above are untouched.
  let touchStart=null;
  paper.addEventListener('touchstart',e=>{
    if(phase!=='reading'||e.touches.length!==1)return;
    touchStart={x:e.touches[0].clientX,y:e.touches[0].clientY};
  },{passive:true});
  paper.addEventListener('touchend',e=>{
    if(!touchStart||phase!=='reading')return;
    const end=e.changedTouches[0],start=touchStart;touchStart=null;
    const step=swipePage(start,{x:end.clientX,y:end.clientY});
    if(step)open(current+step);
  },{passive:true});
  paper.addEventListener('touchcancel',()=>{touchStart=null;},{passive:true});

  setPhase('idle');
  return {open,close,get phase(){return phase;},get current(){return current;}};
}
