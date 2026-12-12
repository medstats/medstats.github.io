import {convert} from './vendor/package/dist/index.jpeg.js';
import {candidateQC} from './eligibility.mjs';
import {parseNifti,sameGrid} from './core.mjs';
import {orientation} from './viewer/adapter.mjs';
import {loadTensorMaps} from './app.mjs';
const $=id=>document.getElementById(id), names=['FA','MD','AD','RD'];
const section=document.createElement('section');section.id='startSection';
section.innerHTML='<h2>1 · Open a study</h2><p>Open one anonymized MRI folder or ZIP. WebDTI identifies usable DTI automatically. Patient files stay in your browser.</p><div class="hero-actions"><label class="filepick">Open MRI folder<input id="universalFolder" type="file" webkitdirectory multiple aria-label="Open MRI folder"></label><label class="filepick">Open MRI ZIP<input id="zipInput" type="file" accept=".zip" aria-label="Open MRI ZIP"></label><button id="humanDemo">Try human MRI demo</button><button id="syntheticDemo">Try synthetic demo</button></div><p id="importStatus" role="status">Choose a folder, ZIP or demo.</p><div id="importChoices"></div><div class="jump"><a href="#viewerSection">Go to viewer</a><a href="#resultsSection">Measurements / CSV</a><a href="manual/WebDTI_Manual.pdf">PDF manual</a></div>';
const main=document.querySelector('main');main.prepend(section);
const advanced=document.createElement('details');advanced.id='manualImport';advanced.innerHTML='<summary>Manual import / advanced options</summary>';section.after(advanced);
for(const id of ['dicomSection','rawSection','scalarSection'])advanced.append($(id));
const tell=s=>$('importStatus').textContent=s, choices=$('importChoices');
let busy=false;
function lock(v){busy=v;for(const id of ['universalFolder','zipInput','humanDemo','syntheticDemo'])$(id).disabled=v;for(const b of choices.querySelectorAll('button'))b.disabled=v;}
function card(title,detail,action,fn){const c=document.createElement('div');c.className='study-card';const h=document.createElement('strong');h.textContent=title;const p=document.createElement('p');p.className='muted';p.textContent=detail;const b=document.createElement('button');b.className='primary';b.textContent=action;b.onclick=async()=>{if(busy)return;lock(true);try{await fn();}catch(e){tell('Could not open study: '+e.message);}finally{lock(false);}};c.append(h,p,b);choices.append(c);}
function key(f){return (f.webkitRelativePath||f.name).replace(/\\/g,'/');}
function stem(p){return p.replace(/\.nii(?:\.gz)?$/i,'');}
async function reconstruct(nii,bval,bvec){
 if(nii.size>250*1024*1024)throw Error('DWI file exceeds 250 MB. Use a smaller acquisition.');
 const w=new Worker(new URL('./tensor-worker.mjs',import.meta.url),{type:'module'});
 try{const [buffer,bv,bg]=await Promise.all([nii.arrayBuffer(),bval.text(),bvec.text()]);const result=await new Promise((resolve,reject)=>{w.onmessage=({data:r})=>{if(r.error)reject(Error(r.error));else if(r.maps)resolve(r);else tell('Reconstructing DTI: '+Math.round(r.progress*100)+'%');};w.onerror=e=>reject(Error(e.message));w.postMessage({buffer,bval:bv,bvec:bg},[buffer]);});loadTensorMaps(result.maps);tell('DTI ready. Fitted '+result.qc.fitted.toLocaleString()+' voxels; '+result.qc.clipped.toLocaleString()+' clipped eigenvalue voxels. Check acquisition and mask before interpreting.');$('viewerSection').scrollIntoView();}
 finally{w.terminate();}
}
async function scalar(group,label){
 const maps={};let first;
 for(const [n,f] of Object.entries(group)){const m=await parseNifti(await f.arrayBuffer());orientation(m);if(first&&!sameGrid(first,m))throw Error('Quantitative maps have different geometry. Register/resample externally.');first??=m;m.filename=f.name;maps[n]=m;}
 loadTensorMaps(maps);$('status').textContent=label+' — verify physical units and spatial registration.';tell(label+' loaded.');$('viewerSection').scrollIntoView();
}
$('syntheticDemo').onclick=()=>{$('demo').click();tell('Synthetic demo loaded.');$('viewerSection').scrollIntoView();};
$('humanDemo').onclick=async()=>{if(busy)return;lock(true);try{tell('Loading public AOMIC example from local application files…');const group={};for(const n of names){const r=await fetch('./datasets/aomic/sub-0001/maps_robust/'+n+'.nii.gz');if(!r.ok)throw Error('Public demo files are missing from this installation');group[n]=new File([await r.blob()],n+'.nii.gz');}await scalar(group,'Public AOMIC-PIOP1 sub-0001 demo (research only)');}catch(e){tell(e.message);}finally{lock(false);}};
async function inspect(files){if(busy)return;choices.replaceChildren();$('reset').click();if(!files.length)return tell('No files selected.');lock(true);try{
 const by=new Map(files.map(f=>[key(f).toLowerCase(),f])), niis=files.filter(f=>/\.nii(?:\.gz)?$/i.test(f.name));let count=0;
 for(const f of niis){const p=stem(key(f)).toLowerCase(),bv=by.get(p+'.bval'),bg=by.get(p+'.bvec');if(bv&&bg){count++;card('Raw diffusion: '+f.name,'Matched bval and bvec by filename in the same folder. Confirm these belong to the same acquisition.','Reconstruct DTI',()=>reconstruct(f,bv,bg));}}
 const groups=new Map();for(const f of niis){const p=key(f),name=stem(f.name),match=name.match(/^(.*?)(?:[_-])?(FA|MD|AD|RD)$/i);if(!match)continue;const n=match[2].toUpperCase(),g=p.slice(0,p.lastIndexOf('/')+1)+match[1].replace(/[_-]$/,'');if(!groups.has(g))groups.set(g,{});const obj=groups.get(g);if(obj[n])obj.ambiguous=true;else obj[n]=f;}
 for(const [g,obj] of groups){if(obj.ambiguous||!names.every(n=>obj[n]))continue;count++;card('Quantitative maps: '+g,'FA, MD, AD and RD filenames detected. Identity is not guaranteed by filename.','Confirm & load maps',()=>{if(!confirm('Confirm these are aligned FA (dimensionless), MD, AD and RD (mm²/s) maps.'))return;return scalar(obj,'Imported quantitative maps');});}
 // Extensionless DICOM is common. Check Part 10 signature, or let dcm2niix validate plausible non-NIfTI inputs.
 const candidates=files.filter(f=>! /\.(nii(?:\.gz)?|bval|bvec|json|raw|csv|txt|md|png|jpe?g|pdf|exe|dll|zip|inf|plist|icns|car|nib)$/i.test(f.name));let dicom=false;
 for(const f of candidates.slice(0,32)){const b=new Uint8Array(await f.slice(128,132).arrayBuffer());if(String.fromCharCode(...b)==='DICM'||/\.(dcm|ima)$/i.test(f.name)){dicom=true;break;}}
 if(dicom||(!niis.length&&candidates.length)){await autoDicom(candidates);return;}

 tell(count?count+' import option(s) found. Choose the correct study below.':niis.length?'NIfTI found, but no complete matching DWI/bval/bvec triplet or four-map set. Use manual import if filenames differ.':'No supported study found. Select a folder containing DICOM images or a NIfTI diffusion triplet.');
 }catch(e){tell('Folder scan failed: '+e.message);}finally{lock(false);}
}

