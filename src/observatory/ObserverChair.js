import * as THREE from 'three';
const Y=new THREE.Vector3(0,1,0),Z=new THREE.Vector3(0,0,1);

const backRecess=(x,y)=>.022*Math.exp(-Math.pow(x/.235,4))*Math.exp(-Math.pow((y+.04)/.49,6));
function contourCushion(mesh,kind) {
  const p=mesh.geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(kind==='back')p.setZ(i,z+backRecess(x,y)*THREE.MathUtils.smoothstep(-z,0,.035));
    if(kind==='seat')p.setY(i,y-.025*Math.exp(-Math.pow(x/.245,4)-Math.pow(z/.30,4))*THREE.MathUtils.smoothstep(y,0,.055));
    if(kind==='head')p.setZ(i,z+.018*Math.exp(-Math.pow(x/.15,4))*THREE.MathUtils.smoothstep(-z,0,.04));
  }
  mesh.geometry.computeVertexNormals();mesh.geometry.computeBoundingSphere();
  mesh.userData.contouredUpholstery=kind;return mesh;
}

// Closed thin webbing follows a continuous load path into its buckle/anchors.
// This is a restrained nominal shape in microgravity, not a cloth dynamics solver.
function webbingGeometry(points,width,thickness=.0016) {
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),vertices=[],indices=[],steps=32;
  const axis=new THREE.Vector3(0,0,1),cross=new THREE.Vector3(),normal=new THREE.Vector3();
  for(let i=0;i<=steps;i++){
    const p=curve.getPoint(i/steps),t=curve.getTangent(i/steps);cross.crossVectors(axis,t);
    if(cross.lengthSq()<.01)cross.crossVectors(Y,t);cross.normalize();normal.crossVectors(t,cross).normalize();
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]])vertices.push(...p.clone().addScaledVector(cross,u*width/2).addScaledVector(normal,v*thickness/2).toArray());
    if(i)for(let j=0;j<4;j++){const a=(i-1)*4+j,b=(i-1)*4+(j+1)%4,c=i*4+j,d=i*4+(j+1)%4;indices.push(a,b,d,a,d,c);}
  }
  indices.push(0,2,1,0,3,2);const e=steps*4;indices.push(e,e+1,e+2,e,e+2,e+3);
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals();return g;
}

function cushionEdge(mesh,points,axis) {
  const probe=new THREE.Mesh(mesh.geometry,mesh.material),ray=new THREE.Raycaster(),direction=new THREE.Vector3(...axis).negate();
  return points.map(p=>{
    const origin=new THREE.Vector3(...p).addScaledVector(direction,-.4);ray.set(origin,direction);
    const hit=ray.intersectObject(probe,false)[0];
    if(!hit)throw new Error('Upholstery trim has no pad below it');
    return hit.point.addScaledVector(direction,-.001).add(mesh.position);
  });
}

