import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {portedPlate} from './PortedPlate.js';

export const OVERHEAD_AIR_Y=-7.0,RETURN_OXYGEN_OFFSET=.092;
export const RETURN_OXYGEN_PORT=Object.freeze({x:-RETURN_OXYGEN_OFFSET,y:0,r:.015,noDefaultCollar:true});

/** Only the two actual tap bays replace a retained wall with closed bored material. */
export function overheadAirTapGeometry(bay,slot,side){
 if(!((slot===4&&side===-1)||(slot===0&&side===1)))return null;
 bay.updateMatrix();const local=new T.Vector3(bay.position.x,OVERHEAD_AIR_Y,side*.18).applyMatrix4(bay.matrix.clone().invert()),geometry=portedPlate(1.05,.25,.012,[{x:local.x,y:local.z+.22,r:.0465}],{radius:0});geometry.rotateX(Math.PI/2);
 geometry.userData.overheadAirTap={slot,side,stationCentreM:[bay.position.x,OVERHEAD_AIR_Y,side*.18],radiusM:.0465};return geometry;
}

/** Independent face normals retain thin annular material without smoothing opposing faces. */
function annulus(inner,outer,length){
 const Lathe=T.ExactLatheGeometry||T.LatheGeometry,h=length/2,p=[[inner,-h],[outer,-h],[outer,h],[inner,h],[inner,-h]],parts=[];
 for(let i=0;i<4;i++){const geometry=new Lathe(p.slice(i,i+2).map(p=>new T.Vector2(...p)),32);geometry.normalizeNormals();parts.push(geometry);}
 const geometry=mergeGeometries(parts);for(const part of parts)part.dispose();geometry.userData.oxygenReturnSupport={innerRadiusM:inner,outerRadiusM:outer,lengthM:length,forceAndSealQualified:false};return geometry;
}

/** Proposed clearance sleeve/face bearings; no embedded collar material. Actual
 * preload, retention, sealing, manufacturing/material/pressure remain unqualified. */
export function buildOxygenReturnSupport(B,bay){
 const plate=bay.userData.backplate;if(!plate)throw new Error('Oxygen inlet support requires its actual backplate');plate.updateMatrix();plate.geometry.computeBoundingBox();const bounds=plate.geometry.boundingBox.clone().applyMatrix4(plate.matrix),front=bounds.max.z,rear=bounds.min.z;
 for(const[outer,length,z,name]of[[.0149,front-rear,(front+rear)/2,'Oxygen injection bored support sleeve'],[.024,.002,front+.001,'Oxygen injection front bearing washer'],[.024,.002,rear-.001,'Oxygen injection rear bearing washer']]){
  const m=B.mesh(bay,annulus(.0105,outer,length),B.mats.dark,name);m.position.set(RETURN_OXYGEN_PORT.x,RETURN_OXYGEN_PORT.y,z);m.rotation.x=Math.PI/2;
 }
}

/** Closed oval service passage around the full oblique duct envelope through a
 * finite corner sheet. This is aisle closeout material, not the pressure hull. */
export function serviceAirBevelPassageGeometry(zoneMatrix,panelMatrix,width,height,depth,side){
 const x=side<0?25.425:21.225,world=zoneMatrix.clone().multiply(panelMatrix),inverse=world.clone().invert(),origin=new T.Vector3(x,OVERHEAD_AIR_Y,0).applyMatrix4(inverse),axis=new T.Vector3(0,0,1).transformDirection(inverse);
 if(Math.abs(axis.z)<1e-8)throw new Error('Air passage axis is parallel to its corner panel');
 const centre=origin.clone().addScaledVector(axis,-origin.z/axis.z),radius=.047,slope=new T.Vector2(axis.x/axis.z,axis.y/axis.z),shift=depth*.5*slope.length(),major=slope.length()>1e-8?slope.normalize():new T.Vector2(0,1),minor=new T.Vector2(major.y,-major.x),longRadius=radius/Math.abs(axis.z),outline=[];
 if(Math.abs(centre.x)>width/2+radius)return null;
 for(const half of[0,1])for(let i=0;i<=32;i++){const angle=(half+i/32)*Math.PI,p=new T.Vector2(centre.x,centre.y).addScaledVector(minor,radius*Math.cos(angle)).addScaledVector(major,longRadius*Math.sin(angle)+(half===0?shift:-shift));if(!outline.length||p.distanceToSquared(outline.at(-1))>1e-20)outline.push(p);}
 if(outline[0].distanceToSquared(outline.at(-1))<1e-20)outline.pop();
 if(outline.some(p=>Math.abs(p.x)>=width/2-.001||Math.abs(p.y)>=height/2-.001))throw new Error('Air passage needs retained corner-panel edges');
 const shape=new T.Shape();shape.moveTo(-width/2,-height/2);shape.lineTo(width/2,-height/2);shape.lineTo(width/2,height/2);shape.lineTo(-width/2,height/2);shape.closePath();const hole=new T.Path(outline.slice().reverse());hole.closePath();shape.holes.push(hole);
 const geometry=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,steps:1});geometry.translate(0,0,-depth/2);geometry.userData.serviceAirPassage={side,stationAxisX:x,stationAxisY:OVERHEAD_AIR_Y,pipeRadiusM:.045,envelopeRadiusM:radius,centreM:centre.toArray(),axis:axis.toArray(),depthM:depth,outlineM:outline.map(p=>p.toArray()),lampShiftM:.4,forceAndSealQualified:false};return geometry;
}
