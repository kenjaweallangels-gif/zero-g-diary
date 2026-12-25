/** Clip a homogeneous window polygon before perspective division. Caller-owned buffers avoid frame allocations.
 * Near-plane clipping preserves the visible part when the astronaut puts an eye close to a window edge. */
function planeDistance(source,k,plane) {
  return plane===0?source[k+2]+source[k+3]:plane===1?source[k]+source[k+3]:plane===2?source[k+3]-source[k]:plane===3?source[k+1]+source[k+3]:source[k+3]-source[k+1];
}

export function clipWindowPolygon(input, count, output, scratch) {
  let source=input,destination=output;
  for(let plane=0;plane<5&&count;plane++) {
    let next=0,previous=(count-1)*4;
    for(let i=0;i<count;i++) {
      const current=i*4;
      const a=planeDistance(source,previous,plane),b=planeDistance(source,current,plane),insideA=a>=0,insideB=b>=0;
      if(insideA!==insideB) {
        const t=a/(a-b);
        for(let k=0;k<4;k++)destination[next*4+k]=source[previous+k]+(source[current+k]-source[previous+k])*t;
        next++;
      }
      if(insideB){for(let k=0;k<4;k++)destination[next*4+k]=source[current+k];next++;}
      previous=current;
    }
    count=next;source=destination;destination=destination===output?scratch:output;
  }
  if(source!==output)for(let i=0;i<count*4;i++)output[i]=source[i];
  return count;
}

/** Screen-space point-in-polygon for the same clipped AR pane; invisible anchors must not consume label slots. */
export function pointInWindowPolygon(x,y,polygon,count) {
  let inside=false;
  for(let i=0,j=count-1;i<count;j=i++) {
    const xi=polygon[i*2],yi=polygon[i*2+1],xj=polygon[j*2],yj=polygon[j*2+1];
    if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)inside=!inside;
  }
  return inside;
}
