import * as THREE from 'three';
import { RING_ACCESS as A } from '../RingAccessLayout.js';
import { Builder, boxAt, latheAt, exact, Colliders, X_AXIS, Y_AXIS, Z_AXIS } from './Builder.js';
import {hollowModuleWrap} from './HollowModuleWrap.js';
import { MeshWriter, radialPair, roundRectRadius } from '../interior/Mesh.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Static crew-transfer pressure vessel: node 2 -> shaft -> elbow chamber -> de-spun ring hub.
 * The truss supports the passage but is not itself an airtight compartment. */
export function buildRingAccess(ctx,station,rails){
  // These facets bound the physical crew channel and mating rings. Coarse LOD
  // shrank the 0.9m nominal inner surface below the 0.85m clear envelope.
  return exact(()=>buildFixedRingAccess(ctx,station,rails));
}
function buildFixedRingAccess(ctx, station, rails) {
  const b = new Builder(ctx.materials), group = new THREE.Group();
  group.name = 'ringAccess'; station.add(group);
  const colliders = [], jLeft = A.shaftX - A.junctionHalf, jBottom = A.axisY - A.junctionHalf;
  const shell = (a, z) => {
    const axis = z.clone().sub(a), len = axis.length(), c = a.clone().lerp(z, 0.5); axis.normalize();
    const section = (ri, ro) => [[ri, -len / 2], [ro, -len / 2], [ro, len / 2], [ri, len / 2], [ri, -len / 2]];
    // Thin pressure wall, stand-off gap, then MMOD/thermal outer skin. No solid end caps in the bore.
    b.add('metalBare', latheAt(c, axis, section(A.pressureInner, A.pressureOuter), 32));
    b.add('hullWhite', latheAt(c, axis, section(A.shieldInner, A.shieldOuter), 32));
    colliders.push(Colliders.capsule(a, z, A.shieldOuter, 'ringAccess'));
    return { axis, len, c };
  };
  shell(V(A.shaftX, A.shaftBottom, 0), V(A.shaftX, jBottom + 0.08, 0));
  shell(V(A.hubPortX - 0.08, A.axisY, 0), V(jLeft + 0.08, A.axisY, 0));

  // Elbow chamber has genuine apertures on its bottom and -X faces. Closed boxes would block the route
  // in geometry-based collisions even if the interior shader discarded those caps.
  const half = A.junctionHalf + 0.12, thickness = 0.12, W = new MeshWriter(1);
  const corners = [Math.PI / 4, 3 * Math.PI / 4, 5 * Math.PI / 4, 7 * Math.PI / 4];
  const [outer, hole] = radialPair(a => roundRectRadius(half, half, 0, a), () => A.pressureInner, 48, 0, corners);
  const face = (p, n, x) => new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(n, x), n).setPosition(p);
  W.frame2D('shell', face(V(A.shaftX, A.axisY - half + thickness / 2, 0), V(0, -1, 0), X_AXIS), outer, hole, thickness);
  W.frame2D('shell', face(V(A.shaftX - half + thickness / 2, A.axisY, 0), V(-1, 0, 0), Z_AXIS), outer, hole, thickness);
  for (const geo of W.build().values()) { geo.deleteAttribute('color'); b.add('hullWhiteAged', geo); }
  b.add('hullWhiteAged', boxAt(V(A.shaftX + half - thickness / 2, A.axisY, 0), thickness, 2 * half, 2 * half));
  b.add('hullWhiteAged', boxAt(V(A.shaftX, A.axisY + half - thickness / 2, 0), 2 * half, thickness, 2 * half));
  for (const s of [-1, 1]) b.add('hullWhiteAged', boxAt(V(A.shaftX, A.axisY, s * (half - thickness / 2)), 2 * half, 2 * half, thickness));
  colliders.push(Colliders.box(V(A.shaftX, A.axisY, 0), V(half, half, half), null, 'ringAccessJunction'));

  const flange = (p, axis) => b.add('metalBrushed', latheAt(p, axis,
    [[A.pressureInner, -0.07], [1.15, -0.07], [1.15, 0.07], [A.pressureInner, 0.07], [A.pressureInner, -0.07]], 32));
  for (const x of [A.hubPortX + 0.12, -30, -24, -18, -12, -6, jLeft - 0.14]) {
    flange(V(x, A.axisY, 0), X_AXIS);
    // Visible silver thermal-blanket seams and a narrow navigation stripe distinguish it from open trusswork.
    b.add('mliSilver',hollowModuleWrap(V(x+.22,A.axisY,0),X_AXIS,A.shieldOuter+.008,.18,32,{owner:'ringAccess',kind:'thermalSeam'}));
    b.add('paintBlue',hollowModuleWrap(V(x+.37,A.axisY,0),X_AXIS,A.shieldOuter+.01,.05,32,{thickness:.0002,owner:'ringAccess',kind:'navigationFilm'}));
  }
  for (const y of [A.shaftBottom + 0.1, jBottom - 0.15]) flange(V(A.shaftX, y, 0), Y_AXIS);
  // Saddle brackets attach to the truss lower longerons; they do not cross the pressurised bore.
  for (const x of [-30, -18, -6]) for (const s of [-1, 1]) {
    b.add('metalDark', boxAt(V(x, -2.10, s * 1.61), 0.24, 0.18, 1.32));
    b.add('metalBare', boxAt(V(x, A.axisY - 0.72, s * 0.99), 0.24, 0.8, 0.12));
  }
  // EVA maintenance rails flank the passage and terminate on the shell at their feet.
  for (const s of [-1, 1]) rails.addLine(V(A.hubPortX + 2, A.axisY + 0.15, s * 1.10), V(-2, A.axisY + 0.15, s * 1.10), V(0, 0, s), 1.1, 0.35);
  for (const s of [-1, 1]) {
    b.labelAt('ГЕРМОПЕРЕХОД · ЖИЛОЕ КОЛЬЦО', 7.8, 0.34, V(-18, A.axisY, s * (A.shieldOuter + 0.025)), V(0, 0, s), { right: V(s, 0, 0), width: 2048 });
    b.labelAt('УЗЕЛ-2', 1.0, 0.24, V(A.shaftX, -4.4, s * 1.13), V(0, 0, s), { right: V(s, 0, 0), width: 512 });
  }
  b.build(group, { name: 'ringAccess' });
  group.traverse(o => { if (o.isMesh) o.userData.noBatch = true; });
  return { group, colliders, route: [V(A.shaftX, A.shaftBottom, 0), V(A.shaftX, A.axisY, 0), V(A.hubPortX, A.axisY, 0)], clearRadius: A.clearRadius };
}
