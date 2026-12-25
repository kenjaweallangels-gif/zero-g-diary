// Save-time domain checks only. These helpers never change a live model or repair input.
export function checkpointRange(value,min,max,fail){if(!Number.isFinite(value)||value<min||value>max)fail();}
export function checkpointCounter(value,fail){if(!Number.isSafeInteger(value)||value<0)fail();}
export function checkpointFixed(state,model,keys,fail){for(const key of keys)if(state[key]!==model[key])fail();}
export function checkpointBooleans(state,keys,fail){for(const key of keys)if(typeof state[key]!=='boolean')fail();}
export function checkpointActuator(data,model,fail){
 if(!data||['min','max','maxSpeed','maxAcceleration','response'].some(key=>data[key]!==model[key]))fail();
 checkpointRange(data.position,model.min,model.max,fail);checkpointRange(data.target,model.min,model.max,fail);
 checkpointRange(data.velocity,-model.maxSpeed-1e-9,model.maxSpeed+1e-9,fail);if(typeof data.moving!=='boolean')fail();
}
export function checkpointNear(actual,expected,fail){
 if(!Number.isFinite(actual)||!Number.isFinite(expected)||Math.abs(actual-expected)>1e-7+1e-8*Math.max(1,Math.abs(actual),Math.abs(expected)))fail();
}
