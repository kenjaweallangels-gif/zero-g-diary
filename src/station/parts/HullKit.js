import * as THREE from 'three';
import {stripSafeLathe,stripHardwareClear} from './ModuleStripLayers.js';
import { latheAt, TEX_M } from './Builder.js';
import {foldedModuleShield} from './FoldedModuleShield.js';
import {moduleShieldPieces} from '../ModuleOpenings.js';
import { COL, boltCircle, latch, wif, connectorPanel, vent } from './Detail.js';

/**
 * Hull-level hardware for cylindrical modules (HullFrame): bolted end flanges and berthing joints, weld lands,
 * MLI blanket edges / tie-downs / closure seams, curved MMOD (Whipple) shield panels with folded edges and
 * rivet lines, worksite sockets, connector panels and vents. Structural rings go into the Builder `b`
 * (always drawn, cast shadows); fasteners and fittings into the DetailSet `D` (distance culled).
 */

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _v = new THREE.Vector3();

/** Mirror an end-flange profile written for the +axis end to end `e` (keeps the winding outward). */
export function endProfile(e, pts) { return e > 0 ? pts : pts.map(([r, y]) => [r, -y]).reverse(); }

/** Bolted flange ring at a module end (e = ±1); `berth` adds a gasket line and latch housings (CBM-style joint). */
export function endFlange(b, D, H, e, { berth = true, rho = H.r + 0.05, latches = 12, seg = 64 } = {}) {
  const r = H.r, tEnd = e * H.len / 2;
  const c = H.axisPoint(tEnd);
  // flange: steps up from the MLI collar, chamfered outer edge, stops short of the joint plane (shadow gap)
  b.add('hullWhiteAged', latheAt(c, H.dir, endProfile(e, [[rho - 0.01, -0.2], [r + 0.075, -0.18], [r + 0.095, -0.15], [r + 0.095, -0.045], [r + 0.07, -0.022], [r + 0.03, -0.02]]), seg));
  if (berth) {
    // rubber seal proud of the hull in the joint plane, with a dark recess either side
    b.add('rubberBlack', latheAt(c, H.dir, [[r + 0.02, -0.022], [r + 0.06, -0.012], [r + 0.06, 0.012], [r + 0.02, 0.022]], seg), false);
  }
  if (!D) return;
  // bolt circle on the flange rim (bolts radial)
  const n = Math.max(24, Math.round((2 * Math.PI * r) / 0.17));
  for (let k = 0; k < n; k++) {
    const th = (k + 0.5) / n * Math.PI * 2;
    D.bolt(H.surface(tEnd - e * 0.1, th, r + 0.095, _m), 0.016, 0.011);
  }
  // rivet line where the flange meets the collar
  const nr = Math.round((2 * Math.PI * r) / 0.09);
  for (let k = 0; k < nr; k++) D.rivet(H.surface(tEnd - e * 0.205, (k / nr) * Math.PI * 2, rho, _m), 0.008, 0.004);
  if (berth && latches) {
    for (let k = 0; k < latches; k++) {
      const th = (k / latches) * Math.PI * 2 + Math.PI / latches;
      latch(D, H.surface(tEnd - e * 0.36, th, rho, _m), e);
    }
  }
}

/** Raised weld land around the hull at axial t, with a fine seam groove and rivet rows along both edges. */
export function weldLand(b, D, H, t, { w = 0.15, seg = 72 } = {}) {
  const r = H.r;
  b.add('hullWhiteAged', stripSafeLathe(H,t,[[r - 0.005, -w / 2 - 0.012], [r + 0.012, -w / 2], [r + 0.012, w / 2], [r - 0.005, w / 2 + 0.012]],seg,{kind:'weldLand'}), false);
  b.add('metalDark', stripSafeLathe(H,t,[[r + 0.011, -0.006], [r + 0.0135, -0.004], [r + 0.0135, 0.004], [r + 0.011, 0.006]],seg,{kind:'seamBead'}), false);
  if (!D) return;
  const n = Math.round((2 * Math.PI * r) / 0.11);
  for (const s of [-1, 1]) for (let k = 0; k < n; k++){const axial=t+s*(w/2-.025),theta=(k+(s>0?.5:0))/n*Math.PI*2;if(stripHardwareClear(H,axial,theta,.008,.008))D.rivet(H.surface(axial,theta,r+.012,_m),.0075,.0035);}
}

