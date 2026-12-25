import {Group,PointLight,Box3,Vector3} from 'three';
import {EarthAerodynamics} from '../world/EarthAerodynamics.js';
import {StationDockState} from './StationDockState.js';
import {OrbitalVehicle} from './OrbitalVehicle.js';
import {PilotFlight} from './PilotFlight.js';
import {OrbitalVehicleView} from './OrbitalVehicleView.js';
import {PilotAppContext} from './PilotAppContext.js';
import {InitialPilotSeat} from './InitialPilotSeat.js';
import {PilotCabinHatch} from './PilotCabinHatch.js';
import {createPilotCabinShell} from './PilotCabinShell.js';
import {createPilotCabinLayout} from './PilotCabinLayout.js';
import {createPilotHatchLeafView} from './PilotHatchLeafView.js';
import {createPilotHatchHinge} from './PilotHatchHinge.js';
import {createPilotHatchGrips} from './PilotHatchGrips.js';
import {createPilotHatchSeal} from './PilotHatchSeal.js';
import {createPilotRestraintMounts} from './PilotRestraintMounts.js';
import {createClosedPilotRestraint} from './PilotRestraintWebbing.js';
import {createPilotPropulsionView} from './PilotPropulsionView.js';
import {measureHardwareEnvelope} from './HardwareEnvelope.js';
import {pilotRcsPositions} from './PilotRcsLayout.js';
import {PilotStationClearance} from './PilotStationClearance.js';
import {createPilotCabinFurnishings} from './PilotCabinFurnishings.js';
import {PilotGripInteraction} from './PilotGripInteraction.js';
import {PilotInstrumentPower} from './PilotInstrumentPower.js';
import {PilotCabinAtmosphere,pilotCabinGasVolume} from './PilotCabinAtmosphere.js';
import {measurePilotVestibuleHardware} from './PilotVestibuleHardwareVolume.js';
import {measureClosedPilotVestibule} from './PilotVestibuleGeometry.js';
import {PilotPressureLink} from './PilotPressureLink.js';
import {PilotVestibuleInventory} from './PilotVestibuleInventory.js';
import {PilotVestibuleOpening} from './PilotVestibuleOpening.js';
import {createPilotMateCollar,PILOT_MATE_COLLAR,PILOT_MATE_CAPTURE,PILOT_MATE_RETURN} from './PilotMateCollar.js';

/** Source scenario entry before the first App RAF. This composes actual cabin,
 * closed initial restraint, live vehicle/clock and an exclusively owned port.
 * It is not station boarding. Dry force-matched propulsion construction is
 * present; free flight is checked against station proxies before accepting its
 * numerical steps. Impact response, feeds/loads and High/native remain. */
