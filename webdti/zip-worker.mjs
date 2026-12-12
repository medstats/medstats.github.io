import {unzipSync} from './vendor/fflate/fflate.mjs';
self.onmessage=({data:buffer})=>{try{
 const cap=350*1024*1024, seen=new Set();let total=0,count=0;
 const entries=unzipSync(new Uint8Array(buffer),{filter:f=>{
  if(++count>5000)throw Error('ZIP has too many entries');
  const p=f.name.replace(/\\/g,'/');if(p.startsWith('/')||p.split('/').includes('..')||p.includes('\0'))throw Error('Unsafe ZIP path');
  if(p.endsWith('/')||/(__MACOSX|\.app\/|\.DS_Store)/i.test(p)||/\.(exe|dll|zip|inf|plist|icns|car|pdf|txt|png|jpg|jpeg|html|js|xml|ini|nib)$/i.test(p))return false;
  if(p.split('/').some(x=>['__proto__','constructor','prototype'].includes(x)))throw Error('Unsafe ZIP entry');
  if(seen.has(p))throw Error('Duplicate ZIP entry');seen.add(p);
  total+=f.originalSize;if(total>cap||f.originalSize>250*1024*1024)throw Error('ZIP expanded data exceeds safe limit');return true;
 }});
 const files=Object.entries(entries).map(([name,bytes])=>({name,bytes}));
 self.postMessage({files},files.map(f=>f.bytes.buffer));
 }catch(e){self.postMessage({error:e.message});}};
