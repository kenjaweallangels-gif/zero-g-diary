// Authored microgravity drawer and finite personal load, not a replica of certified ISS hardware.
export const PERSONAL_STOWAGE=Object.freeze({x:-.15,y:-.659,z:-.66,width:.96,height:.205,depth:.32,
 sheet:.001,travel:.18,drawerWidth:.91,drawerHeight:.168,drawerDepth:.29,drawerCenterZ:.0065,drawerFloorY:-.078,
 movingCenterZ:.028,movingCenterY:-.003,movingHalfWidth:.463,movingHalfHeight:.088,movingHalfDepth:.169,frictionN:9});

// Authored packed personal load; mass includes each protective pouch. Opening does not generate stock.
export const PERSONAL_LOAD=Object.freeze([
 Object.freeze({code:'CL01',name:'Сменная одежда',massKg:2.0,x:-.3175,width:.22,height:.135,depth:.245}),
 Object.freeze({code:'HY01',name:'Гигиенический набор',massKg:.70,x:-.0825,width:.20,height:.125,depth:.235}),
 Object.freeze({code:'PN01',name:'Личные вещи',massKg:.35,x:.1325,width:.18,height:.115,depth:.225}),
 Object.freeze({code:'DC01',name:'Документы',massKg:.50,x:.3375,width:.18,height:.065,depth:.225}),
]);

/** Nominal extra travelling hardware mass, separate from the old pouch/payload
 * estimates. Ideal aluminium plates, steel screws, polymer feet and authored
 * 12g for two tapes; not measured material densities or an adhesion/strength test. */
export function personalCarrierHardwareMassKg(item){
 const roundedLoss=(4-Math.PI)*.002**2;
 const plate=((item.width+.016)*(item.depth+.038)-roundedLoss-8*Math.PI*.0015**2)*.0012*2700;
 const clamps=4*(.040*.016-roundedLoss-2*Math.PI*.0015**2)*.003*2700;
 const screws=8*Math.PI*(.002**2*.003+.0013**2*.006)*7850;
 const feet=4*.016*.005*.016*1100,patches=4*.016*.0005*.016*500;
 return plate+clamps+screws+feet+patches+.012;
}
