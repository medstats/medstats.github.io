export function computeSliceZSpacing(s){return s[0]?.thickness??1;}
export function computeAutoWindowLevel(s){return {wc:s[0]?.windowCenter[0]??500,ww:s[0]?.windowWidth[0]??1000};}
// Reorder voxel axes to approximate LPS+ without interpolation; reject ambiguous orientations.
export function orientation(m){
 const a=m.affine,cols=[0,1,2].map(j=>[a[j],a[4+j],a[8+j]]),sp=cols.map(c=>Math.hypot(...c));
 const perm=[0,1,2].map(i=>cols.map((c,j)=>Math.abs(c[i]/sp[j])).reduce((k,v,j,arr)=>v>arr[k]?j:k,0));
 if(new Set(perm).size!==3)throw Error('Ambiguous affine orientation; external reorientation required');
 const sign=perm.map((j,i)=>Math.sign(cols[j][i])*(i===2?1:-1));
 const oblique=perm.some((j,i)=>Math.abs(cols[j][i]/sp[j])<.9999);
 const dims=perm.map(j=>m.dims[j]),spacing=perm.map(j=>sp[j]);
 const dots=[[0,1],[0,2],[1,2]].map(([i,j])=>cols[i].reduce((s,x,k)=>s+x*cols[j][k],0)/sp[i]/sp[j]);
 if(dots.some(x=>Math.abs(x)>.001))throw Error('Sheared affine; resampling required before MPR');
 function source(x,y,z){const q=[x,y,z],p=[0,0,0];perm.forEach((j,i)=>p[j]=sign[i]>0?q[i]:dims[i]-1-q[i]);return p[0]+m.dims[0]*(p[1]+m.dims[1]*p[2]);}
 return {dims,spacing,source,oblique,perm,sign};
}
export function adapt(m,o,name){
 const [w,h,d]=o.dims,[sx,sy,sz]=o.spacing,slices=[],pixels=[];
 for(let z=0;z<d;z++){const a=new Float32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const id=o.source(x,y,z),v=m.data[id];a[y*w+x]=name==='Colour FA'?((m.rgb[3*id]<<16)|(m.rgb[3*id+1]<<8)|m.rgb[3*id+2]):Number.isFinite(v)?v*(name==='FA'?1000:1000000):0;}pixels.push(a);slices.push({rows:h,columns:w,spacing:[sy,sx],scalar:z*sz,thickness:sz,row:[1,0,0],col:[0,1,0],normal:[0,0,1],pos:[0,0,z*sz],modality:'MR',photometricInterpretation:name==='Colour FA'?'RGB':'MONOCHROME2',windowCenter:[name==='FA'?500:1500],windowWidth:[name==='FA'?1000:3000]});}
 return {slices,pixels};
}
