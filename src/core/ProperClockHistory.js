/** Bounded history of QUALIFIED proper-time integrals on one coordinate chart.
 * This is bookkeeping, not a trajectory/metric or network-authority solver.
 * Positive deficit = integral(dt-dTau). Store it separately with compensated
 * summation, retaining tiny orbital clock differences beside long elapsed time.
 * Only explicitly constant-rate segments permit interior interpolation. */
export class ProperClockHistory{
  constructor({coordinateOriginS=0,frameId,capacity=1024}={}){
    if(!Number.isFinite(coordinateOriginS)||typeof frameId!=='string'||!frameId||!Number.isInteger(capacity)||capacity<1||capacity>1e6)throw new RangeError('Invalid proper-clock history');
    Object.defineProperty(this,'frameId',{value:frameId,enumerable:true});Object.defineProperty(this,'coordinateOriginS',{value:coordinateOriginS,enumerable:true});
    this._coordinateTimeS=coordinateOriginS;this._deficitS=0;this._compensation=0;this._capacity=capacity;this._head=0;this._count=0;
    this._start=new Float64Array(capacity);this._end=new Float64Array(capacity);this._startDeficit=new Float64Array(capacity);this._endDeficit=new Float64Array(capacity);this._rate=new Float64Array(capacity);
    this.result={status:'uninitialised',coordinateTimeS:NaN,properElapsedS:NaN,deficitS:NaN};
  }
  get coordinateTimeS(){return this._coordinateTimeS;}
  get deficitS(){return this._deficitS;}
  /** Deficit must come from an accepted physics step in THIS frame. No inference
   * from endpoint speed or ordinary elapsed coordinate time is made here. */
  appendIntegral(endCoordinateS,integratedDeficitS){return this._append(endCoordinateS,integratedDeficitS,null);}
  appendConstant(endCoordinateS,deficitRate){
    if(!Number.isFinite(deficitRate)||deficitRate<0||deficitRate>=1)throw new RangeError('Invalid timelike constant clock rate');
    return this._append(endCoordinateS,(endCoordinateS-this.coordinateTimeS)*deficitRate,deficitRate);
  }
  _append(endCoordinateS,integratedDeficitS,constantRate){
    const dt=endCoordinateS-this.coordinateTimeS;
    if(!Number.isFinite(endCoordinateS)||!Number.isFinite(dt)||dt<=0||!Number.isFinite(integratedDeficitS)||integratedDeficitS<0||integratedDeficitS>=dt)throw new RangeError('Invalid or nonforward proper-clock interval');
    const y=integratedDeficitS-this._compensation,next=this.deficitS+y,compensation=(next-this.deficitS)-y;
    if(!Number.isFinite(next))throw new RangeError('Proper-clock arithmetic overflow');
    const index=(this._head+this._count)%this._capacity;
    this._start[index]=this.coordinateTimeS;this._end[index]=endCoordinateS;this._startDeficit[index]=this.deficitS;this._endDeficit[index]=next;this._rate[index]=constantRate??NaN;
    if(this._count===this._capacity)this._head=(this._head+1)%this._capacity;else this._count++;
    this._coordinateTimeS=endCoordinateS;this._deficitS=next;this._compensation=compensation;return this;
  }
  readAt(t){
    const r=this.result;r.coordinateTimeS=t;r.properElapsedS=r.deficitS=NaN;r.status='invalid';if(!Number.isFinite(t))return r;
    if(t>this.coordinateTimeS){r.status='future';return r;}
    const oldest=this._count?this._start[this._head]:this.coordinateOriginS;
    if(t<oldest){r.status='expired';return r;}
    if(!this._count){r.status='boundary';r.deficitS=0;r.properElapsedS=0;return r;}
    let lo=0,hi=this._count-1;
    while(lo<hi){const mid=(lo+hi)>>1,index=(this._head+mid)%this._capacity;if(this._end[index]<t)lo=mid+1;else hi=mid;}
    const i=(this._head+lo)%this._capacity;
    if(t===this._start[i]){r.status='boundary';r.deficitS=this._startDeficit[i];}
    else if(t===this._end[i]){r.status='boundary';r.deficitS=this._endDeficit[i];}
    else if(Number.isFinite(this._rate[i])){r.status='constant';r.deficitS=this._startDeficit[i]+this._rate[i]*(t-this._start[i]);}
    else{r.status='unresolved';return r;}
    r.properElapsedS=t-this.coordinateOriginS-r.deficitS;return r;
  }
}
