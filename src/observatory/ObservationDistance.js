export const AU_KM=149597870.7, LIGHT_YEAR_KM=9460730472580.8, PARSEC_KM=AU_KM*648000/Math.PI;
const integer=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:0});
const decimal=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1});
const precise=new Intl.NumberFormat('ru-RU',{maximumSignificantDigits:3});

/** Display physical catalogue/ephemeris ranges only; a finite sky-proxy radius is never a distance. */
export function formatObservationDistance(km,approximate=false){
 if(km===null||!Number.isFinite(km)||km<0)return 'расстояние не определено';
 const prefix=approximate?'≈ ':'';
 if(km>=LIGHT_YEAR_KM*.1){
  const ly=km/LIGHT_YEAR_KM;
  return prefix+(ly>=1e9?precise.format(ly/1e9)+' млрд':ly>=1e6?precise.format(ly/1e6)+' млн':ly>=1e4?precise.format(ly/1e3)+' тыс.':precise.format(ly))+' св. лет';
 }
 if(km>=1e7)return prefix+precise.format(km/AU_KM)+' а.е.';
 if(km<1)return prefix+integer.format(km*1000)+' м';
 return prefix+(km<1000?decimal:integer).format(km)+' км';
}
