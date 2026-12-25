import * as THREE from 'three';
import { MeshBVH, CENTER } from 'three-mesh-bvh';
import { LAYERS } from './constants.js';

/** Match the existing exterior fragment carve, including its strict boundary tests. Render metres. */
export function pointIsCarved(p, U) {
  if (!U) return false;
  const e=U.uCarveWorldToLocal?.value.elements;
  const px=e?e[0]*p.x+e[4]*p.y+e[8]*p.z+e[12]:p.x;
  const py=e?e[1]*p.x+e[5]*p.y+e[9]*p.z+e[13]:p.y;
  const pz=e?e[2]*p.x+e[6]*p.y+e[10]*p.z+e[14]:p.z;
  for (let i = 0; i < U.uCarveCount.value; i++) {
    const a = U.uCarveA.value[i], b = U.uCarveB.value[i], c = U.uCarveC.value[i];
    const x = px - a.x, y = py - a.y, z = pz - a.z;
    if (c.w > 5) {
      if (Math.abs(x*b.x+y*b.y+z*b.z) < a.w && Math.abs(x*c.x+y*c.y+z*c.z) < b.w &&
        Math.abs(x*(b.y*c.z-b.z*c.y)+y*(b.z*c.x-b.x*c.z)+z*(b.x*c.y-b.y*c.x)) < c.w-10) return true;
    } else if (c.w > 1.5) {
      const q = Math.hypot(y,z)-a.w;
      if (q*q+x*x < b.x*b.x) return true;
    } else {
      const ax=b.x-a.x, ay=b.y-a.y, az=b.z-a.z, l2=ax*ax+ay*ay+az*az;
      if (l2 < 1e-16) continue;
      const t=(x*ax+y*ay+z*az)/l2, r=a.w+(b.w-a.w)*t;
      if (t>0 && t<1 && (x-ax*t)**2+(y-ay*t)**2+(z-az*t)**2 < r*r) return true;
    }
  }
  return false;
}

/** Copy the public BVH traversal into allocation-free boolean-query arrays at load time.
 * This does not read the library's private packed-node layout or reorder rendering indices. */
function buildTree(geometry) {
  const bvh = new MeshBVH(geometry,{strategy:CENTER,indirect:true,maxDepth:40,targetLeafSize:12,verbose:false});
  const bounds=[],left=[],right=[],offset=[],count=[],parents=[],roots=[];
  const rootCount=MeshBVH.serialize(bvh,{cloneBuffers:false}).roots.length;
  for(let root=0;root<rootCount;root++) bvh.traverse((depth,leaf,box,start,n)=>{
    const index=left.length;
    for(let k=0;k<6;k++)bounds.push(box[k]);
    left.push(-1);right.push(-1);offset.push(leaf?start:0);count.push(leaf?n:0);
    if(depth===0)roots.push(index);
    else {const p=parents[depth-1];if(left[p]<0)left[p]=index;else right[p]=index;}
    parents[depth]=index;
  },root);
  return {bvh,bounds:new Float32Array(bounds),left:new Int32Array(left),right:new Int32Array(right),
    offset:new Uint32Array(offset),count:new Uint32Array(count),roots,position:geometry.attributes.position,index:geometry.index};
}

function opaqueMaterial(m) {return m && m.visible && !m.transparent && !m.alphaMap && !m.alphaTest && !m.userData.glass;}
function opaque(mesh) {
  if (!mesh.isMesh || mesh.isSkinnedMesh || !mesh.geometry?.attributes.position?.count || (mesh.geometry.index && !mesh.geometry.index.count) || mesh.layers.mask === (1<<LAYERS.FIRST_PERSON)) return false;
  const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
  return materials.some(opaqueMaterial);
}
function visible(object) {for(let o=object;o;o=o.parent)if(!o.visible)return false;return true;}