export function buildObserverChair() {
    const M=this.mats;this.seat=new THREE.Group();this.seat.name='Ergonomic restrained observer chair';this.seat.userData.animated=true;
    this.chairRoot=new THREE.Group();this.chairRoot.name='Independent quarter-turn chair bearing';this.chairRoot.userData.animated=true;
    this.group.add(this.chairRoot);this.chairRoot.position.copy(this.chairPivot);this.chairRoot.add(this.seat);this.seat.position.copy(this.chairPivot).negate();
    // Fixed deck rails carry a real circular bearing; only the upper frame turns.
    this._box(this.group,[0,-1.10,6.90],[.95,.09,.72],M.metal,'Bearing bridge bolted across deck rails');
    this._cylinder(this.group,[0,-1.035,6.90],.34,.065,M.dark,'Fixed chair bearing outer race','y');
    this._cylinder(this.seat,[0,-.986,6.90],.29,.04,M.metal,'Rotating chair bearing inner race','y');
    for(let i=0;i<12;i++){const a=i*Math.PI/6;this._bolt(this.group,[.31*Math.cos(a),-.999,6.90+.31*Math.sin(a)],Y);}
    for(const x of [-.43,.43])this._rod(this.seat,[x,-.94,6.78],[0,-.986,6.90],.035,M.metal,'Chair carriage to bearing load beam');
    for(const x of [-.43,.43]){
      this._box(this.group,[x,-1.18,6.76],[.085,.12,1.40],M.metal,'Deck-mounted seat adjustment rail');
      for(const z of [6.16,7.34])this._box(this.group,[x,-1.27,z],[.16,.06,.18],M.dark,'Seat rail load shoe on pressure deck',{round:.008});
      this._box(this.group,[x,-1.11,6.78],[.12,.075,.46],M.dark,'Captured sliding seat carriage');
      for(const z of [6.16,7.34])this._bolt(this.group,[x,-1.108,z],Y,1.3);
      for(let i=0;i<11;i++)this._box(this.group,[x,-1.108,6.28+i*.085],[.034,.007,.012],M.dark,'Rail detent indexing');
      this._rod(this.seat,[x,-.94,6.45],[x,-.78,6.45],.043,M.metal,'Seat-pan load strut');
      this._rod(this.seat,[x,-.94,7.06],[x,-.76,6.93],.043,M.metal,'Backrest load strut');
      this._cylinder(this.seat,[x,-.70,6.98],.07,.12,M.dark,'Backrest mechanical hinge','x');
      this._rod(this.seat,[x,-.70,7.10],[x,.58,7.23],.037,M.metal,'Backrest side frame');
      this._bolt(this.seat,[x+(x>0?.065:-.065),-.70,6.98],new THREE.Vector3(Math.sign(x),0,0),1.3);
    }
    this._box(this.seat,[0,-.77,6.67],[.77,.10,.86],M.dark,'Structural seat pan',{round:.035});
    const seatPad=contourCushion(this._box(this.seat,[0,-.686,6.64],[.68,.125,.75],M.cloth,'Contoured woven seat cushion',{round:.05,roundSegments:6}),'seat');
    const backPad=contourCushion(this._box(this.seat,[0,-.05,7.14],[.65,1.08,.09],M.cloth,'Anatomical back cushion behind torso clearance',{round:.04,roundSegments:7}),'back');
    const backOutline=new THREE.Shape();backOutline.moveTo(-.34,-.62);backOutline.quadraticCurveTo(-.37,-.30,-.33,-.10);
    backOutline.lineTo(-.36,.44);backOutline.quadraticCurveTo(-.36,.55,-.25,.55);backOutline.lineTo(.25,.55);
    backOutline.quadraticCurveTo(.36,.55,.36,.44);backOutline.lineTo(.33,-.10);backOutline.quadraticCurveTo(.37,-.30,.34,-.62);backOutline.closePath();
    const backShell=this._mesh(this.seat,new THREE.ExtrudeGeometry(backOutline,{depth:.024,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:.009,bevelThickness:.009,curveSegments:12}),M.dark,'Formed closed backrest load shell');backShell.position.z=7.195;
    for(const side of [-1,1])for(const y of [-.45,.30]){
      this._box(this.seat,[side*.385,y,7.20],[.15,.055,.06],M.metal,'Back shell to side-frame mounting lug',{round:.008});
      this._bolt(this.seat,[side*.34,y,7.162],Z,.8);
    }
    contourCushion(this._box(this.seat,[0,.64,7.14],[.45,.27,.105],M.cloth,'Separate supported headrest',{round:.04,roundSegments:5}),'head');
    this._box(this.seat,[0,.64,7.235],[.49,.19,.05],M.dark,'Headrest rear mounting plate',{round:.02});
    this._rod(this.seat,[-.43,.50,7.22],[.43,.50,7.22],.022,M.metal,'Headrest crossmember on side frames');
    for(const x of [-.12,.12]){
      this._rod(this.seat,[x,.48,7.23],[x,.64,7.23],.012,M.metal,'Headrest captured support stem');
      this._cylinder(this.seat,[x,.52,7.23],.019,.055,M.dark,'Headrest stem locking sleeve','y');
    }
    for(const y of [-.44,-.13,.18]){
      // Stitch rows follow the formed pad surface; straight strips would float above the recess.
      const points=[];for(let i=0;i<=36;i++){const x=-.27+i*.015;points.push(new THREE.Vector3(x,y,7.095+backRecess(x,y+.05)-.0012));}
      this._mesh(this.seat,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),36,.0012,5,false),M.edge,'Recessed upholstery welt',false);
      for(let i=0;i<36;i++){const x=-.2625+i*.015;this._box(this.seat,[x,y+.004,7.095+backRecess(x,y+.054)-.0015],[.001,.004,.001],M.harness,'Lockstitch retaining cushion cover');}
    }
    for(const x of [-.30,.30]){
      const points=cushionEdge(backPad,Array.from({length:37},(_,i)=>[x,-.48+i*.026,0]),[0,0,-1]);
      this._mesh(this.seat,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),36,.0016,5,false),M.edge,'Backrest stitched piping',false);
    }
    for(const x of [-.30,.30]){
      const points=cushionEdge(seatPad,Array.from({length:37},(_,i)=>[x,0,-.31+i*.0172]),[0,1,0]);
      this._mesh(this.seat,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),36,.0016,5,false),M.edge,'Seat cushion stitched piping',false);
    }
    const seal=this._ring(this.seat,[0,-.958,6.90],.285,.006,M.rubber,'Chair bearing dust seal');seal.rotation.x=Math.PI/2;
    // Fixed reduction housing drives the existing quarter-turn race; it is attached to the bridge.
    this._box(this.group,[0,-1.035,7.28],[.24,.12,.19],M.dark,'Chair slew reduction housing',{round:.018});
    this._cylinder(this.group,[0,-1.035,7.405],.047,.10,M.metal,'Chair bearing drive motor');
    for(const x of [-.085,.085])this._bolt(this.group,[x,-.969,7.28],Y,.7);
    // Arm supports remain outside the anatomical torso envelope and below the eye-to-ocular line.
    for(const side of [-1,1]){
      this._rod(this.seat,[side*.43,-.72,6.77],[side*.46,-.28,6.77],.026,M.metal,'Armrest folding hinge carrier');
      this._box(this.seat,[side*.46,-.225,6.60],[.12,.10,.48],M.cloth,'Padded supported armrest',{round:.035});
      this._box(this.seat,[side*.46,-.172,6.60],[.025,.006,.39],M.guidance,'Armrest luminous seat locator');
      this._cylinder(this.seat,[side*.48,-.29,6.78],.038,.07,M.dark,'Armrest latch pin','x');
      this._rod(this.seat,[side*.23,-.87,6.28],[side*.21,-.95,6.00],.025,M.metal,'Footrest support');
      const foot=this._box(this.seat,[side*.21,-.97,5.99],[.25,.045,.36],M.rubber,'Fixed foot restraint pad',{round:.018});foot.rotation.x=-.16;
      this._mesh(this.seat,webbingGeometry([[side*.21-.115,-.947,5.98],[side*.21-.08,-.89,5.98],[side*.21+.08,-.89,5.98],[side*.21+.115,-.947,5.98]],.055),M.harness,'Anchored flexible foot retention loop',false);
    }
    this.restraints=new THREE.Group();this.restraints.name='Four-point occupant restraints';this.restraints.userData.animated=true;this.seat.add(this.restraints);
    for(const side of [-1,1]){
      this._mesh(this.restraints,webbingGeometry([[side*.29,.39,7.076],[side*.23,.09,7.02],[side*.18,-.30,6.82],[side*.08,-.57,6.60],[side*.035,-.60,6.53]],.055),M.harness,'Continuous shoulder webbing to buckle',false);
      this._mesh(this.restraints,webbingGeometry([[side*.38,-.65,6.91],[side*.31,-.59,6.77],[side*.18,-.58,6.61],[side*.04,-.60,6.53]],.065),M.harness,'Continuous lap webbing to buckle',false);
      for(const p of [[side*.29,.39,7.105],[side*.38,-.65,6.95]])this._bolt(this.restraints,p,Z,1.4);
    }
    this._box(this.restraints,[0,-.60,6.53],[.115,.055,.07],M.metal,'Central four-point quick-release buckle',{round:.012});
    this._box(this.restraints,[0,-.60,6.486],[.055,.033,.018],M.red,'Buckle manual release');
    const firstChairSolid=this.solids.length;
    this.solids.push({type:'box',center:new THREE.Vector3(0,-.05,7.14),halfSize:new THREE.Vector3(.325,.54,.045),quaternion:new THREE.Quaternion(),name:'observer chair backrest'},
      {type:'box',center:new THREE.Vector3(0,-.77,6.67),halfSize:new THREE.Vector3(.385,.05,.43),quaternion:new THREE.Quaternion(),name:'observer chair seat pan'});
    for(const side of [-1,1])this.solids.push({type:'box',center:new THREE.Vector3(side*.46,-.225,6.60),halfSize:new THREE.Vector3(.06,.05,.24),quaternion:new THREE.Quaternion(),name:'chair armrest'});
    for(const solid of this.solids.slice(firstChairSolid))this._chairSolids.push({solid,center:solid.center.clone(),quaternion:solid.quaternion.clone()});
  }
