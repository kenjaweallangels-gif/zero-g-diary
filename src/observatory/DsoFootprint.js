/** Conservative convex support of the nonblank source field, not a segmentation
 * of the nebula. Dark lanes inside the field must not punch holes in its emission.
 * Only load-time work; coordinates follow canvas rows (top down). */
export function dsoFootprint(data,width,height,feather=.24){
 const points=[];
 for(let y=0;y<height;y++){
  let first=width,last=-1;
  for(let x=0;x<width;x++){const i=(y*width+x)*4;if(Math.max(data[i],data[i+1],data[i+2])>3){first=Math.min(first,x);last=x;}}
  if(last>=first)for(const yy of [y/height,(y+1)/height]){points.push([first/width,yy],[(last+1)/width,yy]);}
 }
 points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]),lower=[],upper=[];
 for(const p of points){while(lower.length>1&&cross(lower.at(-2),lower.at(-1),p)<=0)lower.pop();lower.push(p);}
 for(let i=points.length-1;i>=0;i--){const p=points[i];while(upper.length>1&&cross(upper.at(-2),upper.at(-1),p)<=0)upper.pop();upper.push(p);}
 const hull=lower.slice(0,-1).concat(upper.slice(0,-1)),planes=[];
 for(let i=0;i<hull.length;i++){const a=hull[i],b=hull[(i+1)%hull.length],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);if(length>1e-10)planes.push([-dy/length,dx/length,(dy*a[0]-dx*a[1])/length]);}
 const texels=new Uint8Array(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  let distance=planes.length>2?Infinity:0;for(const p of planes)distance=Math.min(distance,p[0]*(x+.5)/width+p[1]*(y+.5)/height+p[2]);
  const t=Math.max(0,Math.min(1,distance/feather)),alpha=Math.round(255*t*t*(3-2*t)),i=(y*width+x)*4;
  texels[i]=texels[i+1]=texels[i+2]=alpha;texels[i+3]=255;
 }return{texels,width,height,hull};
}

/** Infer only the cropped support/edge fade, preserving original pixels and credits. */
export function imageFootprint(image){
 const side=64,canvas=document.createElement('canvas');canvas.width=canvas.height=side;const c=canvas.getContext('2d',{willReadFrequently:true});c.drawImage(image,0,0,side,side);
 const footprint=dsoFootprint(c.getImageData(0,0,side,side).data,side,side),mask=c.createImageData(side,side);
 for(let i=0;i<mask.data.length;i+=4){mask.data[i]=mask.data[i+1]=mask.data[i+2]=255;mask.data[i+3]=footprint.texels[i];}
 c.putImageData(mask,0,0);footprint.canvas=canvas;return footprint;
}
