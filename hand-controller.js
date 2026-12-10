import { createGestureTracker,createHandActions } from './hand-gestures.js';

export function createHandController({getScene,getMemory,setSpread,openMemory,closeDrawers,notify}) {
  const $=selector=>document.querySelector(selector);
  const video=$('#hand-video'),canvas=$('#hand-skeleton'),context=canvas.getContext('2d');
  const status=$('#hand-status'),start=$('#hand-start'),stopButton=$('#hand-stop'),hud=$('#hand-hud'),cursor=$('#hand-cursor');
  const tracker=createGestureTracker(),actions=createHandActions();
  let state='off',token=0,stream=null,engine=null,raf=0,lastVideo=-1,lastInference=0,pendingTarget=-1,targetSince=0,sessionTarget=-1,queuedTurn=0;
  let tracks=[],overlayVisible=true,lastOpened=-1,leftTargets=true,openCooldown=0;
  const connections=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];
  const labels={none:'把手放进画面',far:'手再靠近一些',hover:'食指指向一枚小相框，停稳即打开',pinch:'捏合也可以打开',open:'张开手 · 星光展开',fist:'握拳 · 星光聚拢'};
  // Dwell before a hovered ornament opens by itself. No pinch is needed, so this is
  // the only confirmation: long enough to aim deliberately, short enough to feel direct.
  const DWELL_MS=340;
  function setState(value,message){
    state=value;status.textContent=message;status.dataset.state=value;
    const loading=['loading','permission'].includes(value),running=value==='running';
    start.disabled=loading||running;start.textContent=loading?'正在准备…':running?'手势已开启':value==='error'?'重试开启摄像头':'开启摄像头';
    stopButton.hidden=!(loading||running);$('#hand-reader-stop').hidden=!running;
    $('#open-guide').setAttribute('aria-label',running?'手势控制，摄像头已开启':'手势控制');
    $('#open-guide').classList.toggle('camera-on',running);
  }
  function clearPointer(){
    cursor.hidden=true;cursor.classList.remove('over-memory','locked','dragging');
    cursor.style.setProperty('--lock','0');
    getScene()?.clearHandHover();pendingTarget=-1;sessionTarget=-1;targetSince=0;
  }
  function pulse(selector){
    const button=$(selector);if(!button)return;
    button.classList.remove('gesture-pulse');void button.offsetWidth;button.classList.add('gesture-pulse');
    setTimeout(()=>button.classList.remove('gesture-pulse'),460);
  }
  function turnPage(delta){
    const memory=getMemory();
    // A page change animates for ~320ms; remember the request instead of dropping it.
    if(memory.phase==='changing'){queuedTurn=delta;return;}
    if(memory.phase!=='reading')return;
    openMemory(memory.current+delta);pulse(delta>0?'#memory-next':'#memory-previous');
  }
  function stop(message='摄像头已关闭'){
    ++token;cancelAnimationFrame(raf);raf=0;
    stream?.getTracks().forEach(track=>track.stop());stream=null;tracks=[];
    video.pause();video.srcObject=null;
    const old=engine;engine=null;try{old?.close();}catch{}
    tracker.reset();actions.reset();clearPointer();queuedTurn=0;hud.hidden=true;
    lastOpened=-1;leftTargets=true;openCooldown=0;
    $('#hand-preview').hidden=true;$('#hand-overlay-toggle').hidden=true;
    context.clearRect(0,0,canvas.width,canvas.height);
    document.body.appendChild(cursor); // Dialog cursor is moved back on the next active frame.
    setState('off',message);
  }
  function fail(error){
    stop();
    let message='手势识别没有启动，请重试。';
    if(error?.name==='NotAllowedError'||error?.name==='SecurityError')message='摄像头未获允许。请在浏览器地址栏允许此页面使用摄像头，再重试。';
    else if(error?.name==='NotFoundError')message='没有找到摄像头，请连接摄像头后重试。';
    else if(error?.name==='NotReadableError'||error?.name==='TrackStartError')message='摄像头可能正被其他应用占用，关闭占用它的应用后重试。';
    else if(error?.name==='UnsupportedError')message='当前页面无法使用摄像头，请用 HTTPS 或本机 localhost，并使用支持摄像头的浏览器。';
    else if(error?.name==='ModelError')message='手势模型没有加载成功。请确认项目内的 vision 文件完整，然后重试。';
    setState('error',message);notify(message);
  }
  function draw(landmarks){
    const w=canvas.width,h=canvas.height;context.clearRect(0,0,w,h);if(!landmarks)return;
    context.strokeStyle='#e8c58c';context.lineWidth=1.8;context.beginPath();
    for(const [a,b] of connections){context.moveTo(landmarks[a].x*w,landmarks[a].y*h);context.lineTo(landmarks[b].x*w,landmarks[b].y*h);}context.stroke();
    context.fillStyle='#fff1d3';for(const p of landmarks){context.beginPath();context.arc(p.x*w,p.y*h,2,0,Math.PI*2);context.fill();}
  }
  function handle(hand,now){
    const memory=getMemory(),phase=memory.phase,reading=phase==='reading';
    const allowed=phase==='idle'&&$('#guide').hidden&&$('#studio').hidden;
    const swiping=reading&&hand.present&&hand.gesture!=='fist';
    // Run the gesture state first so the cursor can show this frame's swipe progress,
    // but dispatch afterwards: opening a photo needs the hover target resolved below.
    const action=actions.update(hand,phase,now);
    const dragProgress=actions.dragProgress();
    $('#hand-hud-text').textContent=reading
      ?(swiping?'左右滑动翻页 · 握拳片刻收回':'手放回画面，左右滑动翻页')
      :hand.present?(labels[hand.gesture]||labels.hover):'把手放进画面';
    let opened=false;
    if(!hand.present||hand.gesture==='none'||hand.gesture==='far'){clearPointer();}
    else if(!allowed&&!reading){clearPointer();}
    else{
      const point={x:hand.x*innerWidth,y:hand.y*innerHeight};
      // Aspect-correct mapping: video is uncropped; x is already mirrored once in the classifier.
      const parent=$('#memory-dialog').open?$('#memory-dialog'):document.body;
      if(cursor.parentElement!==parent)parent.appendChild(cursor);
      cursor.style.left=`${point.x}px`;cursor.style.top=`${point.y}px`;
      cursor.hidden=false;
      cursor.classList.toggle('pinching',hand.present&&hand.gesture==='pinch');
      cursor.classList.toggle('dragging',swiping);
      if(reading){
        // Reading only needs the swipe position, so skip hit-testing against the tree.
        cursor.classList.remove('over-memory','locked');
        cursor.style.setProperty('--lock',swiping?dragProgress.toFixed(3):'0');
        getScene()?.clearHandHover();
      }else{
        const target=getScene()?.handTargetAt(point.x,point.y)??-1;
        if(target<0){
          // Leaving every ornament re-arms the photo that was just closed.
          pendingTarget=-1;sessionTarget=-1;targetSince=now;leftTargets=true;
          cursor.classList.remove('over-memory','locked');
          cursor.style.setProperty('--lock','0');
          cursor.setAttribute('aria-label','手势光标');
        }else{
          if(target!==pendingTarget){pendingTarget=target;targetSince=now;}
          const progress=Math.min(1,(now-targetSince)/DWELL_MS);
          const locked=progress>=1;
          if(locked)sessionTarget=target;
          cursor.classList.add('over-memory');cursor.classList.toggle('locked',locked);
          cursor.style.setProperty('--lock',progress.toFixed(3));
          cursor.setAttribute('aria-label',`指向第 ${target+1} 张回忆`);
          // Pointing is the whole interaction now; the ring is the confirmation.
          if(locked&&now>=openCooldown&&(leftTargets||target!==lastOpened)){
            lastOpened=target;leftTargets=false;openCooldown=now+900;opened=true;
            clearPointer();openMemory(target);
          }
        }
      }
    }
    if(opened)return;
    if(action==='close'){openCooldown=now+900;memory.close();}
    else if(reading&&(action==='next'||action==='previous'))turnPage(action==='next'?1:-1);
    else if(allowed){
      // Spreading while aimed at an ornament would fight the opening photo.
      if(action==='spread'&&pendingTarget<0)setSpread(true);
      else if(action==='gather'&&pendingTarget<0)setSpread(false);
      else if(action==='select'){
        // Pinch stays as a shortcut: it opens the aimed ornament without waiting.
        const target=pendingTarget>=0?pendingTarget:sessionTarget;
        if(target>=0){lastOpened=target;leftTargets=false;openCooldown=now+900;clearPointer();openMemory(target);}
        else $('#hand-hud-text').textContent='先指向一枚相框，停稳就会打开';
      }
    }
    if(queuedTurn&&memory.phase==='reading'){const delta=queuedTurn;queuedTurn=0;turnPage(delta);}
  }
  function tick(now,epoch){
    if(epoch!==token||!engine||state!=='running')return;
    if(!stream?.active||tracks.some(track=>track.readyState==='ended')){stop('摄像头已断开，可重新开启');return;}
    if(video.readyState>=2&&video.currentTime!==lastVideo&&now-lastInference>=55){
      lastVideo=video.currentTime;lastInference=now;
      try{
        const result=engine.detectForVideo(video,now);
        if(epoch!==token)return;
        const landmarks=result.landmarks?.[0],world=result.worldLandmarks?.[0];
        draw(landmarks);handle(tracker.update(landmarks,world,now,video.videoWidth/video.videoHeight||4/3),now);
      }catch(error){fail(error);return;}
    }
    raf=requestAnimationFrame(time=>tick(time,epoch));
  }
  async function begin(){
    if(['loading','permission','running'].includes(state))return;
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){fail({name:'UnsupportedError'});return;}
    const epoch=++token;
    setState('loading','正在加载本地手势模型…');
    let localEngine=null,localStream=null;
    try{
      const {FilesetResolver,HandLandmarker}=await import('@mediapipe/tasks-vision');
      const vision=await FilesetResolver.forVisionTasks('/vision/wasm');
      if(epoch!==token)return;
      const options={baseOptions:{modelAssetPath:'/vision/hand_landmarker.task',delegate:'GPU'},runningMode:'VIDEO',numHands:1,minHandDetectionConfidence:.6,minHandPresenceConfidence:.6,minTrackingConfidence:.6};
      try{localEngine=await HandLandmarker.createFromOptions(vision,options);}catch(error){
        if(epoch!==token)return;
        try{localEngine=await HandLandmarker.createFromOptions(vision,{...options,baseOptions:{...options.baseOptions,delegate:'CPU'}});}catch{throw {name:'ModelError'};}
      }
      if(epoch!==token){localEngine.close();return;}
      engine=localEngine;setState('permission','请在浏览器提示中允许摄像头…');
      localStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480},frameRate:{ideal:24,max:30}},audio:false});
      if(epoch!==token){localStream.getTracks().forEach(track=>track.stop());return;}
      stream=localStream;tracks=stream.getVideoTracks();video.srcObject=stream;
      await video.play();
      if(epoch!==token){localStream.getTracks().forEach(track=>track.stop());return;}
      canvas.width=video.videoWidth||640;canvas.height=video.videoHeight||480;
      for(const track of tracks)track.addEventListener('ended',()=>{if(epoch===token)stop('摄像头已断开，可重新开启');},{once:true});
      tracker.reset();actions.reset();lastVideo=-1;lastInference=0;
      setState('running','已开启 · 图像仅在本页处理');hud.hidden=false;
      overlayVisible=true;$('#hand-preview').hidden=false;$('#hand-overlay-toggle').hidden=false;
      $('#hand-overlay-toggle').textContent='隐藏取景';$('#hand-overlay-toggle').setAttribute('aria-pressed','false');
      closeDrawers();notify('手势已开启：食指指向相框停稳即打开，看照片时左右滑动手掌翻页，握拳收回。');
      raf=requestAnimationFrame(now=>tick(now,epoch));
    }catch(error){
      if(epoch!==token){localStream?.getTracks().forEach(track=>track.stop());return;}
      fail(error);
    }
  }
  start.addEventListener('click',begin);stopButton.addEventListener('click',()=>stop());
  $('#hand-hud-stop').addEventListener('click',()=>stop());$('#hand-reader-stop').addEventListener('click',()=>stop());
  $('#hand-overlay-toggle').addEventListener('click',()=>{
    overlayVisible=!overlayVisible;$('#hand-preview').hidden=!overlayVisible;
    $('#hand-overlay-toggle').textContent=overlayVisible?'隐藏取景':'显示取景';$('#hand-overlay-toggle').setAttribute('aria-pressed',String(!overlayVisible));
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&state!=='off')stop('切到后台后已关闭摄像头，可重新开启');});
  window.addEventListener('pagehide',()=>stop());
  setState('off','尚未开启摄像头');
  return {stop,begin,clearMode:()=>actions.clearMode(),get state(){return state;}};
}