/** MLI blanket band edges (taped lips), quilt tie-down buttons and a Velcro closure seam. */
export function mliBand(b, D, H, from, to, matName, { rho = H.r + 0.06, seamTheta = null, seg = 72 } = {}) {
  for (const [t, s] of [[from, -1], [to, 1]]) {
    const p = s > 0 ? [[rho - 0.004, -0.05], [rho + 0.012, -0.035], [rho + 0.012, 0.0], [rho - 0.02, 0.006]] : [[rho - 0.02, -0.006], [rho + 0.012, 0.0], [rho + 0.012, 0.035], [rho - 0.004, 0.05]];
    b.add(matName, stripSafeLathe(H,t,p,seg,{kind:'blanketEdge'}), false);
  }
  if (!D) return;
  const len = to - from;
  const na = Math.max(1, Math.round(len / 0.42)), nc = Math.round((2 * Math.PI * rho) / 0.5);
  const btn = matName === 'mliGold' ? COL.gold : matName === 'mliBlack' ? COL.black : COL.offWhite;
  for (let i = 0; i < na; i++) {
    const t = from + (i + 0.5) * len / na;
    for (let k = 0; k < nc; k++){const theta=(k+.5*(i%2))/nc*Math.PI*2;if(stripHardwareClear(H,t,theta,.016,.016))D.button(H.surface(t,theta,rho,_m),.016,.006,btn);}
  }
  if (seamTheta !== null) {
    // closure flap: a raised strip along the band with stitch buttons
    const M = H.surface((from + to) / 2, seamTheta, rho, _m2);
    D.part('mid', 'paint', COL.offWhite, 'bbox', M, 0, 0.004, 0, 0.05, 0.012, len - 0.08);
    const ns = Math.max(2, Math.round(len / 0.12));
    for (let i = 0; i < ns; i++) { _m.makeTranslation(0, 0.01, -len / 2 + 0.06 + i * (len - 0.12) / (ns - 1)); D.rivet(_m2.clone().multiply(_m), 0.006, 0.003, COL.gray); }
  }
}

/**
 * Curved MMOD (Whipple) shield panel template in hull-cylinder coordinates: (rho cos θ, t, rho sin θ) for
 * θ in [-arc/2, arc/2], t in [-len/2, len/2]; outer skin at rOut, edges folded down to rIn.
 */
export function shieldPanelGeo(rIn,rOut,arc,len,n=6){
  return foldedModuleShield(rIn,rOut,arc,len,{segments:n});
}

/** Common finite material geometry on all presets; only the fittings are culled.
 * These authored trays are not an impact-rated Whipple stack. */
export function shieldPanels(b,D,H,rows,from,{ph=1.7,gapT=.12,rOut=H.r+.115,rIn=H.r+.03}={}){
  const around=Math.round(2*Math.PI*H.r/1.05),arcFull=2*Math.PI/around,arc=arcFull-.04/H.r,rot=new THREE.Matrix4();
  H.shieldLayout=[];
  for(let row=0;row<rows;row++)for(let k=0;k<around;k++){
    const t=from+row*(ph+gapT)+ph/2,th=(k+.5*(row%2))*arcFull;
    const panel={a0:th-arc/2,a1:th+arc/2,t0:t-ph/2,t1:t+ph/2},pieces=moduleShieldPieces(H,panel,rOut);
    H.shieldLayout.push({row,k,panel,pieces,rOut,rIn});
    for(const piece of pieces){
      const a=piece.a1-piece.a0,len=piece.t1-piece.t0,c=(piece.a0+piece.a1)/2,ct=(piece.t0+piece.t1)/2;
      const g=shieldPanelGeo(rIn,rOut,a,len);
      g.userData.shieldPanel={...g.userData.shieldPanel,owner:H.name,row,k,piece:{...piece},rOut,rIn};
      _m.copy(H.frame).multiply(rot.makeRotationY(-c)).multiply(_m2.makeTranslation(0,ct,0));
      b.add('hullWhiteAged',g.applyMatrix4(_m));
      if(!D)continue;
      // Bound every head/washer and edge inset to its retained trim piece.
      const pw=a*rOut,edge=Math.min(.028,pw*.2,len*.2),rad=Math.min(.0075,pw*.09,len*.09),end=Math.min(.06,len*.2);
      for(let i=0;i<9;i++)for(const s of [-1,1])D.rivet(H.surface(ct-len/2+end+i*(len-2*end)/8,c+s*(a/2-edge/rOut),rOut,_m),rad,Math.min(.004,rad*.54));
      for(let i=1;i<5;i++)for(const s of [-1,1])D.rivet(H.surface(ct+s*(len/2-edge),c-a/2+i*a/5,rOut,_m),rad,Math.min(.004,rad*.54));
      const head=Math.min(.016,pw*.16,len*.12),inset=Math.min(.16,len*.25),washer=head*1.625;
      for(const s of [-1,1]){
        const M=H.surface(ct+s*(len/2-inset),c,rOut,_m);
        D.part('fine','metal',COL.steel,'disc8',M,0,0,0,washer,.004,washer);
        D.bolt(M,head,Math.min(.012,head*.75),COL.bare);
      }
      if(pw>.7&&len>1.1&&(k+row)%5===2)D.part('fine','paint',COL.gray,'box',H.surface(ct,c,rOut,_m),0,.002,.45,.09,.003,.05);
    }
  }
}

/**
 * Lathe profile wrapped onto a module's cylinder: profile [[d, h], ...] where d is the distance from the feature
 * centre along the hull surface and h the height above the hull (h < 0 sinks into it), around the point (t0, th0)
 * of HullFrame H. Hatch rims, hazard rings and window frames hug the curved hull this way instead of floating
 * off it like flat discs. Closed counter-clockwise profiles give closed solids (see latheAt).
 */
