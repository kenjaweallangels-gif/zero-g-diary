// Kilometres. A triangular 10..40 km layer, peaking at 25 km, as in Bruneton's
// reference Earth demo. It is a climatological approximation, not live ozone data.
export const OZONE_LUT=Object.freeze({width:512,height:256,maxAltitudeKm:40,radiusKm:6371,chordSplit:.25});
export function ozoneDensity(altitudeKm){return Math.max(0,1-Math.abs(altitudeKm-25)/15);}
const NODES=[-.8611363115940526,-.3399810435848563,.3399810435848563,.8611363115940526];
const WEIGHTS=[.3478548451374538,.6521451548625461,.6521451548625461,.3478548451374538];

/** Geometric column to space (km at peak density). Opaque-ground visibility is handled
 * separately by Rayleigh/Mie transmission. Split every density-profile knot before quadrature. */
export function ozoneColumn(altitudeKm,mu){
 const r=OZONE_LUT.radiusKm+altitudeKm,b=r*mu,impact2=Math.max(0,r*r-b*b),knots=[0];
 for(const height of [10,25,40]){
  const d=(OZONE_LUT.radiusKm+height)**2-impact2;if(d<0)continue;
  const s=Math.sqrt(d);if(-b-s>0)knots.push(-b-s);if(-b+s>0)knots.push(-b+s);
 }
 knots.sort((a,b)=>a-b);let column=0;
 for(let i=1;i<knots.length;i++){
  const mid=(knots[i-1]+knots[i])/2,half=(knots[i]-knots[i-1])/2;
  // Whole intervals outside the bounded layer contribute exactly zero.
  if(ozoneDensity(Math.sqrt((mid+b)**2+impact2)-OZONE_LUT.radiusKm)<=0)continue;
  for(let k=0;k<4;k++){const t=mid+half*NODES[k];column+=half*WEIGHTS[k]*ozoneDensity(Math.sqrt((t+b)**2+impact2)-OZONE_LUT.radiusKm);}
 }return column;
}

/** Built once per Earth instance, never in update/render. Rows except the last store outward
 * columns at a squared positive zenith cosine. The last stores the complete chord versus
 * tangent altitude: inward columns are full chord minus outward column. This avoids the sharp
 * atmosphere-entry curve of a signed-angle LUT. No source bitmap or extra fetch is needed. */
export function buildOzoneColumnLut(){
 const {width,height,maxAltitudeKm,radiusKm,chordSplit}=OZONE_LUT,data=new Float32Array(width*height);
 for(let y=0;y<height-1;y++)for(let x=0;x<width;x++)data[y*width+x]=ozoneColumn(y/(height-2)*maxAltitudeKm,(x/(width-1))**2);
 for(let x=0;x<width;x++){
  const u=x/(width-1),tangent=u>=chordSplit?(u-chordSplit)/(1-chordSplit)*maxAltitudeKm:
   1-Math.exp((1-u/chordSplit)*Math.log1p(radiusKm));
  data[(height-1)*width+x]=2*ozoneColumn(tangent,0);
 }return data;
}
