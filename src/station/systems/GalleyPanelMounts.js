import * as T from 'three';

// Authored captured metric fasteners. Threads/torque and loosening are not simulated.
export function panelBolt(B,g,x,y,{front,rear,radius=.002,hole=.00225,spacerBack=null,spacerFront=null,name='panel'}){
 const M=B.mats,band=(z,inner,outer,length,material,label)=>{const m=B.band(g,[x,y,z],inner,outer,length,material,`${name} ${label}`);m.rotation.x=Math.PI/2;return m;},parts=[];
 parts.push(B.cylinder(g,[x,y,(rear-.004+front+.002)/2],radius,front+.002-(rear-.004),M.steel,`${name} captured tie shaft`,'z'));
 parts.push(band(front+.001,hole,radius*3,.002,M.metal,'front bearing washer'));
 const cap=new T.Shape();cap.absarc(0,0,radius*2.25,0,Math.PI*2,false);const socket=new T.Path();for(let i=0;i<6;i++){const a=-i*Math.PI/3;if(i)socket.lineTo(radius*.75*Math.cos(a),radius*.75*Math.sin(a));else socket.moveTo(radius*.75*Math.cos(a),radius*.75*Math.sin(a));}socket.closePath();cap.holes.push(socket);
 const head=B.mesh(g,new T.ExtrudeGeometry(cap,{depth:.003,bevelEnabled:false,curveSegments:16}),M.steel,`${name} blind hex drive over shaft end`);head.position.set(x,y,front+.002);parts.push(head);
 parts.push(band(rear-.0005,hole,radius*3,.001,M.metal,'rear bearing washer'));
 const nutShape=new T.Shape();for(let i=0;i<6;i++){const a=i*Math.PI/3;if(i)nutShape.lineTo(radius*2.5*Math.cos(a),radius*2.5*Math.sin(a));else nutShape.moveTo(radius*2.5*Math.cos(a),radius*2.5*Math.sin(a));}nutShape.closePath();const bore=new T.Path();bore.absarc(0,0,hole,0,Math.PI*2,true);nutShape.holes.push(bore);
 const nut=B.mesh(g,new T.ExtrudeGeometry(nutShape,{depth:.003,bevelEnabled:false,curveSegments:16}),M.steel,`${name} retained hex nut with actual through bore`);nut.position.set(x,y,rear-.004);parts.push(nut);
 if(spacerBack!==null){parts.push(band((spacerBack+spacerFront)/2,hole,radius*3,spacerFront-spacerBack,M.metal,'hollow support sleeve'));}
 return{parts,x,y,front,rear,hole,radius,spacerBack,spacerFront};
}

/** Closed cut sheet; the aperture is a void with real inward-facing walls. */
const roundedLoop=(w,h,r)=>{
 const points=[];for(let corner=0;corner<4;corner++){const x=(corner===0||corner===3?1:-1)*(w/2-r),y=(corner<2?1:-1)*(h/2-r);for(let i=0;i<=8;i++){const a=corner*Math.PI/2+i*Math.PI/16;points.push(new T.Vector2(x+r*Math.cos(a),y+r*Math.sin(a)));}}return points;
};
export function roundedPanel(width,height,depth,{radius=.006,ports=[],opening=null}={}){
 const shape=new T.Shape(roundedLoop(width,height,radius));shape.closePath();
 if(opening){const hole=new T.Path(roundedLoop(opening.width,opening.height,opening.radius).reverse());hole.closePath();shape.holes.push(hole);}
 for(const p of ports){const hole=new T.Path();hole.absarc(p.x,p.y,p.r,0,Math.PI*2,true);shape.holes.push(hole);}
 const geometry=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:16});geometry.translate(0,0,-depth/2);return geometry;
}
export function rectangularRing(width,height,depth,innerWidth,innerHeight,{radius=.006,innerRadius=.002}={}){
 return roundedPanel(width,height,depth,{radius,opening:{width:innerWidth,height:innerHeight,radius:innerRadius}});
}
