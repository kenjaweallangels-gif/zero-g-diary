// Fresh plain numeric copies have no accessors or Proxy traps. The private
// brand permits guard compilation without trusting arbitrary frozen inputs.
const owned=new WeakSet(),freeze=Object.freeze,descriptor=Object.getOwnPropertyDescriptor;
const numbers=source=>{
  if(!Array.isArray(source)&&!ArrayBuffer.isView(source))throw new RangeError('Prism numeric array required');
  const copy=Array.from(source);if(!copy.length||!copy.every(Number.isFinite))throw new RangeError('Finite prism numbers required');freeze(copy);owned.add(copy);return copy;
};

/** Constant local shape only. Geometry buffers and collider pose stay mutable;
 * their coherence is the caller's existing contract. Numeric values are copied
 * exactly, with no normalization or change to the distance kernel. */
export function immutablePrismShape({points,planes,halfDepth,geometry}={}){
  if(!Number.isFinite(halfDepth)||halfDepth<=0)throw new RangeError('Positive prism half-depth required');
  const shape=freeze({points:numbers(points),planes:numbers(planes),halfDepth,...(geometry?{geometry}:{})});owned.add(shape);return shape;
}

export function isImmutablePrismProperty(object,key){
  if(!owned.has(object))return false;
  const d=descriptor(object,key);return !!d&&'value' in d&&!d.writable&&!d.configurable;
}
