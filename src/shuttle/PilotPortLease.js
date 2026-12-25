import {Vector3} from 'three';
import {DockPortState} from './DockPortState.js';

/** Exclusive occupation/reservation of one existing static station port. This
 * does not create docking forces, reserve an approach volume or capture a ship.
 * The owner supplies a conservative closed-hardware sphere about the real CoM.
 * A home port may remain reserved throughout a mission; release is explicit and
 * requires the whole sphere to clear the moving port plane by the given margin. */
export class PilotPortLease{
  constructor({port,vehicle,dockProvider,bodyRadiusM,clearanceM=.5,id='pilot-prototype'}={}){
    if(!port?.position?.isVector3||!port.approachAxis?.isVector3||!vehicle?.r?.isVector3||dockProvider?.portId!==port.id||typeof dockProvider.read!=='function'||!Number.isFinite(dockProvider.comOffsetM)||dockProvider.comOffsetM<=0||!Number.isFinite(bodyRadiusM)||bodyRadiusM<=0||!Number.isFinite(clearanceM)||clearanceM<0||typeof id!=='string'||!id)throw new RangeError('Invalid physical pilot port lease');
    if(port.pilotLease||port.occupant||port.reserved)throw new Error('Station port is occupied or reserved');
    this.port=port;this.vehicle=vehicle;this.dockProvider=dockProvider;this.bodyRadiusM=bodyRadiusM;this.clearanceM=clearanceM;
    // No legacy traffic group: Ships.shipAt must not return this as a spline ship.
    this.owner={id,type:'physical-pilot',size:'small'};this.active=true;this.state='docked';this.lastClearanceM=NaN;this._transferOwner=null;this._readTransferSafe=null;
    this._pose=new DockPortState();this._delta=new Vector3();port.pilotLease=this;port.occupant=this.owner;port.reserved=false;
  }
  get owned(){return this.active&&this.port.pilotLease===this&&(this.state==='docked'?this.port.occupant===this.owner&&!this.port.reserved:(this.state==='departing'||this.state==='capturing')&&!this.port.occupant&&this.port.reserved===true);}
  assertOwnership(){if(!this.owned)throw new Error('Physical pilot port ownership was lost');}
  bindTransferGuard(owner,readSafe){this.assertOwnership();if(!owner||typeof readSafe!=='function'||this._transferOwner)throw new Error('Crew transfer guard is invalid or already owned');this._transferOwner=owner;this._readTransferSafe=readSafe;}
  get transferSafe(){if(!this._transferOwner)return true;try{return this._readTransferSafe()===true;}catch{return false;}}
  clearTransferGuard(owner){if(this._transferOwner!==owner||!this.transferSafe)return false;this._transferOwner=null;this._readTransferSafe=null;return true;}
  validateFlight(flight){
    if(flight?.vehicle!==this.vehicle)throw new Error('Port lease and physical flight disagree');
    if(!this.active){if(this.state==='released'&&flight.phase==='free')return;throw new Error('Pilot port lease is inactive');}
    this.assertOwnership();
  }
  beginDeparture(flight){
    this.validateFlight(flight);if(flight.phase!=='free')return false;
    if(this.state==='departing'||this.state==='released')return true;
    this.port.occupant=null;this.port.reserved=true;this.state='departing';return true;
  }
  beginCapture(flight){this.validateFlight(flight);if(flight.phase!=='capturing'||!(this.state==='departing'||this.state==='capturing'))throw new Error('Capture requires this owned returning port');this.state='capturing';}
  finishCapture(flight){this.validateFlight(flight);if(flight.phase!=='docked'||this.state!=='capturing'||!flight.capture?.complete)throw new Error('Port occupation requires completed finite hard capture');this.port.occupant=this.owner;this.port.reserved=false;this.state='docked';}
  releaseWhenClear(){
    if(!this.active)return this.state==='released';this.assertOwnership();if(!this.transferSafe||this.state!=='departing'||!this.vehicle.initialized)return false;
    const p=this._pose;p.r.set(NaN,NaN,NaN);p.outwardEci.set(NaN,NaN,NaN);this.dockProvider.read(this.vehicle.time,p);
    if(!Number.isFinite(p.r.x)||!Number.isFinite(p.r.y)||!Number.isFinite(p.r.z)||!Number.isFinite(p.outwardEci.lengthSq())||Math.abs(p.outwardEci.lengthSq()-1)>1e-8)throw new Error('Invalid port clearance state');
    this.lastClearanceM=this._delta.subVectors(this.vehicle.r,p.r).dot(p.outwardEci)*1000+this.dockProvider.comOffsetM-this.bodyRadiusM;
    if(!Number.isFinite(this.lastClearanceM)||this.lastClearanceM<this.clearanceM)return false;
    this.port.reserved=false;delete this.port.pilotLease;this.active=false;this.state='released';return true;
  }
  releaseDocked(flight){
    this.validateFlight(flight);if(flight.phase!=='docked'||this.state!=='docked')throw new Error('Only a docked removed diagnostic may release its occupied port');
    if(!this.transferSafe)throw new Error('Crew transfer hatch must be closed and locked before removing its mate');
    this.port.occupant=null;this.port.reserved=false;delete this.port.pilotLease;this.active=false;this.state='released';
  }
}
