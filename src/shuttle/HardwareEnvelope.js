import {Vector3,Matrix4} from 'three';

/** Build-time sphere about the supplied BODY root. Include every real instance,
 * not just the shared geometry at its uninstanced origin. Not a collision shape
 * or a proof for later deformation; unsupported deforming/batched inputs refuse. */
export function measureHardwareEnvelope(root){
  if(!root?.isObject3D)throw new TypeError('A body hardware root is required');
  root.updateWorldMatrix(true,true);const inverse=new Matrix4().copy(root.matrixWorld).invert(),matrix=new Matrix4(),instance=new Matrix4(),relative=new Matrix4(),point=new Vector3();
  let radiusM=0,vertices=0,meshes=0,instances=0;
  root.traverse(mesh=>{
    const positions=mesh.geometry?.attributes.position;if(!positions)return;
    if(mesh.isSkinnedMesh||mesh.isBatchedMesh||mesh.morphTargetInfluences?.some(v=>v!==0))throw new Error('Static hardware envelope cannot qualify deforming or batched hardware');
    relative.multiplyMatrices(inverse,mesh.matrixWorld);meshes++;
    const count=mesh.isInstancedMesh?mesh.count:1;
    for(let j=0;j<count;j++){
      if(mesh.isInstancedMesh){mesh.getMatrixAt(j,instance);matrix.multiplyMatrices(relative,instance);instances++;}else matrix.copy(relative);
      if(!matrix.elements.every(Number.isFinite))throw new Error('Invalid hardware transform');
      for(let i=0;i<positions.count;i++){point.fromBufferAttribute(positions,i).applyMatrix4(matrix);if(!Number.isFinite(point.lengthSq()))throw new Error('Invalid hardware vertex');radiusM=Math.max(radiusM,point.length());vertices++;}
    }
  });
  if(!vertices||!(radiusM>0))throw new Error('Hardware envelope has no finite nonzero extent');
  return{radiusM,vertices,meshes,instances};
}
