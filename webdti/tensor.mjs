import {brainMask} from './mask.mjs';
// Single-shell log-linear ordinary least squares, intercept included.
// Diffusivities in mm²/s; negative eigenvalues clipped to zero.
export function design(bval,bvec,n){
 const b=bval.trim().split(/\s+/).map(Number),g=bvec.trim().split(/\r?\n/).map(s=>s.trim().split(/\s+/).map(Number));
 if(b.length!==n||g.length!==3||g.some(r=>r.length!==n)||b.some(x=>!Number.isFinite(x)||x<0)||g.flat().some(x=>!Number.isFinite(x)))throw Error('Invalid gradient dimensions or values');
 if(!b.some(x=>x<=50)||b.filter(x=>x>50).length<6)throw Error('Need b0 and at least six diffusion directions');
 const shell=b.filter(x=>x>50);if(Math.max(...shell)-Math.min(...shell)>100)throw Error('Prototype supports single-shell DTI only');
 return b.map((v,i)=>{let x=g[0][i],y=g[1][i],z=g[2][i];if(v<=50)return [0,0,0,0,0,0,1];const norm=Math.hypot(x,y,z);if(Math.abs(norm-1)>.02)throw Error('Non-unit gradient');return [-v*x*x,-2*v*x*y,-2*v*x*z,-v*y*y,-2*v*y*z,-v*z*z,1];});
}
function inverse(a){const n=a.length,m=a.map((r,i)=>[...r,...Array.from({length:n},(_,j)=>+(i===j))]);for(let i=0;i<n;i++){let k=i;for(let j=i+1;j<n;j++)if(Math.abs(m[j][i])>Math.abs(m[k][i]))k=j;[m[i],m[k]]=[m[k],m[i]];const p=m[i][i];if(Math.abs(p)<1e-9)throw Error('Rank-deficient gradient design');m[i]=m[i].map(x=>x/p);for(let j=0;j<n;j++)if(j!==i){const f=m[j][i];m[j]=m[j].map((x,l)=>x-f*m[i][l]);}}return m.map(r=>r.slice(n));}
// Principal eigenvector from cross products of rows of D-lambda I.
export function principal(d,l){const [a,b,c,e,f,h]=d;const r=[[a-l,b,c],[b,e-l,f],[c,f,h-l]];const cross=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];const q=[cross(r[0],r[1]),cross(r[0],r[2]),cross(r[1],r[2])].sort((u,v)=>Math.hypot(...v)-Math.hypot(...u))[0];const n=Math.hypot(...q);return n>1e-24?q.map(x=>x/n):null;}
export function fslToRAS(a){const c=[0,1,2].map(j=>[a[j],a[4+j],a[8+j]]);const norm=c.map(v=>Math.hypot(...v));const det=c[0][0]*(c[1][1]*c[2][2]-c[1][2]*c[2][1])-c[1][0]*(c[0][1]*c[2][2]-c[0][2]*c[2][1])+c[2][0]*(c[0][1]*c[1][2]-c[0][2]*c[1][1]);if(norm.some(x=>!x)||!Number.isFinite(det)||!det)throw Error('Invalid gradient orientation affine');const R=c.map((v,j)=>v.map(x=>x/norm[j]*(j===0&&det>0?-1:1)));for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)if(Math.abs(R[i].reduce((s,x,k)=>s+x*R[j][k],0))>.001)throw Error('Sheared affine: DEC unavailable');return R;}
function eigen(d){const [a,b,c,e,f,h]=d,q=(a+e+h)/3,p=Math.sqrt(((a-q)**2+(e-q)**2+(h-q)**2+2*(b*b+c*c+f*f))/6);if(p<1e-15)return [q,q,q];const x=(a-q)/p,y=(e-q)/p,z=(h-q)/p,u=b/p,v=c/p,w=f/p;const r=(x*(y*z-w*w)-u*(u*z-v*w)+v*(u*w-y*v))/2;const t=Math.acos(Math.max(-1,Math.min(1,r)))/3;const l1=q+2*p*Math.cos(t),l3=q+2*p*Math.cos(t+2*Math.PI/3);return [l1,3*q-l1-l3,l3];}
export function fitTensor(m,bval,bvec,{threshold=.15,maskMethod="threshold",externalMask=null,progress=()=>{}}={}){
 const X=design(bval,bvec,m.volumes),n=m.dims.reduce((a,b)=>a*b,1),N=X.length;
 const xt=Array.from({length:7},(_,i)=>X.map(r=>r[i]));const inv=inverse(xt.map(r=>xt.map(s=>r.reduce((v,x,j)=>v+x*s[j],0))));const P=inv.map(r=>X.map(s=>r.reduce((v,x,j)=>v+x*s[j],0)));
 const baseline=X.map((r,i)=>r.slice(0,6).every(x=>x===0)?i:-1).filter(i=>i>=0);
 const base=new Float32Array(n);let max=0;for(let i=0;i<n;i++){let v=0;for(const j of baseline)v+=m.data[i+j*n];base[i]=v/baseline.length;if(Number.isFinite(base[i]))max=Math.max(max,base[i]);}if(max<=0)throw Error('No positive baseline signal');
 const mask=externalMask??(maskMethod==="otsu"?brainMask(base,m.dims):Uint8Array.from(base,v=>+(v>threshold*max)));if(mask.length!==n)throw Error("Mask size mismatch");
 const minDiff=1e-6/Math.max(...X.map(row=>Math.max(...row.slice(0,6).map(Math.abs))));
 const maps=Object.fromEntries(['FA','MD','AD','RD'].map(k=>[k,new Float32Array(n)]));const rgb=new Uint8Array(n*3),R=m.affine?fslToRAS(m.affine):null;const y=new Float64Array(N),d=new Float64Array(7);const validMask=new Uint8Array(n);let fitted=0,invalid=0,clipped=0;
 for(let i=0;i<n;i++){if(i%32768===0)progress(i/n);if(!mask[i])continue;let ok=true;for(let j=0;j<N;j++){const v=m.data[i+j*n];if(!Number.isFinite(v)){ok=false;break;}y[j]=Math.log(Math.max(.0001,v));}if(!ok){validMask[i]=2;invalid++;for(const a of Object.values(maps))a[i]=NaN;continue;}for(let k=0;k<7;k++){let s=0;for(let j=0;j<N;j++)s+=P[k][j]*y[j];d[k]=s;}let l=eigen(d);const v=R&&l[0]-l[1]>1e-12?principal(d,l[0]):null;if(l.some(x=>x<0))clipped++;l=l.map(x=>Math.max(minDiff,x));const [a,b,c]=l,md=(a+b+c)/3,den=a*a+b*b+c*c;maps.FA[i]=den?Math.sqrt(1.5*((a-md)**2+(b-md)**2+(c-md)**2)/den):0;if(v)for(let k=0;k<3;k++)rgb[3*i+k]=Math.round(255*maps.FA[i]*Math.min(1,Math.abs(R[0][k]*v[0]+R[1][k]*v[1]+R[2][k]*v[2])));maps.MD[i]=md;maps.AD[i]=a;maps.RD[i]=(b+c)/2;validMask[i]=1;fitted++;}
 return {maps,rgb,validMask,fitted,invalid,clipped,background:n-fitted-invalid};
}
