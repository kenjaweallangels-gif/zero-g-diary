import { Vector3, Sphere } from 'three';

/** Physics/portal adapter: dynamic records remain in station metres, updated in place.
 * Free crew are admitted only while the bridge is captured and both hatches are open. */
export class GondolaInterior {
  constructor(interior, controller, cabin, vestibule) {
    this.controller=controller;this.cabin=cabin;
    const gate={};Object.defineProperties(gate,{isOpen:{get:()=>controller.canBoard},progress:{get:()=>controller.canBoard?1:0}});
    this.localVolumes=[cabin.volumes[0],{type:'cyl',a:new Vector3(0,-7.2,0),b:new Vector3(0,-1.55,0),r:.89,gate,passage:true}];
    const copy=s=>({...s,a:s.a?.clone(),b:s.b?.clone(),center:s.center?.clone(),quaternion:s.quaternion?.clone(),quat:s.quat?.clone(),qi:s.qi?.clone()});
    this.zone={id:'observatory-gondola',name:'Кормовая шаровая обсерватория',frame:'gondola',group:cabin.group,
      volumes:this.localVolumes.map(copy),solids:cabin.solids.map(copy),sphere:new Sphere(new Vector3(),7.5),
      up:new Vector3(0,1,0),portals:[],neighbours:[vestibule],lights:[],lampCount:cabin.lampRows.length,windows:[],carve:[],hasWindows:true,exposure:.7};
    this.portal={to:vestibule.id,zone:vestibule,center:new Vector3(),radius:.72,gate};this.zone.portals.push(this.portal);
    vestibule.neighbours.push(this.zone);vestibule.portals.push({to:this.zone.id,zone:this.zone,center:this.portal.center,radius:.72,gate});
    for(const z of [vestibule,this.zone]){delete z._vols_station;delete z._sol_station;}
    interior.dynamicZones??=[];interior.dynamicZones.push(this.zone);interior.byId.set(this.zone.id,this.zone);
    this.localRails=[-1,1].map(side=>({a:new Vector3(side*2.8,-1.2,-.3),b:new Vector3(side*2.8,-1.2,1.9),radius:.027}));
    this.rails=this.localRails.map(copy);interior.handrails??=[];interior.handrails.push(...this.rails);
    this._portalLocal=new Vector3(0,-5.0,0);this._centre=new Vector3();this.update();
  }
  update() {
    const c=this.controller,z=this.zone;
    for(let k=0;k<this.localVolumes.length;k++)this._transform(this.localVolumes[k],z.volumes[k]);
    for(let k=0;k<this.cabin.solids.length;k++)this._transform(this.cabin.solids[k],z.solids[k]);
    for(let k=0;k<this.localRails.length;k++)this._transform(this.localRails[k],this.rails[k]);
    c.pointToStation(this._portalLocal,this.portal.center);c.pointToStation(this._centre,z.sphere.center);
    z.up.set(0,1,0).applyQuaternion(c.quaternion);
  }
  _transform(source,dest) {
    const c=this.controller;
    if(source.a)c.pointToStation(source.a,dest.a);
    if(source.b)c.pointToStation(source.b,dest.b);
    if(source.center)c.pointToStation(source.center,dest.center);
    if(source.quaternion)dest.quaternion.copy(c.quaternion).multiply(source.quaternion);
    if(source.quat){dest.quat.copy(c.quaternion).multiply(source.quat);dest.qi.copy(dest.quat).invert();}
  }
}
