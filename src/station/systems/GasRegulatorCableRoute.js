import * as T from 'three';
import {fanElectricalCableStart} from './FanBackplatePorts.js';

/** Starboard reverses local X. Reserve the lane next to the actual frame; the
 * final bay uses the half-pitch slot boundary verified against actual Core.
 * All such routes still require whole-hardware/Core verification and real joints. */
export function gasRegulatorCableRoute(g,localPort,target,back){
 if(g.userData.bay?.id!=='gas-distribution'||g.userData.bay.wall!=='stbd'||!Math.sign(localPort[0]))throw new Error('Regulator lane requires its actual starboard end bay');
 const sign=-Math.sign(localPort[0]),frames=bay=>{bay.updateMatrix();return bay.children.filter(m=>m.name==='Returned load frame upright').map(m=>{m.updateMatrix();m.geometry.computeBoundingBox();return m.geometry.boundingBox.clone().applyMatrix4(bay.matrix.clone().multiply(m.matrix));});},own=frames(g);
 if(own.length!==2)throw new Error('Regulator lane requires its complete frame');const edge=sign<0?Math.min(...own.map(b=>b.min.x)):Math.max(...own.map(b=>b.max.x)),neighbor=g.parent.children.find(b=>b.userData.bay?.wall==='stbd'&&b.userData.bay.i===g.userData.bay.i+sign);let lane,width=null,boundary=null,mode;
 if(neighbor){const adjacent=frames(neighbor);if(adjacent.length!==2)throw new Error('Regulator lane requires the adjacent complete frame');const other=sign<0?Math.max(...adjacent.map(b=>b.max.x)):Math.min(...adjacent.map(b=>b.min.x));width=sign*(other-edge);if(width/4-.010<.002)throw new Error('Regulator frame gap cannot retain its separate cable lane');lane=(edge+other)/2-sign*width/4;mode='neighbor-quarter-lane';}
 else{if(g.userData.bay.i!==11||sign!==1)throw new Error('Unrecognized regulator end boundary');const inboard=g.parent.children.find(b=>b.userData.bay?.wall==='stbd'&&b.userData.bay.i===10);if(!inboard)throw new Error('Regulator end requires its actual inboard frame pitch');inboard.updateMatrix();const center=new T.Vector3().setFromMatrixPosition(g.matrix).x,pitch=center-new T.Vector3().setFromMatrixPosition(inboard.matrix).x;boundary=center+pitch/2;width=boundary-edge;if(!(pitch>0&&width/2-.010>=.002))throw new Error('Regulator end slot cannot retain its cable envelope');lane=(edge+boundary)/2;mode='proposed-end-slot-gap';}
 const start=fanElectricalCableStart(g,localPort),front=target[2]-.05;(g.userData.gasRegulatorCableRoutes??=[]).push({localPort:[...localPort],worldSign:sign,frameEdgeX:edge,laneX:lane,neighborGapM:neighbor?width:null,endGapM:neighbor?null:width,endSlotBoundaryX:boundary,mode,electricalAndSupportQualified:false});
 return[start,[start[0],start[1],back],[lane,start[1],back],[lane,start[1],front],[lane,target[1],front],[target[0],target[1],front],[...target]];
}
