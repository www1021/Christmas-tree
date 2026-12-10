import { memories as defaultMemories, MAX_PHOTOS } from './memories.js';
import { pinchDistance, zoomFromPinch } from './touch-gestures.js';
import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const palette = {
  gold: { light: '#f4ce89', pale: '#fff0d4', metal: '#cbaa6c', accent: '#753b3b', body: '#f6e7e4', ribbon: '#ecb0ce' },
  ice: { light: '#a8d7ef', pale: '#e7f7ff', metal: '#b1c6ce', accent: '#44647c', body: '#e5f4ff', ribbon: '#aacfe9' },
  rose: { light: '#eab5cc', pale: '#ffe5ee', metal: '#d2a4ac', accent: '#744258', body: '#ffe9f1', ribbon: '#efa6cd' },
};
function seeded(seed = 712) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
const rand = seeded();
const pick = (a, b) => a + rand() * (b - a);
const fit = (a, b, dt, speed = 3) => a + (b - a) * (1 - Math.exp(-speed * dt));
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d'); const g = ctx.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'rgba(255,255,255,1)'); g.addColorStop(.08,'rgba(255,255,255,.85)'); g.addColorStop(.25,'rgba(255,255,255,.19)'); g.addColorStop(.65,'rgba(255,255,255,.04)');g.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);return new T.CanvasTexture(c);
}
function starShape(outer, inner, count = 8) {
  const shape = new T.Shape();
  for (let i=0;i<count*2;i++) { const a=Math.PI/2+i*Math.PI/count;const radius=i%2?inner:outer*(i%4===0?1:.64);const x=Math.cos(a)*radius,y=Math.sin(a)*radius;i?shape.lineTo(x,y):shape.moveTo(x,y); } shape.closePath();return shape;
}

