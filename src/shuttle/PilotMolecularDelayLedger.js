function add(a,c,i,v){const y=v-c[i],next=a[i]+y;c[i]=(next-a[i])-y;a[i]=next;}
function standardError(sum,square,n){return n>1?Math.sqrt(Math.max(0,(square-sum*sum/n)/(n*(n-1)))):null;}

/** Cold impulse ledger for one species at fixed temperatures/geometry.
 * Each path represents an equal share of a one-mole injection at t=0.
 * Translation is sampled jointly with flight time; internal energy may be its
 * conditional thermal mean. Wall energy is positive into the wall. Multiple
 * events in a path are correlated: wall-bin squares are accumulated per PATH,
 * not per collision. Reported standard errors are sampling estimates, not
 * tail bounds, confidence guarantees or physical qualification. */
export class PilotMolecularDelayLedger{
 #n=0;#active=false;#source=0;#current=0;#time=0;#sourceSum=0;#sourceCorrection=0;#sourceSquare=0;#counts;#terminal;#terminalC;#terminalSquare;#heat;#heatC;#positive;#positiveC;#negative;#negativeC;#heatSquare;#wallPathTotal;#wallTotalSquare;
 #pathHeat;#pathPositive;#pathNegative;#touched;#touchedCount=0;#seen;#pathLastEnergy;#pathHasEnergy;#inFlight;#inFlightC;#inFlightSquare;#inFlightCount;#censored=0;
 constructor({edgesS,surfaceIds}={}){
  if(!Array.isArray(edgesS)||edgesS.length<1||edgesS.length>256||edgesS.some((x,i)=>!Number.isFinite(x)||x<0||(i>0&&x<=edgesS[i-1]))||!Array.isArray(surfaceIds)||surfaceIds.some(x=>typeof x!=='string'||!x.trim())||new Set(surfaceIds).size!==surfaceIds.length||(edgesS.length+1)*surfaceIds.length>1e6)throw new RangeError('Explicit increasing finite delay edges and unique surfaces are required');
  const b=edgesS.length+1,cells=b*surfaceIds.length;
  this.#counts=new Float64Array(3*b);this.#terminal=new Float64Array(3*b);this.#terminalC=new Float64Array(3*b);this.#terminalSquare=new Float64Array(3*b);
  this.#wallPathTotal=new Float64Array(surfaceIds.length);this.#wallTotalSquare=new Float64Array(surfaceIds.length);this.#heat=new Float64Array(cells);this.#heatC=new Float64Array(cells);this.#positive=new Float64Array(cells);this.#positiveC=new Float64Array(cells);this.#negative=new Float64Array(cells);this.#negativeC=new Float64Array(cells);this.#heatSquare=new Float64Array(cells);
  this.#pathHeat=new Float64Array(cells);this.#pathPositive=new Float64Array(cells);this.#pathNegative=new Float64Array(cells);this.#seen=new Uint8Array(cells);this.#touched=new Uint32Array(cells);this.#pathLastEnergy=new Float64Array(b);this.#pathHasEnergy=new Uint8Array(b);
  this.#inFlight=new Float64Array(b);this.#inFlightC=new Float64Array(b);this.#inFlightSquare=new Float64Array(b);this.#inFlightCount=new Float64Array(b);
  Object.defineProperty(this,'config',{value:Object.freeze({model:'stationary-molecular-impulse-delay',edgesS:Object.freeze([...edgesS]),surfaceIds:Object.freeze([...surfaceIds]),binConvention:'upper-inclusive; final bin is unbounded overflow',energyModel:'sampled-translation-plus-conditional-internal-energy'}),enumerable:true});
 }
 #bin(time){let lo=0,hi=this.config.edgesS.length;while(lo<hi){const mid=(lo+hi)>>>1;if(time<=this.config.edgesS[mid])hi=mid;else lo=mid+1;}return lo;}
 begin(energy){if(this.#active||this.#n>=1e6||!Number.isFinite(energy)||energy<=0||energy>1e100)throw new RangeError('Invalid impulse source energy or unfinished path');this.#active=true;this.#source=this.#current=energy;this.#time=0;}
 wall(time,surface,nextEnergy){
  if(!this.#active||!Number.isFinite(time)||time<this.#time||!Number.isInteger(surface)||surface<0||surface>=this.config.surfaceIds.length||!Number.isFinite(nextEnergy)||nextEnergy<=0||nextEnergy>1e100)throw new RangeError('Invalid chronological wall exchange');
  const b=this.#bin(time),i=surface*(this.config.edgesS.length+1)+b,q=this.#current-nextEnergy;
  if(!this.#seen[i]){this.#seen[i]=1;this.#touched[this.#touchedCount++]=i;}
  this.#wallPathTotal[surface]+=q;this.#pathHeat[i]+=q;this.#pathPositive[i]+=Math.max(0,q);this.#pathNegative[i]+=Math.max(0,-q);this.#pathLastEnergy[b]=nextEnergy;this.#pathHasEnergy[b]=1;this.#current=nextEnergy;this.#time=time;
 }
 finish(time,terminal){
  if(!this.#active||!Number.isFinite(time)||time<this.#time||!Number.isInteger(terminal)||terminal<0||terminal>2)throw new RangeError('Invalid chronological terminal event');
  const bins=this.config.edgesS.length+1,bin=this.#bin(time),index=terminal*bins+bin,y=this.#source-this.#sourceCorrection,next=this.#sourceSum+y;this.#sourceCorrection=(next-this.#sourceSum)-y;this.#sourceSum=next;this.#sourceSquare+=this.#source*this.#source;this.#n++;this.#counts[index]++;add(this.#terminal,this.#terminalC,index,this.#current);this.#terminalSquare[index]+=this.#current*this.#current;if(terminal===2)this.#censored++;
  for(let k=0;k<this.#touchedCount;k++){const i=this.#touched[k],q=this.#pathHeat[i];add(this.#heat,this.#heatC,i,q);add(this.#positive,this.#positiveC,i,this.#pathPositive[i]);add(this.#negative,this.#negativeC,i,this.#pathNegative[i]);this.#heatSquare[i]+=q*q;this.#pathHeat[i]=this.#pathPositive[i]=this.#pathNegative[i]=this.#seen[i]=0;}this.#touchedCount=0;
  for(let j=0;j<this.#wallPathTotal.length;j++){this.#wallTotalSquare[j]+=this.#wallPathTotal[j]**2;this.#wallPathTotal[j]=0;}
  let current=this.#source;for(let b=0;b<bins;b++){if(this.#pathHasEnergy[b])current=this.#pathLastEnergy[b];const flying=terminal===2||bin>b,e=flying?current:0;add(this.#inFlight,this.#inFlightC,b,e);this.#inFlightSquare[b]+=e*e;if(flying)this.#inFlightCount[b]++;this.#pathHasEnergy[b]=0;}
  this.#active=false;
 }
 writeState(){
  if(this.#active)throw new Error('Cannot export an unfinished impulse path');
  const n=this.#n,bins=this.config.edgesS.length+1,mean=x=>n?x/n:null,se=(sum,sq)=>standardError(sum,sq,n),complete=n>0&&this.#censored===0;
  let wallTotal=0,positive=0,negative=0;const surfaces=this.config.surfaceIds.map((id,j)=>{const heat=[],heating=[],cooling=[],stderr=[];let total=0;for(let b=0;b<bins;b++){const i=j*bins+b;heat.push(mean(this.#heat[i]));heating.push(mean(this.#positive[i]));cooling.push(mean(this.#negative[i]));stderr.push(se(this.#heat[i],this.#heatSquare[i]));wallTotal+=this.#heat[i];total+=this.#heat[i];positive+=this.#positive[i];negative+=this.#negative[i];}return{id,totalHeatJPerInjectedMol:mean(total),totalHeatStandardErrorJPerInjectedMol:se(total,this.#wallTotalSquare[j]),heatJPerInjectedMol:heat,positiveHeatJPerInjectedMol:heating,negativeHeatMagnitudeJPerInjectedMol:cooling,heatStandardErrorJPerInjectedMol:stderr};});
  const terminalRows=['escaped','returned','censored'].map((name,t)=>{const counts=[],energy=[],stderr=[];let total=0,totalCount=0,totalSquare=0;for(let b=0;b<bins;b++){const i=t*bins+b;counts.push(this.#counts[i]);energy.push(mean(this.#terminal[i]));stderr.push(se(this.#terminal[i],this.#terminalSquare[i]));total+=this.#terminal[i];totalSquare+=this.#terminalSquare[i];totalCount+=this.#counts[i];}const tailCounts=[],tailEnergy=[],tailError=[];let tail=0,tailSquare=0,tailCount=0;for(let b=bins-1;b>0;b--){const i=t*bins+b;tail+=this.#terminal[i];tailSquare+=this.#terminalSquare[i];tailCount+=this.#counts[i];tailCounts.unshift(tailCount);tailEnergy.unshift(mean(tail));tailError.unshift(se(tail,tailSquare));}return{name,counts,energyJPerInjectedMol:energy,energyStandardErrorJPerInjectedMol:stderr,totalCount,totalEnergyJPerInjectedMol:mean(total),totalEnergyStandardErrorJPerInjectedMol:se(total,totalSquare),tailAfterEdge:{counts:tailCounts,energyJPerInjectedMol:tailEnergy,energyStandardErrorJPerInjectedMol:tailError}};});
  let emitted=0,wall=0;const checkpoints=complete?Array.from({length:bins},(_,b)=>{emitted+=this.#terminal[b]+this.#terminal[bins+b];for(let j=0;j<this.config.surfaceIds.length;j++)wall+=this.#heat[j*bins+b];return{throughS:b<this.config.edgesS.length?this.config.edgesS[b]:null,overflow:b===bins-1,inFlightMolesPerInjectedMol:this.#inFlightCount[b]/n,inFlightEnergyJPerInjectedMol:this.#inFlight[b]/n,inFlightEnergyStandardErrorJPerInjectedMol:se(this.#inFlight[b],this.#inFlightSquare[b]),energyResidualJPerInjectedMol:(this.#sourceSum-emitted-wall-this.#inFlight[b])/n};}):null;
  const terminalTotal=terminalRows.reduce((sum,r)=>sum+(r.totalEnergyJPerInjectedMol??0),0);
  return{config:this.config,samples:n,complete,pressureAuthority:false,stationarityQualified:false,sourceEnergyJPerInjectedMol:mean(this.#sourceSum),sourceEnergyStandardErrorJPerInjectedMol:se(this.#sourceSum,this.#sourceSquare),terminal:terminalRows,surfaces,checkpoints,wallHeatJPerInjectedMol:mean(wallTotal),positiveWallHeatJPerInjectedMol:mean(positive),negativeWallHeatMagnitudeJPerInjectedMol:mean(negative),energyResidualJPerInjectedMol:n?this.#sourceSum/n-terminalTotal-wallTotal/n:null,interpretation:'One-mole impulse at t=0 with equal path weights. Fixed thermal boundaries and sampled translation correlated with arrival time; internal modes are their conditional mean. Overflow preserves late events. Censored paths disable completed response checkpoints. Standard errors use whole-path contributions and are descriptive Monte Carlo estimates, not certified bounds.'};
 }
}
