import { createScene } from './scene.js';
import { memories, MAX_PHOTOS } from './memories.js';
import { createMemoryExperience } from './memory-experience.js';
import { createHandController } from './hand-controller.js';
import { createChristmasMusic } from './music.js';
import { createShareCard } from './share-card.js';

const $=s=>document.querySelector(s);
let hands;
let toastTimer,scene,focusedBeforeDrawer=null,uploaded=false;
let photos=memories.map(memory=>memory.src),personalized=false;

function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3200);}
const memoryExperience=createMemoryExperience({
  getScene:()=>scene,getPhotos:()=>photos,
  getTitle:index=>personalized?'有你的瞬间，都值得珍藏。':memories[index].title,
  beforeOpen:closeDrawers,notify:toast,
});
function openMemory(index){return memoryExperience.open(index);}

scene=createScene($('#scene'),{onMemory:openMemory,onReady(){setTimeout(()=>{$('#loading').classList.add('done');setTimeout(()=>$('#loading').hidden=true,850);},150);},onError(){ $('#loading').hidden=true;$('#fallback').hidden=false; }});

hands=createHandController({getScene:()=>scene,getMemory:()=>memoryExperience,setSpread,openMemory,closeDrawers,notify:toast});

function setSpread(expanded){hands?.clearMode();scene?.setSpread(expanded);$('#mode-tree').classList.toggle('active',!expanded);$('#mode-stars').classList.toggle('active',expanded);$('#mode-tree').setAttribute('aria-pressed',String(!expanded));$('#mode-stars').setAttribute('aria-pressed',String(expanded));$('#spread-main span').textContent=expanded?'把星光聚成树':'让星光散开';}
$('#spread-main').addEventListener('click',()=>setSpread(!scene?.spread));$('#mode-tree').addEventListener('click',()=>setSpread(false));$('#mode-stars').addEventListener('click',()=>setSpread(true));
function setImmersive(value){document.body.classList.toggle('immersive',value);$('#exit-immersive').hidden=!value;scene?.setImmersive(value);if(value)$('#exit-immersive').focus();else $('#immersive-toggle').focus();}
$('#immersive-toggle').addEventListener('click',()=>setImmersive(true));$('#exit-immersive').addEventListener('click',()=>setImmersive(false));
function setSnow(value){scene?.setSnow(value);$('#snow-toggle').setAttribute('aria-pressed',String(value));$('#snow-setting').checked=value;}
$('#snow-toggle').addEventListener('click',()=>setSnow($('#snow-toggle').getAttribute('aria-pressed')!=='true'));$('#snow-setting').addEventListener('change',e=>setSnow(e.target.checked));
$('#rotation-setting').addEventListener('change',e=>scene?.setRotation(e.target.checked));
function setPaused(value){scene?.setPaused(value);$('#pause-motion').setAttribute('aria-pressed',String(value));$('#pause-motion').setAttribute('aria-label',value?'恢复动态效果':'暂停动态效果');$('#pause-motion use').setAttribute('href',value?'#i-play':'#i-pause');}
setPaused(scene?.paused||false);$('#pause-motion').addEventListener('click',()=>setPaused(!scene?.paused));

