import {candidateQC} from './eligibility.mjs';
import {convert} from './vendor/package/dist/index.jpeg.js';
import {loadTensorMaps} from './app.mjs';
const $=id=>document.getElementById(id);
let outputs=[];
const section=document.createElement('section');section.id='dicomSection';
section.innerHTML='<h2>0 · Convert DICOM folder locally (experimental)</h2><p class="muted">Select an anonymised DICOM folder. Conversion produces NIfTI and gradient files, not reconstructed tensor maps. Confirm map identity and physical units before using any scalar output in the ROI viewer.</p><input id="dicomFolder" type="file" webkitdirectory multiple><button id="convertDicom">Convert folder</button><button id="cancelDicom" disabled>Cancel</button><p id="dicomStatus" role="status"></p><div id="dicomOutputs"></div>';
document.querySelector('main').prepend(section);
let controller;
$('cancelDicom').onclick=()=>controller?.abort();
$('convertDicom').onclick=async()=>{
 const files=Array.from($('dicomFolder').files);if(!files.length)return $('dicomStatus').textContent='Select a folder first.';
 const total=files.reduce((s,f)=>s+f.size,0);if(total>350*1024*1024)return $('dicomStatus').textContent='Experimental 350 MB input limit; split large folders into series.';
 $('convertDicom').disabled=true;$('cancelDicom').disabled=false;$('dicomOutputs').replaceChildren();outputs=[];controller=new AbortController();
 try{
  const result=await convert(files,{args:['-z','n','-ba','y','-f','series_%s'],signal:controller.signal,timeoutMs:180000,onLog:t=>{$('dicomStatus').textContent=String(t).slice(0,400);}});
  $('dicomStatus').textContent='Conversion exit code '+result.exitCode+'; '+result.series.length+' series. '+(result.exitCode!==0?'Partial or failed conversion: do not use without review.':'Review geometry, units and acquisition metadata.');
  if(result.exitCode===2)$('dicomStatus').textContent='No readable DICOM images found. If your folder contains .nii or .nii.gz, use the universal folder importer or Raw diffusion NIfTI instead.';
  outputs=result.series;
  for(const s of outputs){
   const row=document.createElement('div');row.style.margin='12px 0';const label=document.createElement('p');label.textContent=s.stem+' · '+(s.json?.SeriesDescription??'Unknown series')+(s.bval&&s.bvec?' · raw diffusion with gradients':' · scalar identity unverified');row.append(label);
   for(const f of [s.image,s.sidecar,s.bval,s.bvec].filter(Boolean)){const b=document.createElement('button');b.textContent='Save '+f.name;b.onclick=()=>{const u=URL.createObjectURL(f);const a=document.createElement('a');a.href=u;a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(u),3000);};row.append(b);}
   let eligible=false;try{await candidateQC(s.image,s.bval,s.bvec);eligible=!/ADC|cDWI|trace|derived|secondary/i.test([s.json?.SeriesDescription,s.json?.ImageType].join(' '));}catch{}
   if(result.exitCode===0&&eligible){const fit=document.createElement('button');fit.textContent='Fit DTI (OLS)';fit.onclick=async()=>{if(!confirm('Replace current maps with research-only single-shell OLS fit? No motion/eddy correction is applied.'))return;fit.disabled=true;let worker;try{const buffer=await s.image.arrayBuffer(),bval=await s.bval.text(),bvec=await s.bvec.text();worker=new Worker(new URL('./tensor-worker.mjs',import.meta.url),{type:'module'});const r=await new Promise((resolve,reject)=>{worker.onmessage=({data})=>{if(data.error)reject(Error(data.error));else if(data.maps)resolve(data);else $('dicomStatus').textContent='Tensor fitting '+Math.round(data.progress*100)+'%';};worker.onerror=e=>reject(Error(e.message));worker.postMessage({buffer,bval,bvec},[buffer]);});loadTensorMaps(r.maps);$('dicomStatus').textContent='Tensor fit complete: '+JSON.stringify(r.qc);}catch(e){$('dicomStatus').textContent='Tensor fit failed: '+e.message;}finally{worker?.terminate();fit.disabled=false;}};row.append(fit);}
   $('dicomOutputs').append(row);
  }
 }catch(e){$('dicomStatus').textContent='Conversion stopped: '+e.message;}finally{$('convertDicom').disabled=false;$('cancelDicom').disabled=true;controller=null;}
};