export function startSeatedPilotScenario(app){
  if(!app.ready||app.frameCount!==0||app.pilotContext||app.params.get('scenario')!=='orbital-pilot'||!app.universe.isStationFrame)throw new Error('Seated flight can only initialize a new unrendered scenario');
  const initial=app.pilotInitialPort,port=initial?.port,h1=app.station.interior?.h1Hatch;
  if(!initial?.owned||port.id!=='H1'||!h1?.model.departureSafe)throw new Error('The new flight requires its reserved real H1 and closed station hatch');
  app.setMode('observer');app.player.state.suited=false;app.player.suit.setVisible(false);
  const gravity=(r,t,out)=>app.universe.accelerationEci(r,t,out),bootstrap=app.orbit.maneuver.ensureDynamicTrajectory(app.time.sim,gravity);
  if(!bootstrap.ok)throw new Error('Station coast could not initialize');app.orbit.update(app.time.sim);app.universe.update();
  const provider=new StationDockState({orbit:app.orbit,port}),hardware=new Group();hardware.name='SeatedPilotShip';
  const hatch=new PilotCabinHatch(),shell=createPilotCabinShell({ctx:app.ctx}),leaf=createPilotHatchLeafView(hatch),hinge=createPilotHatchHinge(hatch),grips=createPilotHatchGrips(hatch),seal=createPilotHatchSeal(hatch);
  hatch.registerMovingParts([...hinge.localMovingParts,...grips.localMovingParts]);
  const mateCollar=createPilotMateCollar();hardware.add(shell.group,leaf.group,hinge.group,grips.group,seal.group,mateCollar.group);
  const layout=createPilotCabinLayout({hatchColliders:hatch.colliders}),furnishings=createPilotCabinFurnishings(layout,{ctx:app.ctx});hardware.add(furnishings.group);
  const mounts=createPilotRestraintMounts(layout,{ctx:app.ctx});hardware.add(mounts.group);layout.solids.push(...mounts.colliders);
  const restraint=createClosedPilotRestraint({mounts,seat:layout.seats[0],ctx:app.ctx});hardware.add(restraint.group);
  const lamp=new PointLight(0xd6e5ff,3,5,2);lamp.name='PilotCabinLamp';lamp.position.set(0,.9,-1.5);lamp.castShadow=false;hardware.add(lamp);
  const dimensions=new Box3().setFromObject(shell.group).getSize(new Vector3()).toArray();
  const aerodynamics=new EarthAerodynamics({epochMs:app.time.epochMs,dimensionsM:dimensions,surfaceGrid:app.earth.surface.grid});
  const vehicle=new OrbitalVehicle({gravity,environmentForce:aerodynamics.force,rcs:{positionsM:pilotRcsPositions()}}),propulsion=createPilotPropulsionView({vehicle,cabinShell:shell,ctx:app.ctx});hardware.add(propulsion.group);
  // The same closed hardware is presented and measured; no nominal radius.
  const envelope=measureHardwareEnvelope(hardware),{radiusM,vertices}=envelope,lease=initial.claim({vehicle,dockProvider:provider,bodyRadiusM:radiusM});
  let crew=null,view=null,context=null,pressureLink=null;
  const closedMate=()=>hatch.departureSafe&&h1.model.departureSafe&&(!pressureLink||pressureLink.departureSafe);
  const safe=()=>closedMate()&&restraint.buckle.model.captured&&lease.owned&&(!crew||crew.safe);
  // Both actual leaves must stay closed. Opening pressure/seal authority and
  // crew transfer remain unavailable here; InitialPilotSeat prevents disposal.
  lease.bindTransferGuard(initial,closedMate);
  try{
    // H1's external equipment interrupts the wider approach cone. Its assist
    // owns only the close region; outer approach remains manually piloted.
    const flight=new PilotFlight({vehicle,readDockState:provider.read.bind(provider),time:app.time.sim,releaseStrokeM:PILOT_MATE_COLLAR.releaseStrokeM,readDepartureSafe:safe,captureConfig:PILOT_MATE_CAPTURE,readCaptureSafe:safe,returnConfig:PILOT_MATE_RETURN});
    crew=new InitialPilotSeat({app,flight,layout,restraint,hatch});view=new OrbitalVehicleView({vehicle,object:hardware,scene:app.nearScene});
    const vestibuleDesign=measureClosedPilotVestibule({port,stationHatch:h1,shipHatch:hatch});
    const vestibuleHardware=measurePilotVestibuleHardware({design:vestibuleDesign,shipHatch:hatch,hinge,grips});
    const instrumentPower=new PilotInstrumentPower({time:flight.time});
    const gasVolume=pilotCabinGasVolume(),atmosphere=new PilotCabinAtmosphere({time:flight.time,volumeM3:gasVolume.effectiveM3,crewCount:1}),gasSample={},hatchEnvironment={};
    const closure={portOwned:true,shipClosed:true,stationClosed:true};
    const readClosure=()=>{closure.portOwned=lease.owned;closure.shipClosed=hatch.departureSafe;closure.stationClosed=h1.model.departureSafe;return closure;};
    const vestibuleOpening=new PilotVestibuleOpening({design:vestibuleDesign,hardware:vestibuleHardware,flight,readClosure});
    // Authored pre-departure preparation: the real closed passage was evacuated.
    // This explicit zero inventory is never inferred from missing data. Opening
    // the mate invalidates the fixed-volume state; capture does not refill it.
    const vestibuleInventory=new PilotVestibuleInventory({hardware:vestibuleHardware,time:flight.time,flight,readClosure,openingGeometry:vestibuleOpening,initialGas:{pressurePa:0,temperatureK:293.15,oxygenFraction:.2095,co2Fraction:.0004}});
    pressureLink=new PilotPressureLink({cabin:atmosphere,vestibuleInventory});
    // One actual seated pilot; the second empty seat is not another consumer.
    // Initial gas does not certify the mate seal or an installed bypass valve.
    // Keep hatch pressure authority closed until those systems are connected.
    hatch.readEnvironment=()=>{atmosphere.writeState(gasSample);hatchEnvironment.cabinPressurePa=atmosphere.owned&&gasSample.time===vehicle.time?gasSample.pressurePa:NaN;hatchEnvironment.vestibulePressurePa=NaN;hatchEnvironment.docked=flight.phase==='docked'&&lease.owned;hatchEnvironment.mateSealed=false;return hatchEnvironment;};
    context=new PilotAppContext({app,flight,view,portLease:lease,eyeBodyM:crew.eyeBodyM,lookBody:crew.lookBody,crew,instrumentPower,atmosphere,pressureLink});
    context.aerodynamics=aerodynamics;
    // Establish one coherent render/actor pose before APP_READY is exposed.
    context.requestFrame();app.universe.update();context.present();
    if(context.fault)throw new Error(context.fault);
    furnishings.bind(flight,context.driver.controls,()=>context.fault,{power:instrumentPower,lamp,atmosphere});furnishings.refresh();app.modules.push(furnishings);
    context.gripInteraction=new PilotGripInteraction({context,hardware,furnishings});
    return{context,flight,vehicle,view,lease,crew,hatch,layout,restraint,mounts,hardware,provider,bootstrap,radiusM,vertices,envelope,propulsion,furnishings,instrumentPower,atmosphere,pressureLink,vestibuleInventory,vestibuleOpening,mateCollar,gasVolume,vestibuleDesign,vestibuleHardware,clearance:null,
      finalizeWorldBindings(){
        if(this.clearance||app.frameCount!==0)throw new Error('Seated world bindings can only finalize once before the first frame');
        // Ready handlers register the actual observatory pressure hull. Snapshot
        // the complete registry after those handlers, before any live movement.
        this.clearance=new PilotStationClearance({app,flight,hardware});context.stationClearance=this.clearance;
      }};
  }catch(error){
    // A failed initial condition never enters the game loop or leaves a lease.
    // Once attached, preserve the owner for diagnosis rather than discard it.
    if(!context){view?.dispose();if(port.pilotLease===lease){port.occupant=null;port.reserved=false;delete port.pilotLease;lease.active=false;lease.state='released';}propulsion.dispose();restraint.dispose();mounts.dispose();furnishings.dispose();for(const resource of[shell,leaf,hinge,grips,seal,mateCollar])resource.dispose();}
    throw error;
  }
}
