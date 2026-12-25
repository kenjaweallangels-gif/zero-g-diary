// Only fresh plain records/arrays built here can omit repeated metadata reads.
// Freezing a caller's object is insufficient: it may be a Proxy or an accessor.
const owned=new WeakSet(),freeze=Object.freeze,descriptor=Object.getOwnPropertyDescriptor;
const record=fields=>{const value=freeze({...fields});owned.add(value);return value;};
const list=items=>{const value=freeze(Array.from(items));owned.add(value);return value;};

/** Cold copied descriptions; referenced pivots/controllers remain mutable.
 * Explicit own undefined fields prevent later prototype edits from supplying a
 * formerly absent limit or permission. Never use this to skip owner-data reads. */
export function immutableMotionModels(motions){
  if(!Array.isArray(motions))throw new RangeError('Motion array required');
  return list(motions.map(m=>{
    if(!m||m.guards&&!Array.isArray(m.guards))throw new RangeError('Motion/guard definitions required');
    const guards=m.guards?list(m.guards.map(g=>{
      if(!g||g.refreshRange&&!Array.isArray(g.refreshRange))throw new RangeError('Guard range array required');
      return record({object:g.object,key:g.key,refreshRange:g.refreshRange?list(g.refreshRange):undefined});
    })):undefined;
    return record({type:m.type,label:m.label,pivot:m.pivot,maxAngularSpeedRadS:m.maxAngularSpeedRadS,maxLinearSpeedMps:m.maxLinearSpeedMps,angularJumpAllowanceRad:m.angularJumpAllowanceRad,guards});
  }));
}

export function isImmutableMotionProperty(object,key){
  if(!owned.has(object))return false;
  const d=descriptor(object,key);return !!d&&'value' in d&&!d.writable&&!d.configurable;
}