export function createScene(container, { onMemory, onReady, onError }) {
  let renderer;
  // Preserve the drawing buffer only on touch devices so the mobile share image can capture the tree.
  const needsCapture=matchMedia('(pointer: coarse)').matches;
  try {renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:needsCapture});}catch(e){onError(e);return null;}
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.6));renderer.setClearColor('#07121d');renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  container.appendChild(renderer.domElement);
  const scene=new T.Scene();scene.fog=new T.FogExp2('#0d1a2a',.025);
  const camera=new T.PerspectiveCamera(38,1,.1,150);camera.position.set(0,.7,15.5);camera.lookAt(0,.15,0);
  const pmrem=new T.PMREMGenerator(renderer);const room=new RoomEnvironment();const env=pmrem.fromScene(room,.025);scene.environment=env.texture;room.dispose();pmrem.dispose();
  scene.add(new T.HemisphereLight('#b6cdd9','#10271d',.85));
  const key=new T.DirectionalLight('#d4eaff',1.35);key.position.set(-3,8,4);scene.add(key);
  const warm=new T.PointLight('#ffcc81',8,13,2);warm.position.set(2,2,4);scene.add(warm);
  const rim=new T.DirectionalLight('#8eb6c9',.75);rim.position.set(4,5,-4);scene.add(rim);
  const root=new T.Group();scene.add(root);
  const tree=new T.Group();root.add(tree);
  const composer=new EffectComposer(renderer);composer.addPass(new RenderPass(scene,camera));
  const bloom=new UnrealBloomPass(new T.Vector2(1,1),.50,.52,1.05);composer.addPass(bloom);
  const glow=glowTexture();const loader=new T.TextureLoader();
  let width=1,height=1,mobile=false,spread=0,spreadGoal=0,time=0,prev=0,rotation=0,rotationGoal=0,paused=matchMedia('(prefers-reduced-motion: reduce)').matches,autoRotate=true,snowEnabled=true,theme='gold',ready=false;
  let immersed=false,active=true;
  // Continuous mobile fit: the tree is sized from the real space between the
  // greeting and the touch hint, so it never overlaps them on any screen height.
  let mobileBaseScale=.62;
  const uniforms={uTime:{value:0},uSpread:{value:0},uColor:{value:new T.Color(palette.gold.light)},uBody:{value:new T.Color(palette.gold.body)},uRibbon:{value:new T.Color(palette.gold.ribbon)},uDpr:{value:1},uMotion:{value:paused?0:1}};

  // A continuous sky dome has no rectangular lower edge or horizon seam.
  const sky=new T.Mesh(new T.SphereGeometry(110,40,28),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,uniforms:{uTime:uniforms.uTime},vertexShader:`varying vec3 vDirection;void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec3 vDirection;uniform float uTime;
    void main(){vec3 d=normalize(vDirection);float h=d.y;float az=atan(d.x,-d.z);float t=uTime*.022;
      vec3 col=mix(vec3(.006,.012,.024),vec3(.015,.028,.046),exp(-pow((h+.055)/.29,2.)));
      float a=.17+.065*sin(az*3.3+t)+.025*sin(az*8.-t*.5);
      float b=.25+.055*sin(az*2.6-t*.7+1.7);
      float folds=.64+.36*pow(.5+.5*sin(az*118.+sin(az*9.)*2.),2.);
      float ribbon=exp(-abs(h-a)*45.)*.046+exp(-abs(h-b)*34.)*.023;
      float feather=exp(-pow((h-a-.045)/.09,2.))*.008;
      col+=vec3(.21,.65,.50)*(ribbon*folds+feather);
      col+=vec3(.22,.33,.59)*exp(-pow((h-b-.075)/.045,2.))*.009;
      gl_FragColor=vec4(col,1.);
    }` }));sky.renderOrder=-100;scene.add(sky);
  const starPositions=[],starSizes=[];
  for(let i=0;i<520;i++){starPositions.push(pick(-35,35),pick(-1,21),pick(-45,-25));starSizes.push(pick(.4,1.8));}
  const starGeo=new T.BufferGeometry();starGeo.setAttribute('position',new T.Float32BufferAttribute(starPositions,3));
  const distantStars=new T.Points(starGeo,new T.PointsMaterial({color:'#c8e0ee',size:.032,transparent:true,opacity:.65,sizeAttenuation:true}));scene.add(distantStars);

  // Distant ridges use smooth contours; the snow fades to the same horizon color as the sky.
  function mountain(z,base,amplitude,color,seed){
    const pts=[],indices=[],count=160;
    for(let i=0;i<=count;i++){
      const x=(i/count-.5)*110;
      const crest=.42+.22*Math.sin(x*.18+seed)+.13*Math.sin(x*.37+seed*.7)+.06*Math.sin(x*.82);
      const y=base+amplitude*crest;pts.push(x,y,z,x,-15,z);
      if(i<count){const n=i*2;indices.push(n,n+1,n+2,n+2,n+1,n+3);}
    }
    const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(pts,3));geometry.setIndex(indices);
    scene.add(new T.Mesh(geometry,new T.MeshBasicMaterial({color,side:T.DoubleSide,transparent:true,opacity:.18})));
  }
  mountain(-48,-3.4,2.6,'#183747',31);mountain(-34,-3.45,1.5,'#142f3e',28);mountain(-23,-3.5,.75,'#112a36',42);
  const floorGeometry=new T.PlaneGeometry(260,260,90,90);floorGeometry.rotateX(-Math.PI/2);
  const floorPositions=floorGeometry.attributes.position;
  for(let i=0;i<floorPositions.count;i++){
    const x=floorPositions.getX(i),z=floorPositions.getZ(i),distance=Math.hypot(x,z);
    const drift=(Math.sin(x*.13+z*.09)*.11+Math.sin(x*.25-z*.17)*.06)*Math.min(1,distance/9);
    floorPositions.setY(i,-3.16+drift);
  }
  floorGeometry.computeVertexNormals();
  const floor=new T.Mesh(floorGeometry,new T.ShaderMaterial({uniforms:{uTime:uniforms.uTime},vertexShader:`varying vec3 vWorld;void main(){vec4 world=modelMatrix*vec4(position,1.);vWorld=world.xyz;gl_Position=projectionMatrix*viewMatrix*world;}`,fragmentShader:`varying vec3 vWorld;void main(){float dist=length(vWorld.xz-cameraPosition.xz);float haze=1.-exp(-dist*.045);vec3 near=vec3(.009,.018,.030);vec3 far=vec3(.015,.028,.046);float folds=sin(vWorld.x*.21+vWorld.z*.16)*.0025+sin(vWorld.x*.11-vWorld.z*.24)*.002;vec3 col=mix(near,far,haze)+folds*(1.-haze);gl_FragColor=vec4(col,1.);}`}));scene.add(floor);
  const contact=new T.Mesh(new T.PlaneGeometry(6.5,6.5),new T.MeshBasicMaterial({map:glow,color:'#010407',transparent:true,opacity:.22,depthWrite:false}));contact.rotation.x=-Math.PI/2;contact.position.set(0,-3.147,0);root.add(contact);
  const groundGlow=new T.Mesh(new T.PlaneGeometry(11,11),new T.MeshBasicMaterial({map:glow,color:'#e2b7bc',transparent:true,opacity:.20,depthWrite:false,blending:T.AdditiveBlending}));groundGlow.rotation.x=-Math.PI/2;groundGlow.position.set(0,-3.15,0);root.add(groundGlow);
  const forestGeo=new T.ConeGeometry(1,1.8,7);const forestMat=new T.MeshBasicMaterial({color:'#244251',transparent:true,opacity:.12,depthWrite:false});
  for(let i=0;i<90;i++){const forestTree=new T.Group();const s=pick(.2,.55);forestTree.scale.setScalar(s);forestTree.position.set(pick(-45,45),-3.6,pick(-36,-26));for(let tier=0;tier<4;tier++){const m=new T.Mesh(forestGeo,forestMat);m.position.y=tier*.55;m.scale.setScalar(1-tier*.17);forestTree.add(m);}scene.add(forestTree);}

  // Reference blend: pearlescent stardust boughs, a soft rose ribbon, and larger champagne glints.
  const particlePos=[],particleScatter=[],particleSeed=[],particleSize=[],particleTone=[],particleKind=[];
  const count=40000;
  function treeRadius(t){
    const tier=.5+.5*Math.cos(t*Math.PI*2*9.4+.5);
    return 2.02*Math.pow(1-t,.86)*(.91+.09*tier);
  }
  for(let i=0;i<count;i++){
    const t=1-Math.pow(1-rand(),.52),outer=treeRadius(t);
    let a,r,y=-2.61+t*5.84,kind,size,tone;
    if(i<10000){
      kind=1;a=t*Math.PI*2*4.7+pick(-.22,.22);
      r=(2.05*Math.pow(1-t,.89)+.02)*pick(.97,1.04);
      y+=pick(-.075,.075);size=pick(.52,1.02);tone=pick(.65,1);
    }else if(i<38500){
      kind=0;a=pick(0,Math.PI*2);
      r=outer*(rand()<.78?pick(.73,1.04):Math.sqrt(rand())*.82);
      y+=pick(-.06,.06);size=pick(.34,.78);tone=pick(.20,.78);
      if(rand()>.975){size=pick(.85,1.25);tone=1;}
    }else{
      kind=2;a=pick(0,Math.PI*2);r=outer*pick(.68,1.16);
      y+=pick(-.08,.08);size=pick(.42,.87);tone=pick(.65,1);
    }
    particlePos.push(Math.cos(a)*r,y,Math.sin(a)*r);
    const sa=rand()*Math.PI*2,vertical=pick(-1,1),radius=Math.cbrt(rand()),horizontal=Math.sqrt(1-vertical*vertical);
    particleScatter.push(Math.cos(sa)*horizontal*radius*4.3,vertical*radius*3.3+.35,Math.sin(sa)*horizontal*radius*3.0);
    particleSeed.push(rand());particleSize.push(size);particleTone.push(tone);particleKind.push(kind);
  }
  const particleGeo=new T.BufferGeometry();
  for(const [name,array,size] of [['position',particlePos,3],['aScatter',particleScatter,3],['aSeed',particleSeed,1],['aSize',particleSize,1],['aTone',particleTone,1],['aKind',particleKind,1]])particleGeo.setAttribute(name,new T.Float32BufferAttribute(array,size));
  const particleMat=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,vertexShader:`
    uniform float uTime,uSpread,uDpr,uMotion;
    attribute vec3 aScatter;attribute float aSeed,aSize,aTone,aKind;
    varying float vAlpha,vTone,vKind;
    void main(){
      vec3 p=mix(position,aScatter,uSpread);
      p+=vec3(sin(uTime*.24+aSeed*70.),cos(uTime*.20+aSeed*50.),sin(uTime*.17+aSeed*63.))*.038*uMotion;
      vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
      float shimmer=.72+.28*sin(uTime*(.7+aSeed*.7)+aSeed*93.);
      vAlpha=shimmer*(1.-uSpread*.45);vTone=aTone;vKind=aKind;
      gl_PointSize=clamp(aSize*(aKind>1.5?88.:62.)*uDpr/-mv.z,1.35,16.);
    }`,fragmentShader:`
    uniform vec3 uColor,uBody,uRibbon;varying float vAlpha,vTone,vKind;
    void main(){
      float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;
      float core=pow(1.-d,2.0),mist=exp(-d*d*7.)*.11;
      vec3 color;float intensity,opacity;
      if(vKind<.5){color=mix(uBody,vec3(1.),vTone*.30);intensity=1.05+vTone*.35;opacity=.23+vTone*.24;}
      else if(vKind<1.5){color=mix(uRibbon,vec3(1.,.85,.92),vTone*.25);intensity=1.45;opacity=.48;}
      else{color=mix(uColor,vec3(1.,.9,.67),vTone*.30);intensity=1.65;opacity=.58;}
      gl_FragColor=vec4(color*intensity,(core+mist)*vAlpha*opacity);
    }`});
  const particles=new T.Points(particleGeo,particleMat);tree.add(particles);

  // A fine unlit cable supports distinct bulbs, each with its own slow pulse.
  const ribbons=[];
  function lightPosition(t,offset=0){const a=t*Math.PI*2*4.7+offset,r=2.04*Math.pow(1-t,.89)+.02+.028*Math.sin(a*2.3);return new T.Vector3(Math.cos(a)*r,-2.68+t*5.88+.04*Math.sin(a*1.4),Math.sin(a)*r);}
  for(let line=0;line<2;line++){
    const points=[];for(let i=0;i<=650;i++)points.push(lightPosition(i/650,line*.025));
    const cable=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),600,line===0?.009:.033,4,false),new T.MeshStandardMaterial({color:palette.gold.ribbon,emissive:palette.gold.ribbon,emissiveIntensity:line===0?.9:.45,roughness:.7,metalness:0,transparent:true,depthWrite:false,opacity:line===0?.36:.085}));tree.add(cable);ribbons.push(cable);
  }
  const bulbPos=[],bulbPhases=[],bulbSizes=[],bulbFront=[];
  for(let i=0;i<235;i++){const point=lightPosition((i+.25)/235);bulbPos.push(point.x,point.y,point.z);bulbPhases.push(pick(0,Math.PI*2));bulbSizes.push(pick(.75,1.15));bulbFront.push(point.z>=0?1:.14);}
  const bulbGeo=new T.BufferGeometry();bulbGeo.setAttribute('position',new T.Float32BufferAttribute(bulbPos,3));bulbGeo.setAttribute('aPhase',new T.Float32BufferAttribute(bulbPhases,1));bulbGeo.setAttribute('aSize',new T.Float32BufferAttribute(bulbSizes,1));bulbGeo.setAttribute('aFront',new T.Float32BufferAttribute(bulbFront,1));
  const bulbUniforms={uTime:uniforms.uTime,uSpread:uniforms.uSpread,uDpr:uniforms.uDpr,uColor:{value:new T.Color(palette.gold.light)}};
  const bulbs=new T.Points(bulbGeo,new T.ShaderMaterial({uniforms:bulbUniforms,transparent:true,depthTest:false,depthWrite:false,blending:T.AdditiveBlending,vertexShader:`attribute float aPhase,aSize,aFront;uniform float uTime,uDpr,uSpread;varying float vLight;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(aSize*105.*uDpr/-p.z,3.,15.);vLight=(.78+.22*sin(uTime*.67+aPhase))*(1.-uSpread)*aFront;}`,fragmentShader:`uniform vec3 uColor;varying float vLight;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float glow=exp(-d*d*10.)*.34;float core=exp(-d*d*95.);vec3 color=mix(uColor,vec3(1.,.93,.76),core*.5);gl_FragColor=vec4(color*(1.+core*1.4),(core+glow)*vLight);}`}));bulbs.renderOrder=4;tree.add(bulbs);

  const ornamentMat=new T.MeshStandardMaterial({color:palette.gold.metal,metalness:.82,roughness:.40,envMapIntensity:.3});
  const redMat=new T.MeshStandardMaterial({color:palette.gold.accent,metalness:.5,roughness:.45,envMapIntensity:.3});
  const ornamentGeometry=new T.SphereGeometry(.075,14,10),ornaments=[];
  const threads=[];
  for(let i=0;i<85;i++){
    const t=pick(.12,.89),a=pick(0,Math.PI*2),r=treeRadius(t)*pick(.70,.92),y=-2.61+t*5.84;
    const anchor=new T.Vector3(Math.cos(a)*r,y,Math.sin(a)*r);
    const home=anchor.clone().add(new T.Vector3(0,-.18,0));const m=new T.Mesh(ornamentGeometry,i%5===0?redMat:ornamentMat);m.position.copy(home);m.scale.setScalar(pick(.55,1.20));tree.add(m);
    const cap=new T.Mesh(new T.CylinderGeometry(.024,.025,.035,7),ornamentMat);cap.position.copy(home);cap.position.y+=.085*m.scale.x;tree.add(cap);
    const threadGeo=new T.BufferGeometry().setFromPoints([home.clone().add(new T.Vector3(0,.08*m.scale.x,0)),anchor]);const thread=new T.Line(threadGeo,new T.LineBasicMaterial({color:'#a89873',transparent:true,opacity:.35}));tree.add(thread);threads.push(thread);
    const sa=pick(0,Math.PI*2),sr=pick(2.2,4.3);ornaments.push({m,cap,home,scatter:new T.Vector3(Math.cos(sa)*sr,pick(-2.5,3.1),Math.sin(sa)*sr*.7),phase:pick(0,10)});
  }
  const tinyStarGeo=new T.ExtrudeGeometry(starShape(.095,.033,5),{depth:.025,bevelEnabled:false});
  for(let i=0;i<6;i++){const t=pick(.15,.85),a=pick(0,Math.PI*2),r=treeRadius(t)*.82;const s=new T.Mesh(tinyStarGeo,ornamentMat);s.position.set(Math.cos(a)*r,-2.61+t*5.84,Math.sin(a)*r+.08);s.rotation.set(.15,0,pick(-.6,.6));tree.add(s);}
  // A heart made of rose-white dust echoes the first reference; gold sparkles connect it to the second.
  const topper=new T.Group();topper.position.set(0,3.55,0);tree.add(topper);
  const heartPositions=[],heartColors=[];
  for(let i=0;i<720;i++){
    const t=rand()*Math.PI*2,scatter=pick(-.022,.022);
    const x=Math.pow(Math.sin(t),3)*.30;
    const y=(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))*.019;
    heartPositions.push(x+scatter,y+pick(-.018,.018),pick(-.025,.025));
    const c=new T.Color(palette.gold.ribbon).lerp(new T.Color('#fff5ee'),rand()*.55).multiplyScalar(1.6);heartColors.push(c.r,c.g,c.b);
  }
  const heartGeo=new T.BufferGeometry();heartGeo.setAttribute('position',new T.Float32BufferAttribute(heartPositions,3));heartGeo.setAttribute('color',new T.Float32BufferAttribute(heartColors,3));
  const heart=new T.Points(heartGeo,new T.PointsMaterial({vertexColors:true,size:.014,transparent:true,opacity:.75,depthWrite:false,blending:T.AdditiveBlending}));topper.add(heart);
  const halo=new T.Sprite(new T.SpriteMaterial({map:glow,color:palette.gold.ribbon,transparent:true,opacity:.34,depthWrite:false,blending:T.AdditiveBlending}));halo.scale.set(1.05,1.05,1);topper.add(halo);

  // Gift boxes on the snow are modeled, including crossed satin ribbons.
  const giftColors=['#364d55','#967344','#e0c8a2','#6d3940','#c8b48d'];
  for(let i=0;i<5;i++){
    const size=[.48,.32,.40,.27,.24][i];const g=new T.Group();g.position.set([-1.3,-.8,.8,1.25,.25][i],-3.08+size/2,[.45,1.02,.7,.05,1.18][i]);g.rotation.y=pick(-.6,.6);
    const box=new T.Mesh(new T.BoxGeometry(size*1.4,size,size),new T.MeshStandardMaterial({color:giftColors[i],roughness:.65,metalness:.1}));g.add(box);
    const ribbonMat=new T.MeshStandardMaterial({color:i%2?'#c2a36a':'#e2cfac',metalness:.5,roughness:.4});
    const ribbon1=new T.Mesh(new T.BoxGeometry(size*.13,size*1.02,size*1.02),ribbonMat),ribbon2=new T.Mesh(new T.BoxGeometry(size*1.42,size*1.02,size*.13),ribbonMat);g.add(ribbon1,ribbon2);
    for(let side=-1;side<=1;side+=2){const bow=new T.Mesh(new T.TorusGeometry(size*.15,size*.025,6,16),ribbonMat);bow.position.set(side*size*.11,size*.56,0);bow.rotation.x=Math.PI/2-.4;bow.scale.set(1.4,1,1);g.add(bow);}root.add(g);
  }
  const dustPos=[];for(let i=0;i<2100;i++){const r=Math.sqrt(rand())*4.5,a=rand()*Math.PI*2;dustPos.push(Math.cos(a)*r,-3.12+pick(0,.02),Math.sin(a)*r*.72);}
  const dustGeo=new T.BufferGeometry();dustGeo.setAttribute('position',new T.Float32BufferAttribute(dustPos,3));const dust=new T.Points(dustGeo,new T.PointsMaterial({color:'#b7b7a4',size:.018,transparent:true,opacity:.5,blending:T.AdditiveBlending}));root.add(dust);

  // Snow has depth and parallax, with a few closer out-of-focus flakes.
  const snowPos=[],snowSpeed=[];for(let i=0;i<700;i++){snowPos.push(pick(-18,18),pick(-5,14),pick(-14,8));snowSpeed.push(pick(.08,.45));}
  const snowGeo=new T.BufferGeometry();snowGeo.setAttribute('position',new T.Float32BufferAttribute(snowPos,3));const snow=new T.Points(snowGeo,new T.PointsMaterial({color:'#b9d5e6',map:glow,size:.10,transparent:true,opacity:.57,depthWrite:false,blending:T.AdditiveBlending}));scene.add(snow);

  const memories=[],photoTargets=[];
  let hoveredMemory=-1;
  // Heights are parameters of the actual light ribbon, not independent frame coordinates.
  const attachmentHeights=[.885,.652,.729,.465,.513,.232,.291,.432,.255];
  const scatters=[[-1.75,2.05,1],[0,2.15,1],[1.75,2.05,1],[-1.9,.2,1],[0,.25,1.15],[1.9,.2,1],[-1.75,-1.65,1],[0,-1.7,1],[1.75,-1.65,1]];
  const shapes=['oval','rounded','oval','heart','oval','rounded','oval','rounded','oval'];
  const brass=new T.MeshStandardMaterial({color:'#b99858',metalness:.82,roughness:.34,envMapIntensity:.48});
  const rimLight=new T.MeshStandardMaterial({color:'#d3b779',metalness:.74,roughness:.27,envMapIntensity:.5});
  const velvet=new T.MeshStandardMaterial({color:'#6a2635',roughness:.93,metalness:.03,side:T.DoubleSide});
  const threadMaterial=new T.LineBasicMaterial({color:'#bda579',transparent:true,opacity:.65});
  function outline(kind,w,h){
    const shape=new T.Shape();
    if(kind==='oval'){shape.absellipse(0,0,w/2,h/2,0,Math.PI*2,false);}
    else if(kind==='heart'){
      shape.moveTo(0,h*.25);shape.bezierCurveTo(-w*.15,h*.6,-w*.59,h*.44,-w*.48,h*.1);shape.bezierCurveTo(-w*.43,-h*.13,-w*.17,-h*.35,0,-h*.5);shape.bezierCurveTo(w*.17,-h*.35,w*.43,-h*.13,w*.48,h*.1);shape.bezierCurveTo(w*.59,h*.44,w*.15,h*.6,0,h*.25);
    }else{
      const x=-w/2,y=-h/2,r=.07;shape.moveTo(x+r,y);shape.lineTo(x+w-r,y);shape.quadraticCurveTo(x+w,y,x+w,y+r);shape.lineTo(x+w,y+h-r);shape.quadraticCurveTo(x+w,y+h,x+w-r,y+h);shape.lineTo(x+r,y+h);shape.quadraticCurveTo(x,y+h,x,y+h-r);shape.lineTo(x,y+r);shape.quadraticCurveTo(x,y,x+r,y);
    }
    shape.closePath();return shape;
  }
  function ribbonLoop(side,y){
    const curve=new T.CubicBezierCurve3(new T.Vector3(0,y,0),new T.Vector3(side*.16,y+.14,0),new T.Vector3(side*.19,y-.06,.015),new T.Vector3(0,y,0));
    const bow=new T.Mesh(new T.TubeGeometry(curve,24,.017,6,false),velvet);bow.scale.z=.35;return bow;
  }
  function insetTexture(index){
    const canvas=document.createElement('canvas');canvas.width=384;canvas.height=512;const ctx=canvas.getContext('2d');
    ctx.fillStyle=index===3?'#e4c9c0':'#e5decc';ctx.fillRect(0,0,384,512);
    ctx.strokeStyle='#b5a17c';ctx.lineWidth=1.4;
    // Fine engraved wreath and monogram on the closed locket.
    for(const side of [-1,1]){
      ctx.beginPath();ctx.ellipse(192,246,65,95,0,side===1?-.98:Math.PI-.98,side===1?.98:Math.PI+.98);ctx.stroke();
      for(let leaf=0;leaf<5;leaf++){const a=-.75+leaf*.37,x=192+side*Math.cos(a)*65,y=246+Math.sin(a)*95;ctx.save();ctx.translate(x,y);ctx.rotate(side*(a+.3));ctx.beginPath();ctx.ellipse(0,0,5.5,13,side*.5,0,Math.PI*2);ctx.stroke();ctx.restore();}
    }
    ctx.textAlign='center';ctx.fillStyle='#9c8358';ctx.font='italic 84px Georgia';ctx.fillText('N',192,274);ctx.font='19px Georgia';ctx.fillText('NOËL',192,399);
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;return texture;
  }
  function addPhoto(src,index){
    const kind=shapes[index],w=kind==='heart'?.46:kind==='rounded'?.40:.35,h=kind==='heart'?.44:kind==='rounded'?.45:.51;
    const group=new T.Group(),contour=outline(kind,w,h);const hole=new T.Path(outline(kind,w*.84,h*.85).getPoints(64));contour.holes.push(hole);
    const frame=new T.Mesh(new T.ExtrudeGeometry(contour,{depth:.026,bevelEnabled:true,bevelSegments:2,bevelSize:.009,bevelThickness:.006,steps:1,curveSegments:48}),brass);group.add(frame);
    const insetGeometry=new T.ShapeGeometry(outline(kind,w*.85,h*.86),48);const pos=insetGeometry.attributes.position;const uv=[];for(let v=0;v<pos.count;v++)uv.push(pos.getX(v)/(w*.85)+.5,pos.getY(v)/(h*.86)+.5);insetGeometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    const inset=new T.Mesh(insetGeometry,new T.MeshBasicMaterial({map:insetTexture(index),color:'#d3c9b2',toneMapped:false}));inset.position.z=.011;group.add(inset);
    // The ivory back remains a closed cover. Photograph pixels are used only in the reader.
    const innerContour=outline(kind,w*.91,h*.93).getPoints(70).map(v=>new T.Vector3(v.x,v.y,.034));
    const innerRim=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(innerContour,true),100,.004,5,true),rimLight);group.add(innerRim);
    const beadContour=outline(kind,w*.99,h*.99).getSpacedPoints(42),beadGeometry=new T.SphereGeometry(.005,5,4);
    for(const point of beadContour){const bead=new T.Mesh(beadGeometry,rimLight);bead.position.set(point.x,point.y,.039);group.add(bead);}
    const loop=new T.Mesh(new T.TorusGeometry(.026,.006,6,20),brass);loop.position.set(0,h/2+.021,.012);group.add(loop);
    const bowY=h/2+.105;group.add(ribbonLoop(-1,bowY),ribbonLoop(1,bowY));
    const knot=new T.Mesh(new T.SphereGeometry(.025,10,8),velvet);knot.scale.set(1,.8,.45);knot.position.set(0,bowY,.024);group.add(knot);
    for(const side of [-1,1]){const tailShape=new T.Shape();tailShape.moveTo(side*.01,bowY);tailShape.lineTo(side*.055,bowY-.14);tailShape.lineTo(side*.076,bowY-.105);tailShape.lineTo(side*.087,bowY-.12);tailShape.lineTo(side*.046,bowY+.005);tailShape.closePath();const tail=new T.Mesh(new T.ShapeGeometry(tailShape),velvet);tail.position.z=.006;group.add(tail);}
    const string=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0,h/2+.045,-.005),new T.Vector3(.008,h/2+.30,-.02)]),threadMaterial);string.userData.suspension=true;group.add(string);
    // Soft breathing halo so tappable lockets stand out on phones; hidden on desktop.
    const locketGlow=new T.Sprite(new T.SpriteMaterial({map:glow,color:'#ffd9a0',transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending}));
    locketGlow.scale.set(w*2.0,h*2.0,1);locketGlow.position.z=-.015;locketGlow.userData.locketGlow=true;group.add(locketGlow);
    const hit=new T.Mesh(new T.PlaneGeometry(w+.13,h+.15),new T.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));hit.position.z=.045;hit.userData.memory=index;group.add(hit);photoTargets.push(hit);
    const t=attachmentHeights[index],home=lightPosition(t),baseScale=T.MathUtils.lerp(.91,.62,t),hangTop=h/2+.30;
    // The pivot sits exactly on the ribbon. The entire locket swings from this fixed point.
    const pivot=new T.Group();pivot.position.copy(home);tree.add(pivot);pivot.add(group);
    group.scale.setScalar(baseScale);group.position.set(-.008*baseScale,-hangTop*baseScale,.02*baseScale);
    const anchorBead=new T.Mesh(new T.SphereGeometry(.014,9,7),rimLight);pivot.add(anchorBead);
    const angle=[-.025,.02,-.018,0,.022,-.02,.018,-.02,.016][index];
    pivot.rotation.z=angle;
    const scatter=new T.Vector3(...scatters[index]);scatter.y+=hangTop*baseScale*1.5;
    memories.push({pivot,group,locketGlow,home,scatter,src,phase:index*1.8,angle,baseScale,hangTop,width:w,height:h,hover:0});
  }
  defaultMemories.forEach((memory,index)=>addPhoto(memory.src,index));

  // A selected locket travels in world space; the tree and view are held until it returns.
  let memoryFocus=null;
  const smoothStep=t=>t*t*(3-2*t);
  function focusRect(){
    if(!memoryFocus)return null;
    const f=memoryFocus,p=f.ghost.position.clone().project(camera);
    const scale=f.ghost.scale.x;
    const pixels=height/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2))*f.ghost.position.distanceTo(camera.position));
    return {x:(p.x+1)*width/2,y:(1-p.y)*height/2,width:f.memory.width*scale*pixels,height:f.memory.height*scale*pixels};
  }
  function cleanFocus(){
    if(!memoryFocus)return;
    const f=memoryFocus;
    f.memory.group.visible=true;
    camera.position.copy(f.cameraPosition);camera.quaternion.copy(f.cameraQuaternion);camera.updateMatrixWorld();
    scene.remove(f.ghost,f.halo,f.sparks);
    f.ghost.traverse(object=>{if(object.material)object.material.dispose();});
    f.halo.material.dispose();f.sparks.geometry.dispose();f.sparks.material.dispose();
    memoryFocus=null;
  }
  function poseFocus(f,progress){
    const eased=smoothStep(progress);
    const lift=Math.sin(Math.PI*progress)*.28;
    f.ghost.position.lerpVectors(f.startPosition,f.destination,eased);f.ghost.position.y+=lift;
    f.ghost.quaternion.slerpQuaternions(f.startQuaternion,f.destinationQuaternion,eased);
    f.ghost.scale.lerpVectors(f.startScale,f.destinationScale,eased);
    const forward=new T.Vector3(0,0,-1).applyQuaternion(f.cameraQuaternion);
    camera.position.copy(f.cameraPosition).addScaledVector(forward,f.immediate?0:eased*.55);camera.updateMatrixWorld();
    f.halo.position.copy(f.ghost.position);f.halo.scale.setScalar(f.memory.height*f.ghost.scale.x*2.6);
    f.halo.material.opacity=.05+Math.sin(Math.PI*progress)*.13;
    const positions=f.sparks.geometry.attributes.position;
    for(let i=0;i<positions.count;i++){
      const theta=i*2.39996,radius=(.20+(i%7)*.045)*(1-eased*.72);
      positions.setXYZ(i,f.ghost.position.x+Math.cos(theta+progress*2)*radius,f.ghost.position.y+Math.sin(theta+progress*2)*radius,f.ghost.position.z+.06+(i%5)*.015);
    }
    positions.needsUpdate=true;f.sparks.material.opacity=.5*Math.sin(Math.PI*progress);
    f.progress=progress;
  }
  function updateFocus(now){
    const f=memoryFocus;if(!f)return;
    if(f.stage==='approach'){
      const progress=f.duration===0?1:Math.min(1,(now-f.started)/f.duration);poseFocus(f,progress);
      if(progress===1){f.stage='held';const done=f.resolve;f.resolve=null;done?.(focusRect());}
    }else if(f.stage==='return'){
      const progress=f.duration===0?1:Math.min(1,(now-f.started)/f.duration);
      poseFocus(f,f.returnFrom*(1-progress));
      if(progress===1){const done=f.resolve;cleanFocus();done?.();}
    }
  }
  function focusMemory(index,{immediate=false}={}){
    if(memoryFocus)return Promise.resolve(null);
    const memory=memories[index];if(!memory||!memory.pivot.visible)return Promise.resolve(null);
    scene.updateMatrixWorld(true);
    const ghost=memory.group.clone(true);
    ghost.traverse(object=>{
      if(object.material){object.material=object.material.clone();if(object.material.color&&object.material.metalness>.5)object.material.color.lerp(new T.Color('#ffe6b8'),.18);}
      if(object.userData.suspension)object.visible=false;
    });
    memory.group.getWorldPosition(ghost.position);memory.group.getWorldQuaternion(ghost.quaternion);memory.group.getWorldScale(ghost.scale);
    scene.add(ghost);memory.group.visible=false;
    const halo=new T.Sprite(new T.SpriteMaterial({map:glow,color:palette[theme].light,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending}));scene.add(halo);
    const sparkGeometry=new T.BufferGeometry();sparkGeometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(48*3),3));
    const sparks=new T.Points(sparkGeometry,new T.PointsMaterial({color:palette[theme].pale,size:.018,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending}));scene.add(sparks);
    const cameraPosition=camera.position.clone(),cameraQuaternion=camera.quaternion.clone();
    const destination=new T.Vector3(0,.35,-6.7).applyQuaternion(cameraQuaternion).add(cameraPosition);
    const finalScale=mobile?2.7:3.4;
    return new Promise(resolve=>{
      memoryFocus={memory,ghost,halo,sparks,cameraPosition,cameraQuaternion,startPosition:ghost.position.clone(),startQuaternion:ghost.quaternion.clone(),startScale:ghost.scale.clone(),destination,destinationQuaternion:cameraQuaternion.clone(),destinationScale:new T.Vector3(finalScale,finalScale,finalScale),started:performance.now(),duration:immediate?0:720,immediate,stage:'approach',progress:0,resolve};
      if(immediate)updateFocus(performance.now());
    });
  }
  function returnMemory({immediate=false}={}){
    const f=memoryFocus;if(!f)return Promise.resolve();
    f.resolve?.(null);
    f.ghost.visible=true;f.halo.visible=true;f.sparks.visible=true;
    return new Promise(resolve=>{
      f.returnFrom=f.progress;f.stage='return';f.started=performance.now();f.duration=immediate?0:Math.max(200,650*f.progress);f.resolve=resolve;
      if(immediate)updateFocus(performance.now());
    });
  }

  const raycaster=new T.Raycaster(),pointer=new T.Vector2();let down=null,dragging=false;
  function setPointer(e){const rect=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);raycaster.setFromCamera(pointer,camera);}
  container.addEventListener('pointerdown',e=>{if(memoryFocus)return;down={x:e.clientX,y:e.clientY,rotation:rotationGoal,id:e.pointerId};dragging=false;container.setPointerCapture(e.pointerId);});
  container.addEventListener('pointermove',e=>{
    if(memoryFocus)return;
    if(down){const dx=e.clientX-down.x;if(Math.abs(dx)>4||Math.abs(e.clientY-down.y)>4)dragging=true;rotationGoal=down.rotation+dx*.006;return;}
    setPointer(e);const hit=raycaster.intersectObjects(photoTargets.filter(p=>p.parent.visible))[0];hoveredMemory=hit?hit.object.userData.memory:-1;container.style.cursor=hit?'pointer':'grab';
  });
  container.addEventListener('pointerup',e=>{if(!memoryFocus&&down&&!dragging){setPointer(e);const hit=raycaster.intersectObjects(photoTargets.filter(p=>p.parent.visible))[0];if(hit)onMemory(hit.object.userData.memory);}down=null;});
  container.addEventListener('pointercancel',()=>{down=null;});
  container.addEventListener('pointerleave',()=>{hoveredMemory=-1;});
  container.addEventListener('wheel',e=>{if(e.ctrlKey||memoryFocus)return;camera.position.z=T.MathUtils.clamp(camera.position.z+e.deltaY*.002,mobile?14:12,mobile?22:20);e.preventDefault();},{passive:false});

  // Touch-only enhancement: two-finger pinch zoom. Mouse and wheel paths above stay untouched.
  const touches=new Map();let pinch=null;
  container.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch'||memoryFocus)return;
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(touches.size===2){const [a,b]=[...touches.values()];pinch={distance:pinchDistance(a,b),z:camera.position.z};down=null;dragging=true;}
  },{passive:true});
  container.addEventListener('pointermove',e=>{
    if(e.pointerType!=='touch'||memoryFocus||!pinch||touches.size<2)return;
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const [a,b]=[...touches.values()];
    camera.position.z=zoomFromPinch(pinch.distance,pinch.z,pinchDistance(a,b),mobile?14:12,mobile?22:20);
  },{passive:true});
  const endTouch=e=>{
    if(e.pointerType!=='touch')return;
    touches.delete(e.pointerId);
    if(touches.size<2)pinch=null;
  };
  container.addEventListener('pointerup',endTouch,{passive:true});
  container.addEventListener('pointercancel',endTouch,{passive:true});

  function resize(){
    const focusCamera=memoryFocus?{position:camera.position.clone(),quaternion:camera.quaternion.clone()}:null;
    width=container.clientWidth;height=container.clientHeight;
    // Use the CSS media query as the source of truth. WebViews can report a physical-pixel
    // clientWidth (e.g. 1170) even when CSS lays out at 390px, which used to mis-detect desktop.
    mobile=matchMedia('(max-width:760px)').matches;
    camera.aspect=width/height;
    const baseDistance=mobile?18:15.5;
    camera.position.set(0,mobile?.45:.7,baseDistance);
    camera.lookAt(0,mobile?-.1:.15,0);
    camera.updateProjectionMatrix();
    root.position.x=mobile?0:(width>1100?2.1:2.3);
    root.position.y=mobile?.15:0;
    root.scale.setScalar(mobile?mobileBaseScale:1);
    if(mobile){
      // Fit the tree into the live gap between the greeting and the hint.
      // Projection is calibrated against the rendered tree (incl. bloom), so
      // this holds across any viewport height without hard-coded breakpoints.
      const titleBottom=document.querySelector('#greeting-title')?.getBoundingClientRect().bottom ?? 185;
      const hintTop=document.querySelector('.scene-hint')?.getBoundingClientRect().top ?? height-242;
      const footMargin=26, topMargin=26;
      const usable=Math.max(150,hintTop-titleBottom-footMargin-topMargin);
      const camZ=19;
      camera.position.z=camZ;
      const worldPerPx=2*camZ*Math.tan(38*Math.PI/360)/height;
      // Calibrated: rendered tree height(px) ≈ 12.4 * scale * height / camZ.
      // Solving scale so the tree fills 'usable' px keeps the gap stable on any screen.
      mobileBaseScale=T.MathUtils.clamp(usable*camZ/(12.4*height),.38,.78);
      const midCss=(titleBottom+topMargin+hintTop-footMargin)/2;
      root.position.y=(height/2-midCss)*worldPerPx-.15*mobileBaseScale;
      camera.updateProjectionMatrix();
    }
    renderer.setSize(width,height);composer.setSize(width,height);uniforms.uDpr.value=renderer.getPixelRatio();
    if(focusCamera){camera.position.copy(focusCamera.position);camera.quaternion.copy(focusCamera.quaternion);camera.updateMatrixWorld();}
  }
  window.addEventListener('resize',resize);resize();
  function frame(now){requestAnimationFrame(frame);if(!active)return;const dt=Math.min((now-prev)/1000||.016,.05);prev=now;if(!paused&&!memoryFocus)time+=dt;
    if(!memoryFocus){
    spread=fit(spread,spreadGoal,dt,2.5);root.scale.setScalar(mobile?mobileBaseScale*(1-spread*.12):1);rotation=fit(rotation,rotationGoal,dt,7);uniforms.uTime.value=time;uniforms.uSpread.value=spread;
    tree.rotation.y=rotation+(autoRotate&&!paused?Math.sin(time*.12)*.13:0);
    const treeVisibility=Math.max(0,1-spread*2.5);
    ribbons.forEach((r,index)=>{r.material.opacity=(index===0?.36:.085)*treeVisibility;r.visible=treeVisibility>.005;});
    for(const [index,o] of ornaments.entries()){o.m.visible=index%3===0;o.cap.visible=index%3===0;o.m.position.lerpVectors(o.home,o.scatter,spread);o.m.position.y+=Math.sin(time*.5+o.phase)*.026*spread;o.m.rotation.y=time*.11+o.phase;o.cap.position.copy(o.m.position);o.cap.position.y+=.085*o.m.scale.x;}
    threads.forEach((l,index)=>{l.visible=spread<.25&&index%3===0;});topper.scale.setScalar(1-spread*.4);halo.material.opacity=(.15+Math.sin(time*.6)*.02)*(1-spread*.4);
    memories.forEach((m,i)=>{
      m.pivot.position.lerpVectors(m.home,m.scatter,spread);
      // Free floating is reserved for the expanded constellation state.
      m.pivot.position.y+=Math.sin(time*.6+m.phase)*.07*spread;
      m.pivot.rotation.y=-tree.rotation.y*(.32+.68*spread);
      m.pivot.rotation.z=m.angle+Math.sin(time*.5+m.phase)*(.009+.035*spread);
      m.hover=fit(m.hover,i===hoveredMemory?1:0,dt,9);
      // Mobile-only emphasis: enlarge tappable lockets and give them a breathing halo + pulse.
      const pulse=mobile?1+Math.sin(time*1.5+m.phase)*.035:1;
      const emphasis=mobile?1.4:1;
      const scale=m.baseScale*emphasis*pulse*(1+spread*.5+m.hover*.12);
      m.group.scale.setScalar(scale);
      if(m.locketGlow)m.locketGlow.material.opacity=mobile?(.30+Math.sin(time*1.6+m.phase)*.10)*(1-spread)*treeVisibility:0;
      // Keep the top endpoint of the suspension line at the pivot even while hovering.
      m.group.position.set(-.008*scale,-m.hangTop*scale,.02*scale);
    });
    }
    if(!paused&&!memoryFocus&&snowEnabled){const a=snowGeo.attributes.position.array;for(let i=0;i<700;i++){a[i*3+1]-=snowSpeed[i]*dt;a[i*3]+=Math.sin(time*.2+i)*dt*.045;if(a[i*3+1]<-4.5)a[i*3+1]=11;}snowGeo.attributes.position.needsUpdate=true;}snow.visible=snowEnabled;
    warm.intensity=8*(1-spread*.6);groundGlow.material.opacity=.20*(1-spread*.5);
    updateFocus(now);
    composer.render();if(!ready){ready=true;onReady();}
  }
  requestAnimationFrame(frame);
  document.addEventListener('visibilitychange',()=>{active=!document.hidden;prev=performance.now();});
  return {
    focusMemory,returnMemory,
    handTargetAt(clientX,clientY){
      if(memoryFocus)return -1;
      scene.updateMatrixWorld(true);camera.updateMatrixWorld();
      const rect=renderer.domElement.getBoundingClientRect();
      const hits=[];
      for(let index=0;index<memories.length;index++){
        const memory=memories[index];if(!memory.pivot.visible||!memory.group.visible)continue;
        const world=memory.group.getWorldPosition(new T.Vector3()),projected=world.clone().project(camera);
        if(projected.z < -1||projected.z > 1)continue;
        const x=rect.left+(projected.x+1)*rect.width/2,y=rect.top+(1-projected.y)*rect.height/2;
        const scale=memory.group.getWorldScale(new T.Vector3()).x;
        const pixels=rect.height/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2))*world.distanceTo(camera.position));
        const radius=Math.min(64,Math.max(28,memory.height*scale*pixels*.7));
        const distance=Math.hypot(x-clientX,y-clientY)/radius;
        if(distance<1)hits.push({index,distance,depth:world.distanceTo(camera.position)});
      }
      // Ornaments overlap on screen; among near-equal screen hits the one nearer the camera
      // is what the user is actually pointing at. The depth margin keeps it from flickering
      // between two ornaments hanging at almost the same depth.
      let picked=hits[0];
      if(picked){
        hits.sort((a,b)=>a.distance-b.distance);
        picked=hits.filter(hit=>hit.distance<=hits[0].distance+.35).reduce((best,hit)=>hit.depth<best.depth-.4?hit:best);
      }
      hoveredMemory=picked?picked.index:-1;return hoveredMemory;
    },
    clearHandHover(){hoveredMemory=-1;},
    setMemoryRevealed(value){if(memoryFocus){memoryFocus.ghost.visible=!value;memoryFocus.halo.visible=!value;memoryFocus.sparks.visible=!value;}},
    get memoryRect(){return focusRect();},
    setSpread(value){spreadGoal=value?1:0;},
    setSnow(value){snowEnabled=value;},
    setRotation(value){autoRotate=value;},
    setPaused(value){paused=value;uniforms.uMotion.value=paused?0:1;},
    setImmersive(value){immersed=value;},
    setTheme(value){if(!palette[value])return;theme=value;const p=palette[value];uniforms.uColor.value.set(p.light);uniforms.uBody.value.set(p.body);uniforms.uRibbon.value.set(p.ribbon);ornamentMat.color.set(p.metal);redMat.color.set(p.accent);bulbUniforms.uColor.value.set(p.light);ribbons.forEach(r=>{r.material.color.set(p.ribbon);r.material.emissive.set(p.ribbon);});halo.material.color.set(p.ribbon);const colors=heartGeo.attributes.color;for(let i=0;i<colors.count;i++){const c=new T.Color(p.ribbon).lerp(new T.Color('#fff5ee'),(i%7)/12).multiplyScalar(1.6);colors.setXYZ(i,c.r,c.g,c.b);}colors.needsUpdate=true;warm.color.set(p.light);},
    setPhotos(items){
      const selected=items.slice(0,MAX_PHOTOS);
      memories.forEach((memory,index)=>{
        memory.group.visible=index<selected.length;memory.pivot.visible=index<selected.length;
        if(index<selected.length)memory.src=selected[index];
      });
    },
    capture(){composer.render();return renderer.domElement.toDataURL('image/png');},
    get paused(){return paused;},
    get spread(){return spreadGoal;},
    get ready(){return ready;},
  };
}
