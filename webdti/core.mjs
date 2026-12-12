export async function parseNifti(buffer, allow4D=false){
 let bytes=new Uint8Array(buffer);
 if(bytes[0]===31&&bytes[1]===139){if(typeof DecompressionStream==='undefined')throw Error('Gzip unsupported in this browser; decompress to .nii first');buffer=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();}
 const v=new DataView(buffer);if(v.byteLength<352)throw Error('Truncated NIfTI');
 const le=v.getInt32(0,true)===348;if(v.getInt32(0,le)!==348)throw Error('Only NIfTI-1 supported');
 if(v.getUint8(344)!==110||v.getUint8(345)!==43||v.getUint8(346)!==49||v.getUint8(347)!==0)throw Error('Single-file NIfTI required');
 const rank=v.getInt16(40,le), dims=[42,44,46].map(p=>v.getInt16(p,le));const volumes=rank>=4?v.getInt16(48,le):1;if(volumes<1||rank<3||rank>7||dims.some(x=>x<=0)||Array.from({length:Math.max(0,rank-(allow4D?4:3))},(_,i)=>v.getInt16((allow4D?50:48)+2*i,le)).some(x=>x!==1))throw Error('Expected scalar 3D volume');
 const n=dims.reduce((a,b)=>a*b,1)*volumes;if(n>(allow4D?60000000:20000000))throw Error('Volume exceeds prototype memory limit');
 const code=v.getInt16(70,le),types={2:['getUint8',1],4:['getInt16',2],8:['getInt32',4],16:['getFloat32',4],64:['getFloat64',8],256:['getInt8',1],512:['getUint16',2],768:['getUint32',4]},type=types[code];if(!type||v.getInt16(72,le)!==type[1]*8)throw Error('Unsupported datatype');
 const off=v.getFloat32(108,le);if(!Number.isInteger(off)||off<352||off+n*type[1]>buffer.byteLength)throw Error('Invalid data offset');
 let slope=v.getFloat32(112,le),inter=v.getFloat32(116,le);if(slope===0){slope=1;inter=0;}if(!Number.isFinite(slope)||!Number.isFinite(inter))throw Error('Invalid scaling');
 const pix=[80,84,88].map(p=>Math.abs(v.getFloat32(p,le)));if(pix.some(x=>!Number.isFinite(x)||x<=0))throw Error('Invalid voxel spacing');
 let affine;
 if(v.getInt16(254,le)>0){affine=Array.from({length:12},(_,i)=>v.getFloat32(280+i*4,le));}
 else if(v.getInt16(252,le)>0){let b=v.getFloat32(256,le),c=v.getFloat32(260,le),d=v.getFloat32(264,le),a=Math.sqrt(Math.max(0,1-b*b-c*c-d*d));if(a<1e-7){const norm=Math.hypot(b,c,d);if(!norm)throw Error('Invalid quaternion');b/=norm;c/=norm;d/=norm;a=0;}const [x,y,z0]=pix,z=z0*(v.getFloat32(76,le)<0?-1:1);affine=[(a*a+b*b-c*c-d*d)*x,2*(b*c-a*d)*y,2*(b*d+a*c)*z,v.getFloat32(268,le),2*(b*c+a*d)*x,(a*a+c*c-b*b-d*d)*y,2*(c*d-a*b)*z,v.getFloat32(272,le),2*(b*d-a*c)*x,2*(c*d+a*b)*y,(a*a+d*d-c*c-b*b)*z,v.getFloat32(276,le)];}
 else throw Error('No spatial affine: cannot verify shared ROI geometry');
 const unit=v.getUint8(123)&7, factor={1:1000,2:1,3:.001}[unit];if(!factor)throw Error('Unknown spatial units');affine=affine.map(x=>x*factor);if(affine.some(x=>!Number.isFinite(x)))throw Error('Invalid affine');
 const [a,b,c,,d,e,f,,g,h,i]=affine,det=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);if(!Number.isFinite(det)||Math.abs(det)<1e-12)throw Error('Singular affine');
 const data=new Float32Array(n);for(let j=0;j<n;j++)data[j]=v[type[0]](off+j*type[1],le)*slope+inter;
 return {dims,volumes,affine,data,voxelVolume:Math.abs(det)};
}
export function sameGrid(a,b){return a.dims.every((x,i)=>x===b.dims[i])&&a.affine.every((x,i)=>Math.abs(x-b.affine[i])<1e-3);}
export function axes(d,p){return p==='ax'?[d[0],d[1],d[2]]:p==='cor'?[d[0],d[2],d[1]]:[d[1],d[2],d[0]];}
export function index(d,p,u,v,s){let [x,y,z]=p==='ax'?[u,v,s]:p==='cor'?[u,s,v]:[s,u,v];return x+d[0]*(y+d[1]*z);}
export function ellipseIndices(d,p,s,r){const [w,h]=axes(d,p),out=[];if(r.rx<.1||r.ry<.1)return out;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(((x+.5-r.x)/r.rx)**2+((y+.5-r.y)/r.ry)**2<=1)out.push(index(d,p,x,y,s));return out;}
export function stats(data,ids,name){const vals=[];for(const id of ids){const x=data[id];if(Number.isFinite(x)&&x>=0&&(name!=='FA'||x<=1))vals.push(x*(name==='FA'?1:1000));}if(!vals.length)return {n:0,excluded:ids.length};vals.sort((a,b)=>a-b);const n=vals.length,mean=vals.reduce((a,b)=>a+b,0)/n,sd=Math.sqrt(vals.reduce((a,b)=>a+(b-mean)**2,0)/n);return {n,excluded:ids.length-n,mean,sd,median:(vals[Math.floor((n-1)/2)]+vals[Math.floor(n/2)])/2,min:vals[0],max:vals[n-1]};}
