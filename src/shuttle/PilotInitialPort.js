import {PilotPortLease} from './PilotPortLease.js';

/** Reserve the authored H1 home port BEFORE traffic is initially placed in a
 * NEW seated scenario. This is not acquisition of an occupied live port. The
 * existing Traffic/Ships reservation checks choose their own other starts.
 * Only the ready, still-unrendered same world may consume it into a real lease. */
export class PilotInitialPort{
  constructor(app){
    if(!app||app.ready||app.frameCount!==0||app.ships||app.pilotInitialPort||app.pilotContext||app.params?.get('scenario')!=='orbital-pilot')throw new Error('Initial pilot port requires a new pilot world before traffic placement');
    const port=app.station?.dockingPorts?.find(p=>p.id==='H1');
    if(!port||port.occupant||port.reserved||port.pilotLease||port.pilotInitialReservation)throw new Error('Initial H1 is already owned or unavailable');
    this.app=app;this.port=port;this.state='reserved';this.lease=null;port.reserved=true;port.pilotInitialReservation=this;
  }
  get owned(){return this.state==='reserved'&&this.port.pilotInitialReservation===this&&this.port.reserved===true&&!this.port.occupant&&!this.port.pilotLease;}
  claim({vehicle,dockProvider,bodyRadiusM}={}){
    const a=this.app,p=this.port;if(!this.owned||a.pilotInitialPort!==this||!a.ready||a.frameCount!==0||a.pilotContext||a.params.get('scenario')!=='orbital-pilot')throw new Error('Initial H1 reservation was lost, consumed or entered after the first frame');
    // Synchronous ownership transition. A rejected physical lease restores only
    // our still-owned reservation, never a foreign occupant or a running craft.
    p.reserved=false;let lease;
    try{lease=new PilotPortLease({port:p,vehicle,dockProvider,bodyRadiusM,id:'seated-pilot'});}
    catch(error){if(p.pilotInitialReservation===this&&!p.occupant&&!p.pilotLease)p.reserved=true;throw error;}
    this.lease=lease;this.state='claimed';delete p.pilotInitialReservation;return lease;
  }
}
