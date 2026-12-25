/** The same bounded speed laws are used at flight creation and checkpoint restore. */
export function trafficProfile(kind,path,ship,corr){
 const L=path.length,dBack=corr.dBack,aB=ship.dyn.main;
 if(kind==='undock')return s=>Math.min(s<10?.1:s<dBack?.4:.8,Math.sqrt(2*.012*Math.max(0,L-s)));
 if(kind==='arrive'){const sbEnd=L-650;return s=>s<sbEnd?Math.max(1.5,Math.min(8,Math.sqrt(1.5**2+2*aB*(sbEnd-s)))):Math.min(1.5,Math.max(.05,Math.sqrt(2*.012*Math.max(0,L-s))));}
 if(kind==='approach')return s=>{const toBack=L-dBack-s;if(toBack>0)return Math.min(.8,.3+Math.sqrt(2*.012*toBack));const dist=L-s;return dist>10?.3:Math.max(.05,.05+.25*dist/10);};
 if(kind==='depart')return s=>Math.min(7,Math.sqrt(2*aB*Math.max(0,s+.5)));
 throw Error('Unknown traffic motion profile');
}
