import * as T from 'three';
import {SurfaceGrid} from './SurfaceGrid.js';
import {groundFragment} from './shaders/EarthShaders.js';
import {projectGroundFragment,SURFACE_VERTEX} from './shaders/GroundProjection.js';
import {EARTH_RADIUS_KM as R} from '../core/constants.js';

/** One resident, offline real DEM sector. Its floating render origin does not own physics time/state. */
export class EarthSurface {
  constructor(ctx,earth){
    this.ctx=ctx;this.earth=earth;this.grid=null;this.mesh=null;this.ready=false;
    this._inverse=new T.Quaternion();this._rotation=new T.Quaternion();this._point=new T.Vector3();this._sample={};
    this._sweepPoint=new T.Vector3();this._sweepDelta=new T.Vector3();
  }
  async load(){
    const base='data/earth/ascension-v1/',fetchOk=async p=>{const r=await fetch(this.ctx.assetUrl(base+p));if(!r.ok)throw new Error('Earth sector HTTP '+r.status);return r;};
    const manifest=await(await fetchOk('manifest.json')).json();
    const bytes=await(await fetchOk(manifest.heightFile)).arrayBuffer();
    if(bytes.byteLength!==385*385*4)throw new RangeError('Earth sector byte count');
    const grid=new SurfaceGrid(manifest,new Float32Array(bytes));
    const day=await new T.TextureLoader().loadAsync(this.ctx.assetUrl(manifest.dayTile));day.colorSpace=T.SRGBColorSpace;day.anisotropy=Math.min(8,this.ctx.renderer.capabilities.getMaxAnisotropy());this.day=day;
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(grid.positions,3));geo.setAttribute('uv',new T.BufferAttribute(grid.uv,2));geo.setAttribute('surfaceHeight',new T.BufferAttribute(grid.heights,1));geo.setIndex(new T.BufferAttribute(grid.indices,1));geo.computeVertexNormals();geo.computeBoundingSphere();
    const [west,east,south,north]=manifest.dayTileBoundsDeg;
    const material=new T.ShaderMaterial({name:'EarthSurfaceSector',defines:{...this.earth.groundMaterial.defines},uniforms:{...this.earth.groundMaterial.uniforms,uSurfaceAnchor:{value:grid.anchor},tSurfaceDay:{value:day},uSurfaceDayBounds:{value:new T.Vector4((west+180)/360,(south+90)/180,(east-west)/360,(north-south)/180)},uNormalStrength:{value:0},uRelief:{value:new T.Vector3(0,0,0)}},vertexShader:SURFACE_VERTEX,fragmentShader:projectGroundFragment(groundFragment(this.earth.lite),'sector'),toneMapped:false});
    material.onBeforeRender=this.earth.updateAtmosphereRay;
    this.grid=grid;this.mesh=new T.Mesh(geo,material);this.mesh.name='Ascension real DEM and MSL sea';this.earth.group.add(this.mesh);
    const m=manifest;this.earth.groundMaterial.uniforms.uSurfaceBounds.value.set((m.longitudeDeg[0]+180)/360,(m.latitudeDeg[0]+90)/180,(m.longitudeDeg[1]-m.longitudeDeg[0])/360,(m.latitudeDeg[1]-m.latitudeDeg[0])/180);
    this.ready=true;this.earth.groundMaterial.uniforms.uSurfaceActive.value=1;this.update();
  }
  update(){if(!this.ready)return;const o=this.ctx.orbit;this.mesh.quaternion.copy(o.earthQuat);this.mesh.position.copy(this.grid.anchor).applyQuaternion(o.earthQuat).add(o.earthCenterFar);}
  objectToEci(out){const o=this.ctx.orbit;return out.copy(o.skyQuat).invert().multiply(o.earthQuat);}
  readEci(position,out){
    if(!this.ready){out.ready=false;out.radiusKm=NaN;out.edgeKm=0;return out;}
    this.objectToEci(this._rotation);this._inverse.copy(this._rotation).invert();this._point.copy(position).applyQuaternion(this._inverse);
    return this.grid.sampleDirection(this._point,out);
  }
  minimumCameraRadiusEci(position){
    const s=this.readEci(position,this._sample);if(!s.ready)return R+1;
    // Reserve a smooth2km perimeter for the unprepared outside world; only the prepared
    // interior permits a2m eye clearance. This is a camera safety policy, not terrain height.
    const t=Math.max(0,Math.min(1,s.edgeKm/2)),reserve=1-t*t*(3-2*t);
    return Math.max(s.radiusKm+.002,R+reserve);
  }
  /** Conservative advancement against the same radial surface/safety perimeter.
   * A finite iteration budget stops at the last certified point, never at a far endpoint.
   * This constrains a CAMERA; it supplies no spacecraft contact force or landing claim. */
  constrainCameraSegmentEci(start,end){
    const delta=this._sweepDelta.copy(end).sub(start),length=delta.length();if(length<1e-12)return false;
    const closest=Math.max(0,Math.min(1,-start.dot(delta)/(length*length)));
    if(this._sweepPoint.copy(start).addScaledVector(delta,closest).length()>R+1.01)return false;
    const bound=4+2*(this.grid?.maxSlope||0);let t=0;
    for(let k=0;k<128;k++){
      const point=this._sweepPoint.copy(start).addScaledVector(delta,t),clear=point.length()-this.minimumCameraRadiusEci(point);
      if(clear<5e-7){end.copy(point);return true;}
      const safe=clear/(bound*length);
      if(t+safe>=1)return false;
      if(!(t+safe>t)){end.copy(point);return true;}t+=safe;
    }
    end.copy(start).addScaledVector(delta,t);return true;
  }
  dispose(){this.day?.dispose();}
}
