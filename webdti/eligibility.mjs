import {design} from './tensor.mjs';
export function gradientQC(bval,bvec,n){
 const rows=design(bval,bvec,n),b=bval.trim().split(/\s+/).map(Number);
 const a=rows.map(r=>r.map((v,i)=>i===6?v:v/1000));let rank=0;
 for(let c=0;c<7;c++){let k=rank;for(let j=rank+1;j<a.length;j++)if(Math.abs(a[j][c])>Math.abs(a[k][c]))k=j;if(Math.abs(a[k][c])<1e-8)continue;[a[k],a[rank]]=[a[rank],a[k]];const pivot=a[rank][c];for(let j=rank+1;j<a.length;j++){const f=a[j][c]/pivot;for(let l=c;l<7;l++)a[j][l]-=f*a[rank][l];}rank++;}
 if(rank!==7)throw Error('Rank-deficient gradient design');
 const g=bvec.trim().split(/\r?\n/).map(s=>s.trim().split(/\s+/).map(Number)),unique=[];
 b.forEach((v,i)=>{if(v<=50)return;const x=g.map(r=>r[i]);if(!unique.some(y=>Math.abs(x.reduce((s,t,j)=>s+t*y[j],0))>.9999))unique.push(x)});
 if(unique.length<6)throw Error('Fewer than six distinct diffusion directions');
 return {directions:unique.length,b0:b.filter(x=>x<=50).length,bvalue:Math.round(b.filter(x=>x>50).reduce((s,x)=>s+x,0)/b.filter(x=>x>50).length),volumes:n};
}
export async function candidateQC(image,bval,bvec){
 if(!image||!bval||!bvec)throw Error('Missing gradients');
 let h;if(/\.gz$/i.test(image.name)){const r=image.stream().pipeThrough(new DecompressionStream('gzip')).getReader();let chunks=[],len=0;try{while(len<352){const {value,done}=await r.read();if(done)break;chunks.push(value);len+=value.length;}}finally{await r.cancel();}const x=new Uint8Array(352);let i=0;for(const c of chunks){const a=c.subarray(0,352-i);x.set(a,i);i+=a.length;}h=x.buffer;}else h=await image.slice(0,352).arrayBuffer();
 const d=new DataView(h);if(h.byteLength<352)throw Error('Invalid NIfTI header');const le=d.getInt32(0,true)===348;if(d.getInt32(0,le)!==348||d.getInt16(40,le)!==4)throw Error('Not a 4D diffusion acquisition');const dims=[42,44,46,48].map(i=>d.getInt16(i,le));if(dims.some(x=>x<1)||dims.reduce((a,b)=>a*b,1)>60000000)throw Error('Invalid or oversized acquisition');
 return {...gradientQC(await bval.text(),await bvec.text(),dims[3]),dims:dims.slice(0,3)};
}
