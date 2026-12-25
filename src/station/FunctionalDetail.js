import * as THREE from 'three';
import { offset, rot } from './interior/Mesh.js';

/** Count real hardware by function, independently of the number of triangles used to draw it. */
export function detailLedger(scope) {
  return { schema: 'functional-detail-v1', scope, baselineCoverage: 'enumerated-categories-only',
    baseline: {}, added: {}, closedAssemblies: 0, attachmentInterfaces: 0 };
}

export function countDetail(ledger, category, count = 1, baseline = false) {
  const target = baseline ? ledger.baseline : ledger.added;
  target[category] = (target[category] || 0) + count;
}

const point = (M,x,y,z) => new THREE.Vector3(x,y,z).applyMatrix4(M);

/** Captive screw and its washer share an axis and touch their supporting panel. */
export function captiveFastener(K, M, x, y, z = .013, radius = .009) {
  const W = K.W, F = rot(offset(M,x,y,z),'x',Math.PI/2), s = K.set;
  W.cyl(s+'metal',F,radius*1.45,radius*1.45,.003,8,0x676d72);
  W.cyl(s+'metal',offset(F,0,.003,0),radius,radius,.006,6,0xb5bbc0);
  // A physical dark drive slot remains legible at hand distance without a new decal material.
  W.box(s+'paint',offset(M,x,y,z+.0065),radius*1.25,.0025,.0015,0x34393d);
  if(K.functionalDetail) countDetail(K.functionalDetail,'captiveFasteners');
}

/** ISPR mounting hardware, kept behind existing handles rather than narrowing the floating aisle. */
export function rackAttachments(K, M, type, w, h) {
  const L=K.functionalDetail;
  if(L){countDetail(L,'rackFrames',1,true);countDetail(L,'rackFacePanels',1,true);}
  if(K.lite) return;
  const W=K.W,s=K.set;
  for(const sx of [-1,1]){
    // Three captive fixings per side connect the front frame to its slide rail.
    const x=sx*(w/2-.012);
    W.box(s+'metal',offset(M,x,0,-.035),.032,h-.08,.045,0x858d94);
    for(const y of [-h*.42,0,h*.42])captiveFastener(K,M,x,y,.0115,.009);
    for(const sy of [-1,1]){
      W.box(s+'metal',offset(M,sx*(w/2-.055),sy*(h/2-.08),-.040),.085,.11,.065,0x858c92);
      if(L)countDetail(L,'rackMountingShoes');
    }
    if(L)countDetail(L,'rackSlideRails');
  }
  const powered=['power','expA','expB','expC','eclss','co2','water','med','glovebox','ru','ruB','prop'].includes(type);
  if(!powered)return;
  const y=-h/2+.19;
  // Closed bulkhead connector enclosure: its back overlaps the rack face by 2 mm.
  W.chamferBox(s+'paint',offset(M,0,y,.021),.30,.095,.046,.006,0x6c7780);
  for(const x of [-.085,.085]){
    const F=rot(offset(M,x,y,.056),'x',Math.PI/2);
    W.cyl(s+'metal',F,.018,.018,.026,8,0x969da3);
    W.cyl(s+'paint',offset(F,0,.014,0),.012,.012,.003,8,0x24292d);
    W.tube(s+'paint',[point(M,x,y-.025,.050),point(M,x,y-.065,.054),point(M,x*1.25,y-.09,.002)],.0055,5,0x353b40);
    if(L){countDetail(L,'bulkheadConnectors');countDetail(L,'terminatedCableJumpers');}
  }
  for(const x of [-.133,.133])captiveFastener(K,M,x,y,.0455,.0055);
  if(L){countDetail(L,'connectorEnclosures');L.closedAssemblies++;L.attachmentInterfaces++;}
}

/** Closed, removable service-deck lid with attached hinges/latches and defined load paths. */
export function serviceLidDetails(K, M, width, depth) {
  if(K.lite)return;
  const W=K.W,s=K.set,L=K.functionalDetail;
  // Lid face frame uses +Z outward, allowing the same details on floors or bulkheads.
  for(const sx of [-1,1])for(const sy of [-1,1])captiveFastener(K,M,sx*(width/2-.065),sy*(depth/2-.065),.0015,.010);
  for(const sx of [-1,1]){
    const x=sx*(width/2-.11);
    W.box(s+'metal',offset(M,x,-depth/2+.04,.011),.12,.035,.022,0x888f94);
    W.box(s+'metal',offset(M,x,depth/2-.04,.012),.065,.050,.024,0x727c84);
    W.box(s+'paint',offset(M,x,depth/2-.04,.025),.036,.022,.004,0x343a3f);
    if(L){countDetail(L,'lidHinges');countDetail(L,'flushLatches');}
  }
  if(L){countDetail(L,'serviceLids');L.closedAssemblies++;L.attachmentInterfaces++;}
}
