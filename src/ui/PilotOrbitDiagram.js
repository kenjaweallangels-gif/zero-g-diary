import {Vector3} from 'three';
import {OsculatingOrbitPath} from '../shuttle/OsculatingOrbitPath.js';
import {el,setText} from './dom.js';
const svgNode=(tag,attrs={})=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);return n;};

/** Cold-built SVG instruments; refreshed by the existing HUD only when its
 * details are open. No WebGL pass, texture, timer or separate simulation. */
export class PilotOrbitDiagram{
  constructor(parent){
    this.ship=new OsculatingOrbitPath();this.station=new OsculatingOrbitPath();this._options={mu:0,maxRadiusKm:0};this._normal=new Vector3();this._x=new Vector3();this._y=new Vector3();
    this.svg=svgNode('svg',{viewBox:'0 0 300 210',role:'img','aria-label':'Орбиты корабля и станции в плоскости орбиты корабля',class:'pilot-orbit-diagram'});
    this.earth=svgNode('circle',{cx:150,cy:105,r:0,class:'pilot-orbit-earth'});this.stationPath=svgNode('path',{class:'pilot-orbit-station'});this.shipPath=svgNode('path',{class:'pilot-orbit-ship'});this.stationMarker=svgNode('path',{d:'M0 -5 L5 0 L0 5 L-5 0 Z',class:'pilot-orbit-station-marker'});this.shipMarker=svgNode('circle',{r:4,class:'pilot-orbit-ship-marker'});
    this.svg.append(this.earth,this.stationPath,this.shipPath,this.stationMarker,this.shipMarker);this.caption=el('p','obs-hint');const legend=el('div','pilot-orbit-legend');legend.append(el('span','ship','● Корабль'),el('span','station','◆ Станция'));parent.append(this.svg,legend,this.caption);
  }
  _path(points,count,scale){let d='';const x=this._x,y=this._y;for(let i=0;i<count;i++){const k=i*3,px=150+scale*(points[k]*x.x+points[k+1]*x.y+points[k+2]*x.z),py=105-scale*(points[k]*y.x+points[k+1]*y.y+points[k+2]*y.z);d+=(i?'L':'M')+px.toFixed(2)+' '+py.toFixed(2);}return d;}
  clear(){this.svg.style.display='none';this.shipPath.setAttribute('d','');this.stationPath.setAttribute('d','');this.stationMarker.style.display='none';setText(this.caption,'Недостаточно данных для орбитальной схемы.');}
  update(model,s){
    if(!s.orbitValid){this.clear();return;}
    const r=model.shipPositionEciKm,v=model.shipVelocityEciKmS,n=this._normal.crossVectors(r,v).normalize(),x=this._x.set(-n.y,n.x,0);if(x.lengthSq()<1e-12)x.set(1,0,0).addScaledVector(n,-n.x);x.normalize();this._y.crossVectors(n,x).normalize();
    const options=this._options;options.mu=model.mu;options.maxRadiusKm=Math.max(4*model.earthRadiusKm,r.length()*1.5,s.stationValid?model.stationPositionEciKm.length()*1.5:0);
    const ship=this.ship.write(r,v,options);if(!ship.valid){this.clear();return;}const station=s.stationValid?this.station.write(model.stationPositionEciKm,model.stationVelocityEciKmS,options):null;
    let max=model.earthRadiusKm;for(let j=0;j<2;j++){const path=j===0?ship:station;if(path?.valid)for(let i=0;i<path.count;i++){const k=i*3,p=path.points;max=Math.max(max,Math.abs(p[k]*x.x+p[k+1]*x.y+p[k+2]*x.z),Math.abs(p[k]*this._y.x+p[k+1]*this._y.y+p[k+2]*this._y.z));}}
    const scale=90/max;this.svg.style.display='';this.earth.setAttribute('r',(model.earthRadiusKm*scale).toFixed(2));this.shipPath.setAttribute('d',this._path(ship.points,ship.count,scale));this.stationPath.setAttribute('d',station?.valid?this._path(station.points,station.count,scale):'');
    this.shipMarker.setAttribute('cx',(150+scale*r.dot(x)).toFixed(2));this.shipMarker.setAttribute('cy',(105-scale*r.dot(this._y)).toFixed(2));this.stationMarker.style.display=station?.valid?'':'none';if(station?.valid){const p=model.stationPositionEciKm;this.stationMarker.setAttribute('transform',`translate(${(150+scale*p.dot(x)).toFixed(2)} ${(105-scale*p.dot(this._y)).toFixed(2)})`);}
    setText(this.caption,'Вид на плоскость орбиты корабля. Земля в центре. '+(ship.clipped||station?.clipped?'Дальние участки обрезаны. ':'')+'Линии рассчитаны по текущим положению и скорости; тяга продолжает менять орбиту.');
  }
}
