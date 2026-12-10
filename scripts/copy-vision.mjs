import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root=new URL('../',import.meta.url);
await mkdir(new URL('public/vision/wasm/',root),{recursive:true});
await cp(fileURLToPath(new URL('node_modules/@mediapipe/tasks-vision/wasm/',root)),fileURLToPath(new URL('public/vision/wasm/',root)),{recursive:true,filter:path=>!path.endsWith('.map')});
await cp(new URL('node_modules/@mediapipe/tasks-vision/LICENSE',root),new URL('public/vision/LICENSE',root));
await cp(new URL('node_modules/@mediapipe/tasks-vision/NOTICE',root),new URL('public/vision/NOTICE',root));
console.log('Copied MediaPipe WASM and notices to public/vision.');