async function autoDicom(files){
 const total=files.reduce((n,f)=>n+f.size,0);if(total>350*1024*1024)throw Error('Input exceeds 350 MB. Select the DTI series only.');
 tell('Reading MRI and identifying DTI…');
 // Convert all candidate DICOMs for compatibility. Do not discard potentially valid private-tag acquisitions.
 const r=await convert(files,{args:['-z','n','-ba','y','-f','series_%s'],timeoutMs:180000});
 if(r.exitCode!==0)throw Error('DICOM conversion incomplete (code '+r.exitCode+'). Try advanced import.');
 const good=[];for(const s of r.series){if(/ADC|cDWI|trace|derived|secondary/i.test([s.json?.SeriesDescription,s.json?.ImageType].join(' ')))continue;try{const q=await candidateQC(s.image,s.bval,s.bvec);good.push({s,q});}catch{}}
 if(!good.length){tell('No supported single-shell DTI acquisition found. Need b0 and at least six independent directions.');return;}
 tell(good.length===1?'DTI acquisition detected. Generate maps below.':good.length+' eligible DTI acquisitions found. Choose the intended acquisition.');
 for(const {s,q} of good){card(s.json?.SeriesDescription||s.stem,q.directions+' directions · b='+q.bvalue+' s/mm² · '+q.b0+' b0 · '+q.dims[2]+' slices. Research only; no motion/distortion correction.','Generate DTI maps',()=>reconstruct(s.image,s.bval,s.bvec));}
}
$('universalFolder').onchange=()=>inspect([...$('universalFolder').files]);
$('zipInput').onchange=async()=>{if(busy)return;const f=$('zipInput').files[0];if(!f)return;choices.replaceChildren();lock(true);let worker,files;
 try{if(f.size>150*1024*1024)throw Error('ZIP exceeds 150 MB compressed limit');tell('Opening ZIP locally…');worker=new Worker(new URL('./zip-worker.mjs',import.meta.url),{type:'module'});const buffer=await f.arrayBuffer();const r=await new Promise((ok,no)=>{worker.onmessage=({data})=>data.error?no(Error(data.error)):ok(data.files);worker.onerror=e=>no(Error(e.message));worker.postMessage(buffer,[buffer]);});files=r.map(({name,bytes})=>{const file=new File([bytes],name.split('/').pop());Object.defineProperty(file,'webkitRelativePath',{value:name});return file;});}
 catch(e){tell('ZIP could not be opened: '+e.message);}finally{worker?.terminate();lock(false);}if(files)await inspect(files);
};
