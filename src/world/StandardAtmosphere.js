// Nominal USSA1976, geometric altitude in km, SI outputs. No weather/solar forecast.
// Upper table log interpolation is qualified separately, not exact USSA integration.
const RE=6356.766,G0=9.80665,R=287.053072;
const BASE=[0,11,20,32,47,51,71,84.852];
const LAPSE=[-6.5,0,1,2.8,0,-2.8,-2];
const TEMP=[288.15],PRES=[101325];
for(let i=0;i<LAPSE.length;i++){
 const dh=BASE[i+1]-BASE[i],l=LAPSE[i],t=TEMP[i],next=t+l*dh;
 TEMP.push(next);PRES.push(PRES[i]*(l===0?Math.exp(-G0*dh*1000/(R*t)):Math.pow(t/next,G0*1000/(R*l))));
}
const UPPER=[[86, 186.87, 0.37338, 6.958e-06], [90, 186.87, 0.18359, 3.416e-06], [95, 188.42, 0.075966, 1.393e-06], [100, 195.08, 0.032011, 5.604e-07], [105, 208.84, 0.014477, 2.325e-07], [110, 240, 0.0071042, 9.708e-08], [115, 300, 0.0040096, 4.289e-08], [120, 360, 0.0025382, 2.222e-08], [130, 469.27, 0.0012505, 8.152e-09], [140, 559.63, 0.00072028, 3.831e-09], [150, 634.39, 0.00045422, 2.076e-09], [160, 696.29, 0.00030395, 1.233e-09], [180, 790.24, 0.00015271, 5.194e-10], [200, 854.56, 8.4736e-05, 2.541e-10], [230, 915.78, 3.9276e-05, 1.029e-10], [250, 941.33, 2.4767e-05, 6.073e-11], [300, 976.01, 8.7704e-06, 1.916e-11], [350, 990.06, 3.4498e-06, 7.014e-12], [400, 995.83, 1.4518e-06, 2.803e-12], [500, 999.26, 3.0236e-07, 5.215e-13], [600, 999.85, 8.213e-08, 1.137e-13], [700, 999.97, 3.1908e-08, 3.07e-14], [800, 999.99, 1.7036e-08, 1.136e-14], [900, 1000, 1.0873e-08, 5.759e-15], [1000, 1000, 7.5138e-09, 3.561e-15]];
export const ATMOSPHERE_REFERENCE=Object.freeze({name:'USSA1976 selected reference',minimumAltitudeKm:0,maximumAltitudeKm:1000,lower:'geopotential layers',upper:'log pressure/density interpolation above86km',source:'https://ntrs.nasa.gov/citations/19770009539',weather:false});
export function standardAtmosphere(heightKm,out){
 if(!Number.isFinite(heightKm)||heightKm<0||heightKm>1000)throw new RangeError('USSA reference requires geometric altitude0..1000km');
 let temperatureK,pressurePa,densityKgM3;
 if(heightKm<86){
  const h=RE*heightKm/(RE+heightKm);let i=0;while(i<6&&h>BASE[i+1])i++;
  const dh=h-BASE[i],l=LAPSE[i],tm=TEMP[i]+l*dh;
  pressurePa=PRES[i]*(l===0?Math.exp(-G0*dh*1000/(R*TEMP[i])):Math.pow(TEMP[i]/tm,G0*1000/(R*l)));
  densityKgM3=pressurePa/(R*tm);
  // Small molecular-weight correction to kinetic T at the86km transition.
  temperatureK=tm*(1-.00042*Math.max(0,(heightKm-80)/6));
 }else{
  let i=0;while(i<UPPER.length-2&&heightKm>UPPER[i+1][0])i++;
  const a=UPPER[i],b=UPPER[i+1],t=(heightKm-a[0])/(b[0]-a[0]);
  temperatureK=a[1]+t*(b[1]-a[1]);pressurePa=Math.exp(Math.log(a[2])+t*Math.log(b[2]/a[2]));densityKgM3=Math.exp(Math.log(a[3])+t*Math.log(b[3]/a[3]));
 }
 out.heightKm=heightKm;out.temperatureK=temperatureK;out.pressurePa=pressurePa;out.densityKgM3=densityKgM3;
 return out;
}
