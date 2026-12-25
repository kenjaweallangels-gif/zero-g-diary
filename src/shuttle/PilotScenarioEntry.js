const PRESENTATION_KEYS=Object.freeze(['quality','pr','minh','governor','ao','nolock','shot']);

/** An explicit NEW world, never a seek or a handoff of a flying vehicle.
 * Do not carry observer/body/UTC/traffic/interior overrides into the reserved H1
 * start. Keep only presentation/input settings, including deterministic QA. */
export function pilotScenarioSearch(search){
  const current=new URLSearchParams(search),next=new URLSearchParams();
  for(const key of PRESENTATION_KEYS)if(current.has(key))next.set(key,current.get(key));
  next.set('scenario','orbital-pilot');next.set('autostart','1');next.set('t','600');next.set('timescale','1');return next.toString();
}
export function pilotScenarioEntryAllowed(app){return app?.ready===true&&app.pilotContext==null;}
