// Physical thermal data are separate from rendering materials and from an
// authored assignment of an alloy to a fictional component. No strength,
// weld condition, coating, expansion or gas accommodation is inferred here.
const CP=Object.freeze([46.6467,-314.292,866.662,-1298.3,1162.27,-637.795,210.351,-38.3094,2.96344]);
const X=Object.freeze([.019855071751231884,.10166676129318664,.2372337950418355,.4082826787521751,.5917173212478248,.7627662049581645,.8983332387068134,.9801449282487681]);
const W=Object.freeze([.05061426814518813,.11119051722668724,.15685332293894365,.18134189168918088,.18134189168918088,.15685332293894365,.11119051722668724,.05061426814518813]);
export const PILOT_THERMAL_MATERIALS=Object.freeze({
 'al6061-t6':Object.freeze({id:'al6061-t6',name:'Aluminum 6061-T6 (UNS A96061)',densityKgM3:2707,minimumTemperatureK:4,maximumTemperatureK:300,specificHeatFitRelativeError:.05,specificHeatCoefficients:CP,
  specificHeatSource:'https://trc.nist.gov/cryogenics/materials/6061%20Aluminum/6061_T6Aluminum_rev.htm',
  densitySource:'https://ntrs.nasa.gov/api/citations/20190027721/downloads/20190027721.pdf',densitySourceLocation:'NASA/TP-2019-220300, Table C-4, printed page C-6 (PDF page96)',
  scope:'NIST Cp fit on4..300K with stated5% fit error; NASA DAS tabulated density. Fixed reference geometry/density; no thermal expansion or mechanical work. No property extrapolation.'})
});
export function pilotThermalMaterial(id){if(typeof id!=='string'||!Object.hasOwn(PILOT_THERMAL_MATERIALS,id))throw new RangeError('Explicit supported physical thermal material is required');return PILOT_THERMAL_MATERIALS[id];}
function temperatureOK(m,t){if(!Number.isFinite(t)||t<m.minimumTemperatureK||t>m.maximumTemperatureK)throw new RangeError('Temperature outside the material data range');}
function heatCapacity(m,t){const x=Math.log10(t),a=m.specificHeatCoefficients;let y=a[a.length-1];for(let i=a.length-2;i>=0;i--)y=y*x+a[i];return 10**y;}
export function pilotSpecificHeat(materialId,temperatureK){const m=pilotThermalMaterial(materialId);temperatureOK(m,temperatureK);return heatCapacity(m,temperatureK);}
/** Cold specific enthalpy difference, J/kg, from the temperature-dependent Cp.
 * This is a solid sensible-heat approximation, not gas internal energy. Log-T
 * quadrature resolves the cold end; log1p retains small temperature changes. */
export function pilotSpecificHeatIntegral(materialId,fromK,toK){
 const m=pilotThermalMaterial(materialId);temperatureOK(m,fromK);temperatureOK(m,toK);if(fromK===toK)return 0;
 const span=Math.log1p((toK-fromK)/fromK),cells=Math.ceil(Math.abs(span)/.125),h=span/cells;let sum=0,correction=0;
 for(let i=0;i<cells;i++){let cell=0;for(let j=0;j<8;j++){const t=fromK*Math.exp((i+X[j])*h);cell+=W[j]*heatCapacity(m,t)*t*h;}const y=cell-correction,next=sum+y;correction=(next-sum)-y;sum=next;}return sum;
}
/** Cold monotone inversion. Refuse energy outside the published Cp interval;
 * never clamp into a fictitious thermal capacity beyond the data range. */
export function pilotTemperatureAfterHeat(materialId,referenceK,specificHeatJkg){
 const m=pilotThermalMaterial(materialId);temperatureOK(m,referenceK);if(!Number.isFinite(specificHeatJkg))throw new RangeError('Finite specific heat transfer is required');if(specificHeatJkg===0)return referenceK;
 const minimum=pilotSpecificHeatIntegral(materialId,referenceK,m.minimumTemperatureK),maximum=pilotSpecificHeatIntegral(materialId,referenceK,m.maximumTemperatureK);
 if(specificHeatJkg<minimum||specificHeatJkg>maximum)throw new RangeError('Heat transfer leaves the material data range');
 if(specificHeatJkg===minimum)return m.minimumTemperatureK;if(specificHeatJkg===maximum)return m.maximumTemperatureK;
 let lo=m.minimumTemperatureK,hi=m.maximumTemperatureK;for(let i=0;i<48;i++){const mid=(lo+hi)/2;if(pilotSpecificHeatIntegral(materialId,referenceK,mid)<specificHeatJkg)lo=mid;else hi=mid;}return(lo+hi)/2;
}
