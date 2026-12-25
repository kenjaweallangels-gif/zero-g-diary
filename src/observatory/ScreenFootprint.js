import * as THREE from 'three';

/** Project the real planar display, including foreshortening and layer/frustum visibility.
 * No occlusion claim: a partially near-clipped screen is conservatively oversampled. */
export class ScreenFootprint {
  constructor(mesh){
    this.mesh=mesh;const geometry=mesh.geometry;if(!geometry.boundingBox)geometry.computeBoundingBox();
    const box=geometry.boundingBox;this.bounds=new THREE.Vector4(box.min.x,box.min.y,box.max.x,box.max.y);
    this.localZ=(box.min.z+box.max.z)*.5;this.aspect=(box.max.x-box.min.x)/(box.max.y-box.min.y);
    this.matrix=new THREE.Matrix4();this.clip=new THREE.Vector4();this.xy=new Float64Array(8);this.pixels=0;
  }
  measure(camera,width,height){
    this.pixels=0;const mesh=this.mesh;if(!camera.layers.test(mesh.layers))return 0;
    for(let node=mesh;node;node=node.parent)if(!node.visible)return 0;
    camera.updateMatrixWorld();mesh.updateWorldMatrix(true,false);
    this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    const b=this.bounds,xy=this.xy;let front=0,minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
    for(let i=0;i<4;i++){
      this.clip.set(i===0||i===3?b.x:b.z,i<2?b.y:b.w,this.localZ,1).applyMatrix4(this.matrix);
      if(this.clip.w<=0)continue;front++;
      const x=this.clip.x/this.clip.w,y=this.clip.y/this.clip.w,z=this.clip.z/this.clip.w;xy[i*2]=x*width*.5;xy[i*2+1]=y*height*.5;
      minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);
    }
    if(!front)return 0;
    if(front<4){this.pixels=width;return this.pixels;}
    if(minX>1||maxX<-1||minY>1||maxY<-1||minZ>1||maxZ<-1)return 0;
    if(mesh.material.side===THREE.FrontSide&&(xy[2]-xy[0])*(xy[5]-xy[1])-(xy[3]-xy[1])*(xy[4]-xy[0])<=0)return 0;
    const horizontal=Math.max(Math.hypot(xy[2]-xy[0],xy[3]-xy[1]),Math.hypot(xy[4]-xy[6],xy[5]-xy[7]));
    const vertical=Math.max(Math.hypot(xy[6]-xy[0],xy[7]-xy[1]),Math.hypot(xy[4]-xy[2],xy[5]-xy[3]));
    this.pixels=Math.max(horizontal,vertical*this.aspect);return this.pixels;
  }
}