function openDrawer(name){focusedBeforeDrawer=document.activeElement;$('#drawer-shade').hidden=false;$('#studio').hidden=name!=='studio';$('#guide').hidden=name!=='guide';const drawer=$('#'+name);drawer.querySelector('.close-drawer').focus();}
function closeDrawers(){const wasOpen=!$('#drawer-shade').hidden;$('#drawer-shade').hidden=true;$('#studio').hidden=true;$('#guide').hidden=true;if(wasOpen)focusedBeforeDrawer?.focus();}
$('#open-studio').addEventListener('click',()=>openDrawer('studio'));$('#open-guide').addEventListener('click',()=>openDrawer('guide'));
function openAlbum(){openDrawer('studio');$('#album-section').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
$('#open-album').addEventListener('click',openAlbum);
$('#open-album-mobile')?.addEventListener('click',openAlbum);
$('.brand').addEventListener('click',e=>{e.preventDefault();setSpread(false);closeDrawers();});
document.querySelectorAll('.close-drawer').forEach(button=>button.addEventListener('click',closeDrawers));$('#drawer-shade').addEventListener('click',closeDrawers);
document.querySelectorAll('[data-gesture]').forEach(button=>button.addEventListener('click',()=>{const type=button.dataset.gesture;closeDrawers();if(type==='pinch'){openMemory(0);}else{setSpread(type==='open');toast(type==='open'?'张开手：让回忆散成星光':'握起手：每颗星光都回到树上');}}));
document.addEventListener('keydown',e=>{if($('#memory-dialog').open)return;if(e.key==='Escape'){if(!$('#drawer-shade').hidden)closeDrawers();else if(document.body.classList.contains('immersive'))setImmersive(false);}
  const drawer=!$('#studio').hidden?$('#studio'):!$('#guide').hidden?$('#guide'):null;
  if(e.key==='Tab'&&drawer){const focusables=[...drawer.querySelectorAll('button,input,textarea,[tabindex="0"]')].filter(el=>!el.disabled);const first=focusables[0],last=focusables.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
});

function greetingLines(element,text,mark){const index=text.indexOf(mark);element.replaceChildren();if(index>=0&&index<text.length-1){element.append(document.createTextNode(text.slice(0,index+1)),document.createElement('br'),document.createTextNode(text.slice(index+1)));}else element.textContent=text;}
function applyGreeting(title,copy){greetingLines($('#greeting-title'),title,'，');greetingLines($('#greeting-copy'),copy,'。');$('#wish-title').value=title;$('#wish-copy').value=copy;}
try{const stored=JSON.parse(localStorage.getItem('noel-wish')||'null');if(stored?.title&&stored?.copy)applyGreeting(stored.title,stored.copy);}catch{}
$('#save-wish').addEventListener('click',()=>{const title=$('#wish-title').value.trim(),copy=$('#wish-copy').value.trim();if(!title||!copy){toast('写下标题和祝福，让这份心意完整一点。');return;}applyGreeting(title,copy);try{localStorage.setItem('noel-wish',JSON.stringify({title,copy}));toast('你的祝福，已经留在这棵树上。');}catch{toast('祝福已更新。浏览器暂时无法记住它。');}});
document.querySelectorAll('.theme').forEach(button=>button.addEventListener('click',()=>{const value=button.dataset.theme;scene?.setTheme(value);document.querySelectorAll('.theme').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-pressed',String(b===button));});const color={gold:'#e8c58c',ice:'#b8e4ee',rose:'#e9b6cb'}[value];document.documentElement.style.setProperty('--gold',color);}));
function renderAlbum(){const grid=$('#album-grid');grid.replaceChildren();photos.forEach((src,index)=>{const button=document.createElement('button');button.setAttribute('aria-label',`查看第 ${index+1} 张${uploaded?'照片':'示意相片'}`);const image=document.createElement('img');image.src=`/assets/locket-${['oval','rounded','oval','heart','oval','rounded','oval','rounded','oval'][index]}.svg`;image.alt=`未打开的回忆挂饰 ${index+1}`;button.append(image);button.addEventListener('click',()=>openMemory(index));grid.append(button);});$('#photo-count').textContent=`${photos.length} 张${uploaded?'照片':'示意相片'}`;}
renderAlbum();
const uploadedURLs=[];
function readFile(file){return new Promise((resolve,reject)=>{const url=URL.createObjectURL(file);const image=new Image();image.onload=()=>{if(image.naturalWidth<1){URL.revokeObjectURL(url);reject(new Error('照片无法读取'));}else resolve(url);};image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('照片无法读取'));};image.src=url;});}
$('#photos').addEventListener('change',async e=>{const files=[...e.target.files];if(!files.length)return;const supported=files.filter(f=>/^image\/(jpeg|png|webp)$/.test(f.type)&&f.size<20*1024*1024).slice(0,MAX_PHOTOS);if(!supported.length){toast('请选择 JPG、PNG 或 WebP 照片，每张小于 20 MB。');e.target.value='';return;}toast('正在把回忆挂上树梢…');const result=await Promise.allSettled(supported.map(readFile));const urls=result.filter(r=>r.status==='fulfilled').map(r=>r.value);if(!urls.length){toast('照片没有读成功，换几张再试一次。');e.target.value='';return;}uploadedURLs.push(...urls);photos=urls;uploaded=true;personalized=true;scene?.setPhotos(urls);renderAlbum();toast(`${urls.length} 张回忆，已经点亮。${files.length>MAX_PHOTOS?`本次保留前 ${MAX_PHOTOS} 张。`:''}`);e.target.value='';});
window.addEventListener('pagehide',()=>uploadedURLs.forEach(URL.revokeObjectURL));

// Share image: touch devices only, generated fully in the browser.
const shareSheet=$('#share-sheet'),sharePreview=$('#share-preview'),shareDownload=$('#share-download');
function closeShare(){shareSheet.hidden=true;sharePreview.removeAttribute('src');}
$('#share-open').addEventListener('click',async()=>{
  if(!scene?.ready){toast('等这棵树亮起来，再生成分享图。');return;}
  closeDrawers();
  toast('正在写下这张冬夜贺卡…');
  try{
    const title=$('#wish-title').value.trim()||$('#greeting-title').textContent.replace(/\s+/g,'');
    const copy=$('#wish-copy').value.trim()||$('#greeting-copy').textContent.replace(/\s+/g,'');
    const url=await createShareCard({sceneDataUrl:scene.capture(),title,copy});
    sharePreview.src=url;shareDownload.href=url;shareSheet.hidden=false;
  }catch{toast('分享图没能生成，请再试一次。');}
});
$('#share-close').addEventListener('click',closeShare);
shareSheet.addEventListener('click',e=>{if(e.target===shareSheet)closeShare();});

// A slow winter waltz, synthesized locally after the user's click.
const music=createChristmasMusic();
async function toggleSound(){
  try{
    const on=await music.toggle();
    $('#sound-toggle').setAttribute('aria-pressed',String(on));
    $('#sound-toggle').setAttribute('aria-label',on?'关闭冬日乐章':'播放冬日乐章');
    toast(on?'冬日乐章 · 开始播放':'冬日乐章 · 已暂停');
  }catch{toast('暂时无法播放声音，请检查浏览器声音权限。');}
}
$('#sound-toggle').addEventListener('click',toggleSound);
document.addEventListener('visibilitychange',()=>{if(document.hidden)music.pause();else music.resume();});

// Read-only status for local QA; camera and sharing are intentionally not part of this design preview.
window.noelPreview={get ready(){return Boolean(scene?.ready);},get mode(){return scene?.spread?'stars':'tree';},get photos(){return photos.length;},get paused(){return scene?.paused;},get memoryPhase(){return memoryExperience.phase;},get handState(){return hands?.state;}};
