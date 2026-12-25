// Regroup metadata, never source comparisons. Expected values stay in their
// original mutable rows so staged refits need no duplicate expectation storage.
const tables=new WeakMap(),XYZ=Symbol('xyz'),XYZW=Symbol('xyzw');
function remaining(rows,at=0){for(let i=at;i<rows.length;i++){const g=rows[i];if(!Object.is(g.object[g.key],g.value))return false;}return true;}

export function compileGuardRuns(owner,rows){
  const runs=[];let xyz=0,xyzw=0;
  for(let i=0;i<rows.length;){
    const x=rows[i],y=rows[i+1],z=rows[i+2],w=rows[i+3];
    if(x.key==='x'&&y?.key==='y'&&z?.key==='z'&&x.object===y.object&&x.object===z.object){
      if(w?.key==='w'&&w.object===x.object){runs.push({key:XYZW,object:x.object,x,y,z,w});i+=4;xyzw++;}
      else{runs.push({key:XYZ,object:x.object,x,y,z});i+=3;xyz++;}
    }else{runs.push(x);i++;}
  }
  tables.set(owner,{rows,runs,count:rows.length});return Object.freeze({runs:runs.length,xyz,xyzw});
}

export function guardRunsCurrent(owner,rows){
  const table=tables.get(owner);if(!table||rows!==table.rows||rows.length!==table.count)return remaining(rows);
  const{runs,count}=table;let at=0;
  for(let i=0;i<runs.length;i++){
    const g=runs[i],o=g.object;
    if(g.key===XYZ||g.key===XYZW){
      if(!Object.is(o.x,g.x.value))return false;if(rows.length!==count)return remaining(rows,at+1);
      if(!Object.is(o.y,g.y.value))return false;if(rows.length!==count)return remaining(rows,at+2);
      if(!Object.is(o.z,g.z.value))return false;if(rows.length!==count)return remaining(rows,at+3);
      if(g.key===XYZW){if(!Object.is(o.w,g.w.value))return false;if(rows.length!==count)return remaining(rows,at+4);at+=4;}else at+=3;
    }else{if(!Object.is(o[g.key],g.value))return false;if(rows.length!==count)return remaining(rows,at+1);at++;}
  }
  return true;
}
export function releaseGuardRuns(owner){tables.delete(owner);}