export class SurfaceRayOcclusion {
  constructor(root,carveUniforms=null) {
    this.root=root;this.carve=carveUniforms;this.records=[];
    this.ray=new THREE.Ray();this.localRay=new THREE.Ray();
    this.origin=new THREE.Vector3();this.hit=new THREE.Vector3();this.worldHit=new THREE.Vector3();
    this.a=new THREE.Vector3();this.b=new THREE.Vector3();this.c=new THREE.Vector3();this._instance=new THREE.Matrix4();
    this._stack=new Int32Array(128);this.lastObject=null;this.lastDistance=Infinity;
    this.queries=0;this.triangles=0;this.minDistance=.015;this.maxDistance=15000;
    const trees=new Map();
    root.updateWorldMatrix(true,true);
    root.traverse(mesh=>{
      if(!opaque(mesh))return;
      const geometry=mesh.geometry;
      if(!trees.has(geometry))trees.set(geometry,buildTree(geometry));
      if(!geometry.boundingBox)geometry.computeBoundingBox();
      const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
      const record={mesh,tree:trees.get(geometry),bounds:new THREE.Box3(),cached:new THREE.Matrix4(),dirty:true,
        version:-1,parts:[]};
      for(let i=0;i<(mesh.isInstancedMesh?mesh.count:1);i++)record.parts.push({matrix:new THREE.Matrix4(),inverse:new THREE.Matrix4(),bounds:new THREE.Box3()});
      this.records.push(record);
    });
    this.active=new Array(this.records.length);this.activeCount=0;
    this.geometryCount=trees.size;
  }
  prepare(camera) {
    this.root.updateWorldMatrix(true,true);camera.getWorldPosition(this.origin);
    this.minDistance=Math.max(.002,camera.near);this.maxDistance=Math.min(camera.far,15000);
    this.queries=0;this.triangles=0;this.activeCount=0;
    for(const record of this.records) {
      const mesh=record.mesh;
      if(!visible(mesh)||!mesh.layers.test(camera.layers))continue;
      const version=mesh.isInstancedMesh?mesh.instanceMatrix.version:0;
      if(record.dirty||!record.cached.equals(mesh.matrixWorld)||record.version!==version) {
        record.bounds.makeEmpty();
        for(let i=0;i<record.parts.length;i++) {
          const part=record.parts[i];
          if(mesh.isInstancedMesh){mesh.getMatrixAt(i,this._instance);part.matrix.multiplyMatrices(mesh.matrixWorld,this._instance);}
          else part.matrix.copy(mesh.matrixWorld);
          part.inverse.copy(part.matrix).invert();part.bounds.copy(mesh.geometry.boundingBox).applyMatrix4(part.matrix);record.bounds.union(part.bounds);
        }
        record.cached.copy(mesh.matrixWorld);record.version=version;record.dirty=false;
      }
      this.active[this.activeCount++]=record;
    }
  }
  /** point is in the same render-metre frame as the actual near camera. No per-query allocations. */
  occluded(point) {
    this.lastObject=null;this.lastDistance=Infinity;this.queries++;
    this.ray.origin.copy(this.origin);this.ray.direction.subVectors(point,this.origin);
    const distance=this.ray.direction.length();if(distance<1e-9)return false;
    this.ray.direction.multiplyScalar(1/distance);this._far=Math.min(this.maxDistance,distance-.001);
    for(let i=0;i<this.activeCount;i++) {
      const record=this.active[i];
      if(!record.bounds.containsPoint(this.origin)&&(!this.ray.intersectBox(record.bounds,this.hit)||this.hit.distanceTo(this.origin)>this._far))continue;
      for(const part of record.parts) {
        if(!part.bounds.containsPoint(this.origin)&&(!this.ray.intersectBox(part.bounds,this.hit)||this.hit.distanceTo(this.origin)>this._far))continue;
        this.localRay.copy(this.ray).applyMatrix4(part.inverse);
        if(this._intersects(record,part)){this.lastObject=record.mesh;return true;}
      }
    }
    return false;
  }
  _intersects(record,part) {
    const t=record.tree,ray=this.localRay,p=t.position,index=t.index;
    for(const root of t.roots) {
      let size=1;this._stack[0]=root;
      while(size) {
        const node=this._stack[--size],base=node*6,b=t.bounds;
        // Slabs explicitly handle zero components; 0 * Infinity would introduce NaN at box faces.
        let lo=0,hi=Infinity,ok=true;
        for(let axis=0;axis<3;axis++) {
          const o=ray.origin.getComponent(axis),d=ray.direction.getComponent(axis),min=b[base+axis],max=b[base+axis+3];
          if(Math.abs(d)<1e-15){if(o<min||o>max){ok=false;break;}}
          else {const aa=(min-o)/d,bb=(max-o)/d;lo=Math.max(lo,Math.min(aa,bb));hi=Math.min(hi,Math.max(aa,bb));if(hi<lo){ok=false;break;}}
        }
        if(!ok)continue;
        if(t.count[node]) {
          for(let j=t.offset[node],end=j+t.count[node];j<end;j++) {
            const face=t.bvh.resolveTriangleIndex(j)*3;
            const ia=index?index.getX(face):face,ib=index?index.getX(face+1):face+1,ic=index?index.getX(face+2):face+2;
            this.a.fromBufferAttribute(p,ia);this.b.fromBufferAttribute(p,ib);this.c.fromBufferAttribute(p,ic);this.triangles++;
            const geometry=record.mesh.geometry,draw=geometry.drawRange;
            if(face<draw.start||face+2>=draw.start+draw.count)continue;
            const material=record.mesh.material;
            if(Array.isArray(material)) {
              // Mixed glass/opaque geometries retain their opaque groups; side matches Mesh.raycast.
              for(const group of geometry.groups)if(face>=group.start&&face+2<group.start+group.count&&this._triangleHit(part,material[group.materialIndex]))return true;
            }else if(this._triangleHit(part,material))return true;
          }
        } else {this._stack[size++]=t.left[node];this._stack[size++]=t.right[node];}
      }
    }
    return false;
  }
  _triangleHit(part,material) {
    if(!opaqueMaterial(material))return false;
    const ray=this.localRay;
    const hit=material.side===THREE.BackSide?ray.intersectTriangle(this.c,this.b,this.a,true,this.hit):
      ray.intersectTriangle(this.a,this.b,this.c,material.side!==THREE.DoubleSide,this.hit);
    if(!hit)return false;
    this.worldHit.copy(this.hit).applyMatrix4(part.matrix);
    const distance=this.worldHit.distanceTo(this.origin);
    if(distance<this.minDistance||distance>this._far||(material.userData.carved&&pointIsCarved(this.worldHit,this.carve)))return false;
    this.lastDistance=distance;return true;
  }
}
