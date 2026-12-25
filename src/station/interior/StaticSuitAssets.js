import {Box3,Group,LOD,MeshBasicMaterial,Quaternion,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {INTERIOR_LAYER} from './Materials.js';

export const STATIC_SUIT_LEVELS=Object.freeze([
  Object.freeze({file:'Astronaut_LOD0.glb',distanceM:0}),
  Object.freeze({file:'Astronaut_LOD1.glb',distanceM:12}),
  Object.freeze({file:'Astronaut_LOD2.glb',distanceM:30}),
]);

// Measured visible union after the authored scene transforms in all three
// supplied GLBs (hashes: art-source/suits/ev07/SOURCE.json). The stand exclusion
// must not become smaller when a quality preset loads only LOD2.
export const STATIC_SUIT_COLLIDER_BOUNDS=Object.freeze({
  minM:Object.freeze([-.4372259844213346,-.00003943096089642495,-.4143675988652592]),
  maxM:Object.freeze([.4372356406230981,1.8013924360275269,.3551365605675715]),
});

/** The supplied EVA-07 is static: geometry/textures are shared by four mounts,
 * while each room owns its lighting materials. Player rig/arms are independent. */
export class StaticSuitAssets {
  constructor(ctx,materials){this.ctx=ctx;this.materials=materials;this.levels=[];this.instances=[];this.bounds=new Box3(new Vector3(...STATIC_SUIT_COLLIDER_BOUNDS.minM),new Vector3(...STATIC_SUIT_COLLIDER_BOUNDS.maxM));this.loadedBounds=new Box3();this._sets=new Map();this._geometries=new Set();this._sourceMaterials=new Set();this._textures=new Set();this.disposed=false;}
  async load(){
    const loader=new GLTFLoader(),levels=this.ctx.quality?.lite?STATIC_SUIT_LEVELS.slice(2):STATIC_SUIT_LEVELS;
    try{for(const spec of levels){
      const file=this.ctx.assetUrl?.(`models/suits/ev07/${spec.file}`)||`models/suits/ev07/${spec.file}`,gltf=await loader.loadAsync(file),scene=gltf.scene;
      scene.traverse(o=>{if(!o.isMesh)return;this._geometries.add(o.geometry);for(const mat of [].concat(o.material)){this._sourceMaterials.add(mat);for(const value of Object.values(mat))if(value?.isTexture)this._textures.add(value);}});
      if(gltf.animations.length||!scene.getObjectByName('Suit_Outer')||!scene.getObjectByName('Suit_Interior')||!scene.getObjectByName('Exterior_Hardware'))throw new Error(`Invalid static EVA-07 asset: ${spec.file}`);
      scene.getObjectByName('Suit_Interior').visible=false;scene.updateMatrixWorld(true);
      const bounds=new Box3();let triangles=0;
      scene.traverseVisible(o=>{if(!o.isMesh)return;o.geometry.computeBoundingBox();bounds.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;});
      const size=bounds.getSize(new Vector3());
      if(!Number.isFinite(size.length())||size.y<1.79||size.y>1.82||size.x>1||size.z>1)throw new Error(`EVA-07 metre-scale validation failed: ${spec.file}`);
      if(!this.bounds.clone().expandByScalar(1e-7).containsBox(bounds))throw new Error(`EVA-07 geometry exceeds its common stand bounds: ${spec.file}`);
      this.loadedBounds.union(bounds);this.levels.push({spec,scene,bounds,triangles,file});
    }
    }catch(error){this.dispose();throw error;}
    return this;
  }
  _material(source,set){
    let cache=this._sets.get(set);if(!cache)this._sets.set(set,cache=new Map());if(cache.has(source))return cache.get(source);
    const material=this.ctx.quality?.lite?new MeshBasicMaterial({name:source.name,color:source.color,map:source.map,alphaMap:source.alphaMap,opacity:source.opacity,transparent:source.transparent,side:source.side}):source.clone();
    material.name=`static:EVA-07:${source.name}`;material.userData.interior=true;
    this.materials.bindAssemblyMaterial(material,set);cache.set(source,material);return material;
  }
  create(record,set){
    if(this.disposed||!this.levels.length)throw new Error('Static EVA-07 assets are unavailable');
    const group=new Group();group.name=`suit:${record.name}`;record.matrix.decompose(group.position,group.quaternion,group.scale);group.updateMatrix();group.matrixAutoUpdate=false;group.userData.staticSuitAsset='EVA-07';
    const lod=new LOD();lod.name='EVA-07:LOD';group.add(lod);
    for(const level of this.levels){
      const model=level.scene.clone(true);model.name=`EVA-07:${level.spec.file}`;
      model.traverse(o=>{o.layers.set(INTERIOR_LAYER);if(!o.isMesh)return;o.material=Array.isArray(o.material)?o.material.map(m=>this._material(m,set)):this._material(o.material,set);o.castShadow=false;o.receiveShadow=false;o.userData.noBatch=true;});
      lod.addLevel(model,this.levels.length===1?0:level.spec.distanceM,.1);
    }
    const center=this.bounds.getCenter(new Vector3()).applyMatrix4(record.matrix),halfSize=this.bounds.getSize(new Vector3()).multiplyScalar(.5).addScalar(.002),quaternion=new Quaternion().setFromRotationMatrix(record.matrix);
    // Keep a conservative stand exclusion even while the suit is worn, as the
    // previous mount did. Do not reuse the narrower legacy Orlan proxy.
    const collider={type:'box',name:`suit:EVA-07:${record.side}`,center,halfSize,quaternion};
    const result={group,lod,side:record.side,name:record.name,position:record.position,collider,asset:'EVA-07',bounds:this.bounds.clone()};this.instances.push(result);return result;
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;
    for(const instance of this.instances)instance.group.removeFromParent();
    for(const cache of this._sets.values())for(const material of cache.values())material.dispose();
    for(const material of this._sourceMaterials)material.dispose();for(const geometry of this._geometries)geometry.dispose();for(const texture of this._textures){texture.dispose();texture.source?.data?.close?.();}
    this.instances.length=0;this.levels.length=0;this._sets.clear();this._geometries.clear();this._sourceMaterials.clear();this._textures.clear();
  }
}
