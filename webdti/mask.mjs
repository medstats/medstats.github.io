// Median-filtered Otsu with separable 1D median passes, largest 6-connected component,
// hole filling and one 6-connected dilation. Not identical to DIPY's 3D median filter.
export function brainMask(base,dims){
 const [w,h,d]=dims,n=base.length,wh=w*h;let a=Float32Array.from(base,x=>Number.isFinite(x)?Math.max(0,x):0);
 for(let pass=0;pass<2;pass++)for(let axis=0;axis<3;axis++){const out=new Float32Array(n),stride=[1,w,wh][axis],len=dims[axis],v=new Float32Array(5);for(let i=0;i<n;i++){const c=axis===0?i%w:axis===1?Math.floor(i/w)%h:Math.floor(i/wh);for(let k=-2;k<=2;k++)v[k+2]=a[i+(Math.max(0,Math.min(len-1,c+k))-c)*stride];v.sort();out[i]=v[2];}a=out;}
 let max=0;for(const v of a)max=Math.max(max,v);if(!max)throw Error('Empty baseline mask');
 const hist=new Float64Array(256);for(const v of a)hist[Math.min(255,Math.floor(v/max*255))]++;
 let sum=0;for(let k=0;k<256;k++)sum+=k*hist[k];let count=0,s=0,best=-1,t=0;for(let k=0;k<255;k++){count+=hist[k];s+=k*hist[k];if(!count||count===n)continue;const score=count*(n-count)*(s/count-(sum-s)/(n-count))**2;if(score>best){best=score;t=k;}}
 const bin=Uint8Array.from(a,v=>+(v>(t+.5)*max/255)),seen=new Uint8Array(n),queue=new Int32Array(n);let largest=[];
 function neighbors(i,fn){let x=i%w,y=Math.floor(i/w)%h,z=Math.floor(i/wh);if(x)fn(i-1);if(x<w-1)fn(i+1);if(y)fn(i-w);if(y<h-1)fn(i+w);if(z)fn(i-wh);if(z<d-1)fn(i+wh);}
 for(let i=0;i<n;i++)if(bin[i]&&!seen[i]){let head=0,tail=1;queue[0]=i;seen[i]=1;while(head<tail)neighbors(queue[head++],j=>{if(bin[j]&&!seen[j]){seen[j]=1;queue[tail++]=j;}});if(tail>largest.length)largest=queue.slice(0,tail);}
 const mask=new Uint8Array(n);for(const i of largest)mask[i]=1;
 seen.fill(0);let head=0,tail=0;for(let i=0;i<n;i++){const x=i%w,y=Math.floor(i/w)%h,z=Math.floor(i/wh);if(!mask[i]&&(x===0||x===w-1||y===0||y===h-1||z===0||z===d-1)){seen[i]=1;queue[tail++]=i;}}
 while(head<tail)neighbors(queue[head++],j=>{if(!mask[j]&&!seen[j]){seen[j]=1;queue[tail++]=j;}});for(let i=0;i<n;i++)if(!seen[i])mask[i]=1;
 const out=mask.slice();for(let i=0;i<n;i++)if(mask[i])neighbors(i,j=>out[j]=1);return out;
}
