import {Group,Mesh,BoxGeometry,BufferAttribute,MeshBasicMaterial,Matrix4,Vector3,PropertyBinding,
  InterpolateDiscrete,InterpolateLinear,Material} from 'three';

const proofs=new WeakMap(),POSE_EPS=1e-7,SCALE_EPS=1e-6,QUAT_SQ_EPS=1e-6;
const finite=Number.isFinite;
const affine=m=>m?.isMatrix4&&m.elements.every(finite)&&m.elements[3]===0&&m.elements[7]===0&&m.elements[11]===0&&m.elements[15]===1;
const components=['x','y','z','w'];
const identity=o=>o.position.lengthSq()===0&&o.quaternion.x===0&&o.quaternion.y===0&&o.quaternion.z===0&&Math.abs(o.quaternion.w)===1&&o.scale.x===1&&o.scale.y===1&&o.scale.z===1;
function rigid(m){const e=m.elements;if(!e.every(finite)||Math.abs(e[3])+Math.abs(e[7])+Math.abs(e[11])+Math.abs(e[15]-1)>1e-9)return false;for(let a=0;a<3;a++)for(let b=a;b<3;b++){let d=0;for(let k=0;k<3;k++)d+=e[4*a+k]*e[4*b+k];if(Math.abs(d-(a===b?1:0))>1e-8)return false;}return m.determinant()>0;}

/** Conservative all-rotation enclosure of a one-bone rigid-link skin.
 * For each vertex: r(parent)<=|translation|+operatorScale*r(child).
 * Arbitrary unit joint rotations preserve radius; bounded scale and translation
 * channels pay their operator norms. Single relative morph weights in[0,1]
 * lie on a segment, so its two endpoints suffice. No frame sampling is used to
 * derive the radius. Numerical padding is explicit, not a formal IEEE proof.
 * This is a collision anchor/enclosure, not a measured CoM or articulated mass.
 */
export class MikoRigEnvelope {
  #scene; #anchor; #owner; #bodyRoot; #geometry; #material; #graph=[]; #skins=[]; #skeletons=[];
  #radius; #rawRadius; #anchorPosition; #offset; #disposed=false; #definition;
  #proxyMesh; #proxyPosition; #proxyIndex; #proxyP; #proxyI;

