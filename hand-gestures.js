const fingers=[[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]];
export function classifyHand(landmarks,worldLandmarks,aspect=4/3,previous='hover') {
  if(!landmarks||landmarks.length!==21||landmarks.some(p=>![p.x,p.y].every(Number.isFinite)))return null;
  const world=worldLandmarks?.length===21&&worldLandmarks.every(p=>[p.x,p.y,p.z].every(Number.isFinite));
  const points=world?worldLandmarks:landmarks;
  const vector=(a,b)=>[(points[b].x-points[a].x)*(world?1:aspect),points[b].y-points[a].y,world?points[b].z-points[a].z:0];
  const distance=(a,b)=>Math.hypot(...vector(a,b));
  const palm=Math.max(distance(0,9),distance(5,17),.00001);
  const imagePalm=Math.max(Math.hypot((landmarks[9].x-landmarks[0].x)*aspect,landmarks[9].y-landmarks[0].y),Math.hypot((landmarks[17].x-landmarks[5].x)*aspect,landmarks[17].y-landmarks[5].y));
  if(imagePalm<.055)return {gesture:'far',x:1-landmarks[8].x,y:landmarks[8].y,gap:Infinity};
  const straight=([base,joint,,tip])=>{
    const a=vector(base,joint),b=vector(joint,tip),den=Math.hypot(...a)*Math.hypot(...b);
    const aligned=den>0?a.reduce((v,x,i)=>v+x*b[i],0)/den:0;
    return aligned>.5&&distance(tip,0)>distance(joint,0)*1.12;
  };
  const extended=fingers.map(straight);
  const curled=fingers.every(([base,joint,,tip])=>distance(tip,base)<palm*.63&&distance(tip,0)<distance(joint,0)*1.05);
  const gap=distance(4,8)/palm;
  let gesture='hover';
  if(curled&&distance(4,9)<palm*.95)gesture='fist';
  else if(gap<(previous==='pinch'?.48:.31))gesture='pinch';
  else if(extended.every(Boolean))gesture='open';
  return {gesture,x:Math.min(1,Math.max(0,1-landmarks[8].x)),y:Math.min(1,Math.max(0,landmarks[8].y)),gap};
}

export function createGestureTracker() {
  let candidate='none',candidateSince=0,stable='none',lastSeen=-Infinity,lastAt=null,x=.5,y=.5;
  const delays={pinch:105,open:200,fist:230,hover:100,far:140};
  return {
    reset(){candidate=stable='none';candidateSince=0;lastSeen=-Infinity;lastAt=null;x=y=.5;},
    update(landmarks,worldLandmarks,now,aspect=4/3){
      const result=classifyHand(landmarks,worldLandmarks,aspect,stable);
      if(!result){
        if(now-lastSeen<180)return {present:false,gesture:stable,x,y,changed:false,held:true};
        const changed=stable!=='none';stable=candidate='none';lastAt=null;
        return {present:false,gesture:'none',x,y,changed};
      }
      const reacquired=now-lastSeen>180;lastSeen=now;
      const dt=lastAt===null?0:Math.max(0,Math.min(100,now-lastAt));lastAt=now;
      const alpha=reacquired?1:1-Math.exp(-dt/48);
      x+=(result.x-x)*alpha;y+=(result.y-y)*alpha;
      if(result.gesture!==candidate||reacquired){candidate=result.gesture;candidateSince=now;}
      let changed=false;
      if(candidate!==stable&&now-candidateSince>=(delays[candidate]??100)){stable=candidate;changed=true;}
      return {present:true,gesture:stable,x,y,changed,gap:result.gap};
    },
  };
}

// Reading pagination: the whole hand slides sideways. The gesture itself does not
// matter, which keeps paging from depending on a pinch being recognised mid-swipe.
export const PAGE_SWIPE_FIRE=.09;
export const PAGE_ANCHOR_GRACE=300;
export const READING_SETTLE_MS=240;
export function createHandActions() {
  let pinchArmed=true,mode=null,fistSince=null,closed=false,swipeAnchor=null,swipeSeenAt=-Infinity,travel=0,readingSince=null;
  function releaseAnchor(){swipeAnchor=null;travel=0;}
  return {
    reset(){pinchArmed=true;mode=null;fistSince=null;closed=false;releaseAnchor();swipeSeenAt=-Infinity;readingSince=null;},
    // 0..1 of the distance needed for the next page, for the cursor ring.
    dragProgress(){return swipeAnchor===null?0:Math.min(1,Math.abs(travel)/PAGE_SWIPE_FIRE);},
    update(hand,phase,now){
      if(phase==='reading'||phase==='changing')readingSince??=now;else readingSince=null;
      if(!hand.present){
        fistSince=null;
        // A hand that flickers out for a few frames must not lose the swipe anchor.
        if(phase!=='reading'||now-swipeSeenAt>PAGE_ANCHOR_GRACE)releaseAnchor();
        return null;
      }
      if(hand.gesture!=='pinch')pinchArmed=true;
      if(phase==='reading'){
        if(hand.gesture==='fist'){
          fistSince??=now;releaseAnchor();
          if(!closed&&now-fistSince>=650){closed=true;return 'close';}
          return null;
        }
        fistSince=null;closed=false;
        swipeSeenAt=now;
        // Ignore the first fraction of a second: the hand is often still drifting away
        // from the ornament it just opened, so the anchor follows it instead.
        if(now-readingSince<READING_SETTLE_MS){swipeAnchor=hand.x;travel=0;return null;}
        if(swipeAnchor===null){swipeAnchor=hand.x;travel=0;}
        travel=hand.x-swipeAnchor;
        if(Math.abs(travel)>=PAGE_SWIPE_FIRE){
          // Move the detent to the hand instead of waiting for a return-to-centre,
          // so holding still never repeats and a long swipe keeps turning pages.
          const step=travel>0?1:-1;
          swipeAnchor=hand.x;travel=0;
          return step>0?'next':'previous';
        }
        return null;
      }
      fistSince=null;closed=false;
      releaseAnchor();
      if(phase!=='idle')return null;
      // Pinch is no longer required, only a faster alternative to hovering.
      if(hand.gesture==='pinch'&&pinchArmed){pinchArmed=false;return 'select';}
      if(hand.changed&&hand.gesture==='open'&&mode!=='stars'){mode='stars';return 'spread';}
      if(hand.changed&&hand.gesture==='fist'&&mode!=='tree'){mode='tree';return 'gather';}
      return null;
    },
    // Manual mode changes must not be masked by the last camera command.
    clearMode(){mode=null;},
  };
}