export function conformLatheAt(H, t0, th0, profile, seg = 48) {
  const g = latheAt(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), profile, seg);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    H.point(t0 + z, th0 + x / H.r, H.r + y, _v);
    p.setXYZ(i, _v.x, _v.y, _v.z);
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/**
 * Curved slab on a module hull: cylindrical shell sector centred at (t0, th0) spanning `w` metres around the hull
 * and `len` metres along it, between heights h0 and h1 above the hull (h0 < 0 sinks it in). Closed solid (six
 * faces) that hugs the curvature — rails, strips, curved covers.
 */
export function conformSlab(H, t0, th0, w, len, h0, h1, seg = 0) {
  const n = seg || Math.max(2, Math.ceil(w / 0.15));
  const pos = [], nor = [], uv = [], idx = [];
  const quad = (a, b, c, d, nx) => { const i0 = pos.length / 3; for (const p of [a, b, c, d]) pos.push(p.x, p.y, p.z); for (let k = 0; k < 4; k++) nor.push(nx[k].x, nx[k].y, nx[k].z); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); };
  const P = (i, tt, rh) => H.point(t0 + tt, th0 + (i / n - 0.5) * w / H.r, H.r + rh, new THREE.Vector3());
  const N = (i) => H.normal(th0 + (i / n - 0.5) * w / H.r, new THREE.Vector3());
  const ax = H.dir.clone(), L2 = len / 2;
  for (let i = 0; i < n; i++) {
    // top (outward) and bottom (inward)
    quad(P(i, -L2, h1), P(i + 1, -L2, h1), P(i + 1, L2, h1), P(i, L2, h1), [N(i), N(i + 1), N(i + 1), N(i)]);
    quad(P(i, L2, h0), P(i + 1, L2, h0), P(i + 1, -L2, h0), P(i, -L2, h0), [N(i).negate(), N(i + 1).negate(), N(i + 1).negate(), N(i).negate()]);
    // ends (along the axis)
    const nb = ax.clone().negate(), nf = ax.clone();
    quad(P(i, -L2, h0), P(i + 1, -L2, h0), P(i + 1, -L2, h1), P(i, -L2, h1), [nb, nb, nb, nb]);
    quad(P(i + 1, L2, h0), P(i, L2, h0), P(i, L2, h1), P(i + 1, L2, h1), [nf, nf, nf, nf]);
  }
  // sides (tangential)
  const tn = (i) => new THREE.Vector3().crossVectors(N(i), ax).normalize();
  const s0 = tn(0).negate(), s1 = tn(n);   // N x axis points toward increasing theta
  quad(P(0, L2, h0), P(0, -L2, h0), P(0, -L2, h1), P(0, L2, h1), [s0, s0, s0, s0]);
  quad(P(n, -L2, h0), P(n, L2, h0), P(n, L2, h1), P(n, -L2, h1), [s1, s1, s1, s1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  // fix the winding of every quad to agree with its normal (any orientation mistakes above become harmless)
  const p = g.attributes.position, nn = g.attributes.normal, I = g.index;
  const a = new THREE.Vector3(), b2 = new THREE.Vector3(), c = new THREE.Vector3(), fnorm = new THREE.Vector3();
  for (let k = 0; k < I.count; k += 3) {
    a.fromBufferAttribute(p, I.getX(k)); b2.fromBufferAttribute(p, I.getX(k + 1)); c.fromBufferAttribute(p, I.getX(k + 2));
    fnorm.subVectors(b2, a).cross(c.clone().sub(a));
    const vn = new THREE.Vector3().fromBufferAttribute(nn, I.getX(k));
    if (fnorm.dot(vn) < 0) { const t = I.getX(k + 1); I.setX(k + 1, I.getX(k + 2)); I.setX(k + 2, t); }
  }
  g.computeBoundingSphere();
  return g;
}

/** Bolted window frame ring (fasteners on the frame torus). */
export function windowBolts(D, H, t, theta, wr) {
  if (!D) return;
  boltCircle(D, H.surface(t, theta, H.r + 0.06, _m), wr + 0.06, 12, 0.0, 0.012, 0.009, COL.bare, 'fine', 0.13);
}

/** WIF socket / connector panel / vent at hull coordinates. */
export function hullWif(D, H, t, th, rho = H.r) { if (D) wif(D, H.surface(t, th, rho, new THREE.Matrix4())); }
export function hullConnectors(D, H, t, th, rho = H.r, seed = 0, w = 0.42, h = 0.3) { if (D) connectorPanel(D, H.surface(t, th, rho, new THREE.Matrix4()), w, h, 3, 2, seed); }
export function hullVent(D, H, t, th, rho = H.r, w = 0.4, d = 0.3) { if (D) vent(D, H.surface(t, th, rho, new THREE.Matrix4()), w, d); }