  constructor({scene,animations,anchorName='torso',paddingM=1e-5}={}) {
    if(!scene?.isObject3D||scene.parent||!identity(scene)||!Array.isArray(animations)||!animations.length||
      !finite(paddingM)||paddingM<1e-6||paddingM>0.01)throw new TypeError('Unparented identity model, clips and explicit numerical padding required');
    this.#scene=scene;this.#anchor=scene.getObjectByName(anchorName);
    if(!this.#anchor?.isBone)throw new Error('A skeletal anchor is required');scene.updateMatrixWorld(true);
    const byNode=new Map(),ancestor=new Set();for(let o=this.#anchor.parent;o&&o!==scene;o=o.parent)ancestor.add(o);
    scene.traverse(o=>{
      if(!o.matrixAutoUpdate||!o.matrixWorldAutoUpdate||!o.position.toArray().every(finite)||!o.scale.toArray().every(x=>finite(x)&&x>0)||
        !o.quaternion.toArray().every(finite)||Math.abs(o.quaternion.lengthSq()-1)>QUAT_SQ_EPS)throw new Error('Unsupported node transform');
      const s={o,parent:o.parent,children:o.children.slice(),p:o.position,q:o.quaternion,s:o.scale,
        geometry:o.geometry,meshFlag:o.isMesh,skinFlag:o.isSkinnedMesh,
        position:o.position.toArray(),quaternion:o.quaternion.toArray(),scale:o.scale.toArray(),
        pmin:o.position.toArray(),pmax:o.position.toArray(),smin:o.scale.toArray(),smax:o.scale.toArray(),
        fixed:!o.isBone||ancestor.has(o),translationUpper:0,scaleUpper:0};
      byNode.set(o,s);this.#graph.push(s);
    });
    let channels=0;
    for(const clip of animations)for(const track of clip.tracks){
      const parsed=PropertyBinding.parseTrackName(track.name),node=PropertyBinding.findNode(scene,parsed.nodeName),n=byNode.get(node),property=parsed.propertyName,size=track.getValueSize(),interp=track.getInterpolation();
      if(!n||node===scene||parsed.objectName||!['position','quaternion','scale','morphTargetInfluences'].includes(property)||
        ![InterpolateDiscrete,InterpolateLinear].includes(interp)||!track.values.every(finite)||!track.times.every(finite))throw new Error('Unsupported animation channel: '+track.name);
      const width=property==='quaternion'?4:property==='morphTargetInfluences'?1:3;
      if(size!==width||track.values.length!==track.times.length*width||!track.times.length)throw new Error('Invalid animation channel width');
      for(let i=1;i<track.times.length;i++)if(track.times[i]<=track.times[i-1])throw new Error('Nonmonotonic channel keys');
      for(let i=0;i<track.values.length;i+=width){
        if(property==='quaternion'){
          const q=track.values;let norm=0;for(let j=0;j<4;j++)norm+=q[i+j]**2;if(Math.abs(norm-1)>QUAT_SQ_EPS)throw new Error('Nonunit quaternion key');
          if(n.fixed&&n.quaternion.some((x,j)=>x!==q[i+j]))throw new Error('Anchor ancestor rotation must stay fixed');
        }else if(property==='morphTargetInfluences'){
          if(!node.isSkinnedMesh||node.morphTargetInfluences?.length!==1||track.values[i]<0||track.values[i]>1||parsed.propertyIndex!==undefined&&String(parsed.propertyIndex)!=='0')throw new Error('Unsupported morph channel');
        }else for(let j=0;j<3;j++){
          const v=track.values[i+j];if(n.fixed&&v!==n[property][j])throw new Error('Anchor ancestor/mesh transform must stay fixed');
          if(property==='position'){n.pmin[j]=Math.min(n.pmin[j],v);n.pmax[j]=Math.max(n.pmax[j],v);}
          else {if(v<=0)throw new Error('Nonpositive scale key');n.smin[j]=Math.min(n.smin[j],v);n.smax[j]=Math.max(n.smax[j],v);}
        }
      }channels++;
    }
    for(const n of this.#graph){
      if(!n.fixed)for(let i=0;i<3;i++){n.pmin[i]-=POSE_EPS;n.pmax[i]+=POSE_EPS;n.smin[i]-=SCALE_EPS;n.smax[i]+=SCALE_EPS;}
      n.translationUpper=Math.hypot(...n.pmin.map((x,i)=>Math.max(Math.abs(x),Math.abs(n.pmax[i]))));
      // R(q)=(1-|q|²)I+|q|²R(q/|q|). Hence norm<=1+2*QUAT_SQ_EPS.
      n.scaleUpper=Math.max(...n.smax)*(1+2*QUAT_SQ_EPS+1e-12);
    }
    let outerScale=1;for(let o=this.#anchor.parent;o&&o!==scene;o=o.parent)outerScale*=byNode.get(o).scaleUpper;
    const anchorState=byNode.get(this.#anchor),drift=Math.hypot(...anchorState.pmin.map((x,i)=>Math.max(Math.abs(x-anchorState.position[i]),Math.abs(anchorState.pmax[i]-anchorState.position[i]))))*outerScale;
    this.#anchorPosition=this.#anchor.getWorldPosition(new Vector3());this.#offset=this.#anchorPosition.clone().negate();
    const skeletons=new Set(),local=new Vector3(),point=new Vector3(),map=new Matrix4();let vertices=0,morphVertices=0,rawRadius=0;
    for(const n of this.#graph){const m=n.o;if(!m.isMesh){if(m.geometry)throw new Error('Unsupported non-mesh geometry');continue;}
      if(!m.isSkinnedMesh||m.isInstancedMesh||m.isBatchedMesh||m.bindMode!=='attached'||!affine(m.bindMatrix)||
        m.skeleton.boneInverses.some(x=>!affine(x)))throw new Error('Only affine attached rigid-link skins supported');
      const g=m.geometry,p=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight,morph=g.morphAttributes.position||[];
      if(!p||!si||!sw||p.isInterleavedBufferAttribute||si.isInterleavedBufferAttribute||sw.isInterleavedBufferAttribute||p.count!==si.count||p.count!==sw.count||
        p.itemSize!==3||si.itemSize!==4||sw.itemSize!==4||p.normalized||si.normalized||sw.normalized||
        morph.length>1||morph.length&&(!g.morphTargetsRelative||morph[0].count!==p.count||morph[0].itemSize!==3||morph[0].normalized))throw new Error('Unsupported skin/morph buffers');
      const materials=Array.isArray(m.material)?m.material:[m.material];
      if(materials.some(x=>!x||x.onBeforeCompile!==Material.prototype.onBeforeCompile||x.displacementMap))throw new Error('Unknown vertex material modification');
      const skin={m,g,p,si,sw,index:g.index,versions:[p.version,si.version,sw.version,g.index?.version],
        arrays:[p.array,si.array,sw.array,g.index?.array,morph[0]?.array],count:p.count,
        skeleton:m.skeleton,bind:m.bindMatrix,bindValues:m.bindMatrix.elements.slice(),morph:morph[0]||null,morphVersion:morph[0]?.version,
        materialSource:m.material,materials:materials.slice(),materialHooks:materials.map(x=>x.onBeforeCompile)};this.#skins.push(skin);skeletons.add(m.skeleton);
      for(let i=0;i<p.count;i++){
        let boneIndex=-1;for(let k=0;k<4;k++){const weight=sw.getComponent(i,k),index=si.getComponent(i,k);if(!Number.isInteger(index)||index<0||index>=m.skeleton.bones.length)throw new Error('Invalid bone index');if(weight!==0){if(weight!==1||boneIndex!==-1)throw new Error('One exact unit bone weight per vertex required');boneIndex=index;}}
        if(boneIndex<0)throw new Error('Unweighted vertex');const bone=m.skeleton.bones[boneIndex];
        let parent=bone;while(parent&&parent!==this.#anchor)parent=parent.parent;if(parent!==this.#anchor)throw new Error('Weighted bone outside anchor subtree');
        map.multiplyMatrices(m.skeleton.boneInverses[boneIndex],m.bindMatrix);point.fromBufferAttribute(p,i);
        for(let endpoint=0;endpoint<(morph.length?2:1);endpoint++){
          local.copy(point);if(endpoint)local.add(new Vector3().fromBufferAttribute(morph[0],i));local.applyMatrix4(map);
          let radius=local.length();for(let o=bone;;o=o.parent){const s=byNode.get(o);if(!s)throw new Error('Missing bone chain node');radius*=s.scaleUpper;if(o===this.#anchor)break;radius+=s.translationUpper;}
          rawRadius=Math.max(rawRadius,radius*outerScale+drift);
        }vertices++;if(morph.length)morphVertices++;
      }
    }
    if(!vertices||!finite(rawRadius)||rawRadius<=0||rawRadius>2)throw new Error('Invalid enclosure size');
    for(const s of skeletons)this.#skeletons.push({s,bones:s.bones,inverses:s.boneInverses,boneRefs:s.bones.slice(),matrixRefs:s.boneInverses.slice(),matrices:s.boneInverses.map(m=>m.elements.slice())});
    this.#rawRadius=rawRadius;this.#radius=rawRadius+paddingM;
    this.#geometry=new BoxGeometry(2,2,2);const old=this.#geometry.attributes.position,array=new Float64Array(old.count*3);
    for(let i=0;i<old.count;i++)for(let k=0;k<3;k++)array[i*3+k]=old.getComponent(i,k)>0?this.#radius:-this.#radius;
    this.#geometry.setAttribute('position',new BufferAttribute(array,3));this.#material=new MeshBasicMaterial();
    this.#proxyMesh=new Mesh(this.#geometry,this.#material);this.#proxyPosition=this.#geometry.attributes.position;this.#proxyIndex=this.#geometry.index;
    this.#proxyP=this.#proxyPosition.array.slice();this.#proxyI=this.#proxyIndex.array.slice();
    this.#bodyRoot=new Group();this.#bodyRoot.name='Miko conservative collision enclosure';this.#bodyRoot.visible=false;this.#bodyRoot.add(this.#proxyMesh);
    this.#owner=new Group();this.#owner.name='Miko physical placement owner';scene.position.copy(this.#offset);this.#owner.add(scene,this.#bodyRoot);this.#owner.updateMatrixWorld(true);
    this.#definition={method:'one-bone chain triangle inequality, arbitrary bounded joint rotations, one relative morph segment',anchorName,
      anchorSceneM:this.#anchorPosition.toArray(),visualOffsetM:this.#offset.toArray(),rawRadiusM:rawRadius,radiusM:this.#radius,paddingM,
      boxSizeM:2*this.#radius,vertices,morphVertices,skins:this.#skins.length,bones:skeletons.values().next().value.bones.length,animationChannels:channels,
      positionSlackM:POSE_EPS,scaleSlack:SCALE_EPS,quaternionNormSqSlack:QUAT_SQ_EPS,anchorIsMeasuredCom:false,
      nodes:this.#graph.filter(n=>n.o.isBone).map(n=>({name:n.o.name,translationUpperM:n.translationUpper,scaleOperatorUpper:n.scaleUpper,fixed:n.fixed,
        positionMinM:n.pmin.slice(),positionMaxM:n.pmax.slice(),scaleMin:n.smin.slice(),scaleMax:n.smax.slice()}))};
    proofs.set(this,{bodyRoot:this.#bodyRoot,current:()=>this.#current()});Object.freeze(this);
  }

  get owner(){return this.#owner;}
  get bodyRoot(){return this.#bodyRoot;}
  get radiusM(){return this.#radius;}
  writeDefinition(){return JSON.parse(JSON.stringify(this.#definition));}

  #current(){
    if(this.#disposed||this.#scene.parent!==this.#owner||this.#bodyRoot.parent!==this.#owner||this.#owner.children.length!==2||
      this.#owner.children[0]!==this.#scene||this.#owner.children[1]!==this.#bodyRoot||!identity(this.#bodyRoot)||
      !this.#scene.position.equals(this.#offset)||this.#scene.quaternion.x!==0||this.#scene.quaternion.y!==0||this.#scene.quaternion.z!==0||this.#scene.quaternion.w!==1||
      this.#scene.scale.x!==1||this.#scene.scale.y!==1||this.#scene.scale.z!==1)return false;
    if(!this.#owner.matrixAutoUpdate||!this.#owner.matrixWorldAutoUpdate||!this.#scene.matrixAutoUpdate||!this.#scene.matrixWorldAutoUpdate||
      !this.#bodyRoot.matrixAutoUpdate||!this.#bodyRoot.matrixWorldAutoUpdate||!this.#proxyMesh.matrixAutoUpdate||!this.#proxyMesh.matrixWorldAutoUpdate||!identity(this.#proxyMesh)||this.#bodyRoot.children.length!==1||
      this.#bodyRoot.children[0]!==this.#proxyMesh||this.#proxyMesh.geometry!==this.#geometry||this.#geometry.attributes.position!==this.#proxyPosition||this.#geometry.index!==this.#proxyIndex||
      this.#proxyPosition.array.length!==this.#proxyP.length||this.#proxyIndex.array.length!==this.#proxyI.length)return false;
    for(let i=0;i<this.#proxyP.length;i++)if(this.#proxyPosition.array[i]!==this.#proxyP[i])return false;
    for(let i=0;i<this.#proxyI.length;i++)if(this.#proxyIndex.array[i]!==this.#proxyI[i])return false;
    this.#owner.updateWorldMatrix(true,false);if(!rigid(this.#owner.matrixWorld))return false;
    for(const n of this.#graph){const o=n.o;
      if(o.children.length!==n.children.length||o.geometry!==n.geometry||o.isMesh!==n.meshFlag||o.isSkinnedMesh!==n.skinFlag)return false;for(let i=0;i<n.children.length;i++)if(o.children[i]!==n.children[i])return false;
      if(o===this.#scene)continue;
      if(o.parent!==n.parent||!o.matrixAutoUpdate||!o.matrixWorldAutoUpdate||o.position!==n.p||o.quaternion!==n.q||o.scale!==n.s||
        !finite(o.quaternion.lengthSq())||Math.abs(o.quaternion.lengthSq()-1)>QUAT_SQ_EPS)return false;
      for(let k=0;k<3;k++){const p=o.position[components[k]],s=o.scale[components[k]];if(!finite(p)||!finite(s)||p<n.pmin[k]||p>n.pmax[k]||s<=0||s<n.smin[k]||s>n.smax[k])return false;}
      if(n.fixed){for(let i=0;i<3;i++)if(n.position[i]!==o.position[components[i]]||n.scale[i]!==o.scale[components[i]])return false;for(let i=0;i<4;i++)if(n.quaternion[i]!==o.quaternion[components[i]])return false;}
    }
    for(const b of this.#skeletons){if(b.s.bones!==b.bones||b.s.boneInverses!==b.inverses||b.s.bones.length!==b.boneRefs.length||b.s.boneInverses.length!==b.matrixRefs.length)return false;for(let i=0;i<b.boneRefs.length;i++){if(b.s.bones[i]!==b.boneRefs[i]||b.s.boneInverses[i]!==b.matrixRefs[i])return false;for(let k=0;k<16;k++)if(b.matrices[i][k]!==b.s.boneInverses[i].elements[k])return false;}}
    for(const s of this.#skins){const m=s.m,g=m.geometry;
      if(!m.isSkinnedMesh||m.bindMode!=='attached'||m.skeleton!==s.skeleton||g!==s.g||g.attributes.position!==s.p||g.attributes.skinIndex!==s.si||g.attributes.skinWeight!==s.sw||g.index!==s.index||
        s.versions[0]!==s.p.version||s.versions[1]!==s.si.version||s.versions[2]!==s.sw.version||s.versions[3]!==s.index?.version||m.bindMatrix!==s.bind||
        s.p.array!==s.arrays[0]||s.si.array!==s.arrays[1]||s.sw.array!==s.arrays[2]||s.index?.array!==s.arrays[3]||s.morph?.array!==s.arrays[4]||s.p.count!==s.count||s.si.count!==s.count||s.sw.count!==s.count||
        s.p.itemSize!==3||s.si.itemSize!==4||s.sw.itemSize!==4||s.p.normalized||s.si.normalized||s.sw.normalized||s.morph&&(s.morph.itemSize!==3||s.morph.normalized||s.morph.count!==s.count)||
        (g.morphAttributes.position?.[0]||null)!==s.morph||s.morph?.version!==s.morphVersion||s.morph&&!g.morphTargetsRelative||
        (g.morphAttributes.position?.length||0)!==(s.morph?1:0)||s.morph&&m.morphTargetInfluences?.length!==1||m.material!==s.materialSource||Array.isArray(m.material)&&m.material.length!==s.materials.length)return false;
      for(let i=0;i<16;i++)if(s.bindValues[i]!==m.bindMatrix.elements[i])return false;
      if(m.morphTargetInfluences)for(let i=0;i<m.morphTargetInfluences.length;i++){const x=m.morphTargetInfluences[i];if(!finite(x)||x<0||x>1)return false;}
      for(let i=0;i<s.materials.length;i++){const x=s.materials[i];if(Array.isArray(m.material)&&m.material[i]!==x||x.onBeforeCompile!==s.materialHooks[i]||x.displacementMap)return false;}
    }
    return true;
  }

  isCurrent(){return this.#current();}
  dispose(){if(this.#disposed)return;this.#disposed=true;this.#geometry.dispose();this.#material.dispose();}
}

// A public boolean/forged object cannot authorize an unrelated proxy. The
// registry calls the definition-owned private checker, not a replaced method.
export function isMikoRigEnvelopeCurrent(envelope,bodyRoot){const p=proofs.get(envelope);return!!p&&p.bodyRoot===bodyRoot&&p.current();}
