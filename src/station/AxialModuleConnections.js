// Existing axial backbone; radial interfaces remain under their own geometry gates.
export const AXIAL_MODULE_PAIRS=Object.freeze([
 ['logistics','node1'],['node1','lab'],['lab','node2'],['node2','hab2'],['hab2','node3'],['node3','service'],
].map(pair=>Object.freeze(pair)));
export function isAxialModuleEnd(name,end){
 if(![-1,1].includes(end))throw Error('Invalid module end');
 return AXIAL_MODULE_PAIRS.some(([left,right])=>end===1?left===name:right===name);
}
