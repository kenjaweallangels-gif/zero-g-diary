#include "FlightCore.h"
#include "PilotSealSection.h"
#include "StationCoastReference.h"
#include <cstdlib>
#include <iostream>
using namespace AuroraSim;
int main(){
    int failures=0;auto check=[&](bool ok,const char* label){if(!ok){std::cerr<<"FAIL "<<label<<'\n';failures++;}};
    check(driftRatio(2.,60.,0.,21.,false)==1.,"vacuum preserves velocity");
    const double ratio60=driftRatio(2.,60.,101.325,21.,false);
    double driftSpeed=2.;
    for(int i=0;i<3600;++i)driftSpeed*=driftRatio(driftSpeed,1./60.,101.325,21.,false);
    check(ratio60>0.&&ratio60<1.&&std::abs(driftSpeed-2.*ratio60)<1.e-10,"air drag timestep invariance");
    check(driftRatio(2.,60.,50.,21.,false)>ratio60,"thinner air reduces drag");
    check(tetherTensionN(.1,2.)==320.&&tetherTensionN(.1,-2.)==0.&&
        tetherTensionN(0.,2.)==0.&&tetherTensionN(8.,2.)==2500.,"unilateral damped tether");
    CrewVitalSigns crew;
    for(int i=0;i<1200;++i)crew.step(.05,.05,0.,0.,0.,false,false,false);
    check(std::abs(crew.bpm-62.)<.001&&crew.effort==0.,"wearer's resting pulse settles at the issued baseline");
    for(int i=0;i<600;++i)crew.step(.05,.05,1.6,.09,3.,true,false,false);
    check(crew.effort==1.&&crew.bpm>125.&&crew.bpm<140.,"loaded EVA and a taut lifeline raise the pulse into the audible range");
    const auto working=crew;crew.step(0.,.1,0.,0.,0.,false,false,false);
    check(working.bpm==crew.bpm&&working.effort==crew.effort,"pause freezes the wearer's physiological response");
    for(int i=0;i<2400;++i)crew.step(.05,.05,0.,0.,0.,false,false,false);
    check(crew.effort==0.&&std::abs(crew.bpm-62.)<.001,"pulse and workload recover after exertion ends");
    auto field=CoastReference::field();
    StationCoast path;path.gravity=&field;
    double worstKm=0.,worstKmps=0.;
    for(const auto& row:CoastReference::samples){
        if(path.epoch()!=row.start)path.restore(row.start);
        const auto actual=path.sample(row.t);
        worstKm=std::max(worstKm,length(sub(actual.r,row.state.r)));
        worstKmps=std::max(worstKmps,length(sub(actual.v,row.state.v)));
    }
    std::cout<<"Source numerical coast position residual km "<<worstKm<<" velocity residual km/s "<<worstKmps<<"\n";
    check(worstKm<1.e-7&&worstKmps<1.e-9,"station coast follows the independent shared-ECI source including page boundaries and backwards samples");
    for(double start:{0.,600.}){
        path.restore(start);const auto seed=path.sample(start);
        const auto prior=path.sample(start-.1);
        check(length(sub(prior.r,stationState(start-.1).r))<1e-12&&length(sub(seed.v,stationState(start).v))<1e-12,
            "coast onset retains the already accepted position and velocity and preserves earlier history");
        const auto anchored=attachedState(start,{},&path);
        check(length(sub(anchored.v,seed.v))<1e-12,"docked frame includes no spurious precession impulse at the numerical seed");
        auto body=seed;
        integrate(body,70.,{},start,&field);
        const auto match=path.sample(start+70.);
        check(length(sub(body.r,match.r))<1e-9,"an unpowered body at the station centre coasts with the station at either campaign epoch");
        Flight craft;craft.coast=&path;craft.resetSealed(start);craft.undock(start);craft.dampRotation=false;
        const auto before=craft.relativeDock(start);
        craft.advance(start,70.,{});
        const double separation=length(craft.relativeDock(start+70.).positionM);
        std::cout<<"Coast from "<<start<<" s after 70 s: displacement m "<<separation<<" fuel kg "<<craft.fuelKg<<"\n";
        check(craft.fuelKg==1800.&&separation<1.5&&
              length(before.positionM)<.0001,"unpowered released H1 and station share gravity without consuming fuel or attaching the craft");
    }
    SuitJets pack;
    // Independently sampled EvaPhysics.thrust, including the partial last burn.
    for(const auto& sample:std::array<std::array<double,4>,5>{{
        {4,1,1.,.9977777777777778},{3,3,2.25,.9927777777777778},{0,3,0.,.9927777777777778},
        {1790,1,446.75,0.},{6,3,0.,0.}}}){
        const double deltaV=pack.burn(sample[0],sample[1]);
        check(std::abs(deltaV-sample[2])<1e-9&&std::abs(pack.reserve-sample[3])<1e-12,
            "suited normal/boost thrust conserves the reference extended reserve");
    }
    auto energy=[](State s){const double r=length(s.r),z=s.r.z/r;return dot(s.v,s.v)/2-MuEarth/r*(1-J2*std::pow(EarthEquatorialRadiusKm/r,2)*.5*(3*z*z-1));};
    State a=stationState(600),b=a;const double e0=energy(a),hz0=cross(a.r,a.v).z;
    for(int i=0;i<5600;i++)integrate(a,1);
    for(int i=0;i<11200;i++)integrate(b,.5);
    check(std::abs((energy(a)-e0)/e0)<1e-10,"one-orbit J2 energy conservation");
    check(std::abs((cross(a.r,a.v).z-hz0)/hz0)<1e-10,"axial angular momentum conservation");
    check(length(sub(a.r,b.r))<1e-6,"substep convergence under 1 mm per orbit");
    const auto f=stationFrame(600);check(std::abs(dot(f.x,f.y))<1e-14&&length(sub(cross(f.x,f.y),f.z))<1e-14,"LVLH orthonormal frame");
    for(double epoch:{600.,3300.}){
        const auto local=stationFrame(epoch);
        const auto port=dockAttitude(local);
        const auto turned=product(port,{0,std::sin(Pi/4),0,std::cos(Pi/4)});
        const auto portForward=manualRcsForce({0,0,-1},port,false);
        const auto bodyForward=manualRcsForce({0,0,-1},turned,false);
        check(length(sub(portForward,mul(local.x,-400)))<1e-9
            &&length(sub(bodyForward,mul(local.z,400)))<1e-9,"port and yawed craft give distinct ECI manual translations");
        check(std::abs(length(manualRcsForce({1,1,-1},turned,true))-40)<1e-10,"precise diagonal respects total RCS demand");
    }
    Flight ship;ship.reset(600);const auto docked=ship.state;ship.undock(600);check(length(sub(docked.v,ship.state.v))==0,"undocking preserves inertial velocity");
    ship.advance(600,10,ueDirectionToEci({800,0,0},f));check(ship.fuelKg<1800&&ship.fuelKg>1790,"finite propellant consumption");
    check(!ship.tryDock(610),"reject distant or fast docking");
    Flight display;
    display.reset(600);
    const auto face=dockPose(600,display.dockCm);
    const auto aligned=cockpitReadout(display,face);
    check(aligned.rangeM==0&&aligned.closingMps==0&&std::abs(aligned.pitchDeg)<1e-12,
        "aligned physical port reads zero");
    display.state.r=add(face.state.r,mul(face.outward,.002));
    display.state.v=add(face.state.v,mul(face.outward,-.0003));
    display.attitude=product(face.attitude,{0,0,std::sin(Pi/12),std::cos(Pi/12)});
    const auto offset=cockpitReadout(display,face);
    check(std::abs(offset.rangeM-2.)<1e-8&&std::abs(offset.closingMps-.3)<1e-8
        &&std::abs(offset.bankDeg+30.)<1e-9,"instrument reads actual port displacement, speed and bank");
    display.attitude=product(face.attitude,{std::sin(Pi/4),0,0,std::cos(Pi/4)});
    const auto pole=cockpitReadout(display,face);
    check(std::abs(pole.pitchDeg-90)<1e-5&&!std::isfinite(pole.yawDeg)&&!std::isfinite(pole.bankDeg),
        "pointing pole marks undefined heading and bank");
    display.advance(600,3600,{});
    const double afterHour=display.instruments.remainingWh;
    check(std::abs(afterHour-(600.-56./.9))<1e-9,"parked cockpit consumes energy over elapsed simulation time");
    display.instruments.enabled=false;
    display.advance(4200,3600,{});
    check(!display.instruments.online()&&display.instruments.remainingWh==afterHour,"isolated bus stays off");
    display.instruments.enabled=true;
    display.advance(7800,86400,{});
    check(display.instruments.remainingWh==0&&!display.instruments.online(),"exhausted bus cuts display and lamp power");
    PilotLever lever;
    check(std::abs(lever.advance(1.,1.,false)-.125)<1e-12&&lever.position==.25,
        "main lever integrates its linear ramp over accepted time");
    lever.position=.97;
    check(std::abs(lever.advance(1.,1.,false)-.9982)<1e-12&&lever.position==1.,
        "impulse includes saturation during the interval");
    lever.target=.2;
    const double averaged=lever.advance(4.,0.,false);
    PilotLever subdivided;subdivided.position=1.;subdivided.target=.2;
    double integrated=0;
    for(int i=0;i<240;++i)integrated+=subdivided.advance(1./60,0.,false)/60.;
    check(std::abs(4*averaged-integrated)<1e-12&&std::abs(subdivided.position-.2)<1e-12,
        "target lever gives identical impulse across 60 Hz and a saturated long step");
    lever.advance(1.,1.,true);
    check(!lever.target&&std::abs(lever.position-.225)<1e-12,"precision keyboard override moves lever at one tenth rate");
    RigidVehicle stabilised;
    stabilised.state=stationState(600);
    stabilised.heldAttitude=Quaternion{0,0,std::sin(.08),std::cos(.08)};
    const auto angleToHold=[&](){return length(rotationVector(product(conjugate(stabilised.attitude),*stabilised.heldAttitude)));};
    const double startingAngle=angleToHold();
    stabilised.step(40.,{});
    check(angleToHold()<startingAngle*.01&&stabilised.fuelKg<1800.,
        "inertial attitude hold converges through finite propellant RCS torques");
    Flight returning;
    returning.undock(610);
    const auto port=dockPose(610,returning.dockCm);
    returning.state.r=add(port.state.r,mul(port.outward,-.00001));
    check(!returning.tryDock(610),"reject acquisition from behind the interface");
    check(!returning.startGuide(610),"return guide rejects the far side of the H1 plane");
    returning.state.r=add(port.state.r,mul(port.outward,.0205));
    check(!returning.startGuide(610),"return guide rejects distances beyond the local corridor");
    returning.state.r=add(port.state.r,mul(port.outward,.0139));
    returning.state.v=add(port.state.v,mul(port.outward,.001035));
    check(!returning.startGuide(610)&&!returning.returnGuiding,"outward departure needs more braking distance than remains in the H1 corridor");
    returning.state.r=add(port.state.r,mul(port.outward,.0002));
    returning.state.v=add(port.state.v,mul(port.outward,-.00035));
    check(!returning.startGuide(610),"inbound high-speed approach cannot stop before crossing the port plane");
    returning.state.v=port.state.v;
    returning.state.r=add(port.state.r,mul(port.outward,.00003));
    returning.attitude=product(port.attitude,{0,0,std::sin(Pi/90),std::cos(Pi/90)});
    check(!returning.tryDock(610),"reject roll misalignment with an aligned nose axis");
    returning.attitude=port.attitude;
    returning.state.v=add(port.state.v,mul(port.outward,-.0002));
    check(!returning.tryDock(610),"reject excess approach speed");
    returning.state.v=add(port.state.v,mul(port.outward,-.000025));
    returning.mechanicalEnergyJ=7;
    check(!returning.armCapture(610)&&!returning.tryDock(610),"capture refuses insufficient mechanical energy");
    returning.mechanicalEnergyJ=returning.captureEnergyRequired(returning.relativeDock(610))-.001;
    check(!returning.armCapture(610)&&!returning.tryDock(610),"aligned H1 requires the full spring and latch energy");
    returning.mechanicalEnergyJ=250;
    check(returning.armCapture(610)&&!returning.docked,"arm without synchronizing the craft");
    const auto captureStart=returning.state;
    returning.mainThrottle=1;
    returning.advance(610,1./120,{1000000,0,0});
    check(returning.capturing&&!returning.docked&&!returning.passageOpen()&&returning.dockLatch.position==0
        &&returning.state.r.x!=captureStart.r.x&&returning.mechanicalEnergyJ<242,"capture integrates with hatches and latch closed");
    const double energyAfterCapture=returning.mechanicalEnergyJ;
    double captureEpoch=610+1./120;
    for(int i=0;i<2000&&!returning.docked;i++){
        returning.advance(captureEpoch,1./60,{});
        captureEpoch+=1./60;
    }
    check(returning.docked&&returning.lastCaptureCorrectionM<=Flight::CaptureCorrectionM
        &&returning.fuelKg==1800&&returning.dockLatch.position==1,"bounded capture reaches hard lock without consuming thruster propellant");
    check(!returning.passageOpen(),"hard capture alone leaves the passage closed");
    check(returning.mechanicalEnergyJ==energyAfterCapture,"hard lock preserves the spent spring and latch energy");
    returning.advance(captureEpoch,16,{});
    check(returning.passageOpen(),"drives open the passage after hard capture");
    ship.undock(610);ship.fuelKg=0;auto ballistic=ship.state;integrate(ballistic,20);ship.advance(610,20,{1000000,0,0});check(length(sub(ballistic.r,ship.state.r))<1e-7,"empty tank cannot provide acceleration");
    for(const auto& sample:std::array<std::pair<double,int>,5>{{{0.,64},{.0004,50},{.001,24},{.004,8},{.01,0}}}){
        int contacts=0;
        for(int i=0;i<PilotSeal::Stations;++i){
            const double station=std::cos((i+.5)*2.*Pi/PilotSeal::Stations);
            const double height=PilotSeal::halfHeight(station,std::sin(sample.first),std::cos(sample.first));
            contacts+=height<PilotSeal::CordRadius;
            check(height>0.&&height<=PilotSeal::CordRadius,"ship seal retains a finite cross section during release");
            if(sample.first==0.)check(std::abs(2.*height-PilotSeal::GrooveDepth)<1e-10,
                "closed leaf seats every cord section against the groove floor");
        }
        check(contacts==sample.second,"native hinge progression matches the issued number of contacting sections");
    }
    PilotCabinGas cabinGas;
    check(std::abs(cabinGas.oxygenPressurePa()-101325.*.2095)<1e-9,"starting oxygen partial pressure matches the issued cabin mixture");
    cabinGas.breathe(7200.);
    check(std::abs(cabinGas.pressurePa()-101289.46332156163)<1e-7&&
        std::abs(cabinGas.co2Ppm()-4527.8429270509)<1e-7,"two occupied hours match the issued cabin gas ledger");
    cabinGas.breathe(1e9);
    const double exhaustedCo2=cabinGas.co2Mol;
    cabinGas.breathe(100.);
    check(cabinGas.oxygenPressurePa()==0.&&cabinGas.pressurePa()>0.&&cabinGas.co2Mol==exhaustedCo2,"exhausted cabin stops crew exchange exactly");
    Flight gasLink;gasLink.resetSealed(600.);
    check(gasLink.vestibulePressureKnown()&&gasLink.vestibuleGas.pressurePa()==0.&&std::isnan(gasLink.vestibuleGas.co2Ppm()),
        "prepared H1 starts with the explicit evacuated finite inventory");
    check(gasLink.pressureDifferencePa()&&std::abs(*gasLink.pressureDifferencePa()-101325.)<1e-7,
        "the initial H1 readout gives the signed cabin excess across the ship hatch");
    const auto initialGas=gasLink.cabinGas;
    auto splitCabin=initialGas,splitVestibule=gasLink.vestibuleGas;
    check(gasLink.cabinGas.equalize(gasLink.vestibuleGas,10.)==.5,"bypass starts with the issued capped molar flow");
    gasLink.vestibuleGas.equalize(gasLink.cabinGas,3990.);
    check(std::abs(gasLink.cabinGas.pressurePa()-58751.76186656029)<1e-7&&
        std::abs(gasLink.vestibuleGas.pressurePa()-56698.53949341285)<1e-7,
        "native finite inventories reproduce issued bypass pressures at the 4000 s transition");
    gasLink.vestibuleGas.equalize(gasLink.cabinGas,6000.);
    for(int i=0;i<10000;++i)splitCabin.equalize(splitVestibule,1.);
    check(std::abs(splitCabin.pressurePa()-gasLink.cabinGas.pressurePa())<1e-7&&
        std::abs(splitVestibule.pressurePa()-gasLink.vestibuleGas.pressurePa())<1e-7,
        "finite bidirectional bypass integrates the capped interval and exponential tail without a frame-rate dependency");
    for(auto species:{&PilotCabinGas::oxygenMol,&PilotCabinGas::co2Mol,&PilotCabinGas::inertMol})
        check(std::abs(gasLink.cabinGas.*species+gasLink.vestibuleGas.*species-initialGas.*species)<1e-10,
            "closed bypass conserves each species");
    gasLink.commandHandHatch(false);
    check(!gasLink.pressureDifferencePa()&&!gasLink.vestibulePressureKnown(),"a new hatch command masks pressure and its difference immediately");
    gasLink.advance(600.,20.,{});
    gasLink.commandHandHatch(false);
    gasLink.advance(620.,20.,{});
    check(!gasLink.vestibulePressureKnown()&&gasLink.vestibuleGas.totalMol()>0.,
        "reclosing preserves the unresolved gas ledger without inventing a pressure reading");
    Flight fastClock;fastClock.resetSealed(600.);
    fastClock.commandHandHatch(false);
    fastClock.advance(600.,0.,{});
    fastClock.commandHandHatch(false);
    check(fastClock.vestibulePressureKnown(),"reversing an unaccepted command at pause preserves the closed inventory");
    fastClock.commandHandHatch(false);
    fastClock.advance(600.,10.,{},[](double,double){return true;},false);
    fastClock.commandHandHatch(false);
    check(fastClock.stationHatch.position==0.&&!fastClock.vestibulePressureKnown(),
        "an accepted accelerated interval with an uncertified boundary cannot restore a stale inventory on reversal");
    Flight hand;
    hand.resetSealed(600.);
    check(hand.commandHandHatch(false),"station crew can select their own hatch");
    hand.advance(600.,20.,{});
    check(hand.stationHatch.position==Flight::H1Angle&&hand.cabinLocks.position==1.&&
        hand.cabinHatch.position==0.&&!hand.passageOpen(),"opening H1 preserves a sealed ship");
    hand.commandHandHatch(true);
    hand.advance(620.,20.,{});
    check(hand.passageOpen(),"second hand command unseals the complete passage");
    hand.commandHandHatch(false);
    hand.advance(640.,20.,{});
    check(hand.stationLocks.position==1.&&hand.cabinHatch.position==Flight::HatchAngle&&
        !hand.passageOpen(),"closing station leaf leaves the ship door open");
    hand.commandHandHatch(true);
    hand.advance(660.,20.,{});
    check(hand.passageIsolated&&hand.cabinLocks.position==1.,"both hand commands restore independent seals");
    Flight cancelled;cancelled.resetSealed(600.);
    cancelled.commandHandHatch(false);cancelled.advance(600.,20.,{});
    cancelled.requestUndock();cancelled.advance(620.,16.5,{});
    check(cancelled.docked&&cancelled.dockLatch.position<1.&&cancelled.stationLocks.position==1.,
        "release from a one-sided passage closes the station door before the constrained stroke");
    cancelled.cancelUndock();cancelled.advance(636.5,25.,{});
    check(cancelled.docked&&!cancelled.departureDoors&&cancelled.stationHatch.position==Flight::H1Angle&&
        cancelled.cabinLocks.position==1.&&cancelled.cabinHatch.position==0.,
        "cancelled physical unlatching restores station access and keeps the separately sealed ship locked");
    Flight stationDoor;
    stationDoor.resetSealed(600.);
    stationDoor.setPassageIsolated(false);
    for(int tick=0;tick<3648;++tick){
        stationDoor.advance(600.+tick/240.,1./240.,{});
        if(tick==1075)check(stationDoor.stationLocks.position>0.&&stationDoor.stationHatch.position==0.,
            "station locks are still withdrawing on the penultimate issued unlocking tick");
        if(tick==1076)check(stationDoor.stationLocks.position==0.&&stationDoor.stationHatch.position==0.,
            "H1 independently reaches its unlocking stop after 1077 ticks at 240 Hz");
        if(tick==3646)check(!stationDoor.passageOpen(),"H1 hand rotation has not yet seated at its open stop");
    }
    check(stationDoor.stationHatch.position==Flight::H1Angle&&!stationDoor.passageOpen()&&std::abs(stationDoor.stationHatchWorkJ-8.-12.*Flight::H1Angle)<1e-9,
        "source H1 reaches 100 degrees and accounts for lock and leaf work at tick 3648");
    for(int tick=3648;tick<3839;++tick)stationDoor.advance(600.+tick/240.,1./240.,{});
    check(!stationDoor.passageOpen(),"ship leaf has not reached its 110 degree stop one tick early");
    stationDoor.advance(600.+3839./240.,1./240.,{});
    check(stationDoor.passageOpen()&&stationDoor.cabinLocks.position==0.&&
        std::abs(stationDoor.cabinHatchWorkJ-31.038346126323457)<1e-9,
        "ship locks and hinge reproduce issued tick 3840 and its hand work");
    stationDoor.setPassageIsolated(true);
    auto blocked=[](double,double){return false;};
    stationDoor.advance(620.,5.,{},blocked);
    check(stationDoor.stationHatchObstructed&&stationDoor.stationHatch.position==Flight::H1Angle&&
        stationDoor.stationHatch.velocity==0.&&stationDoor.stationLocks.position==0.,
        "a crew contact stops the H1 pressure leaf before penetration or locking");
    const auto clear=[](double,double){return true;};
    stationDoor.advance(625.,2.,{},clear);
    check(stationDoor.stationHatchObstructed&&stationDoor.stationHatch.position==Flight::H1Angle,
        "clearing the swept volume alone does not restart the hand drive");
    stationDoor.setPassageIsolated(true);
    stationDoor.advance(627.,5.,{},clear,false);
    check(stationDoor.stationHatch.position==Flight::H1Angle,"time warp freezes the H1 hand drive");
    stationDoor.advance(632.,20.,{},clear);
    check(stationDoor.stationLocks.position==1.&&stationDoor.stationHatch.position==0.,
        "explicit retry completes closing and locks the seated leaf");
    Flight shipDoor;
    shipDoor.reset(600.);
    shipDoor.requestUndock();
    shipDoor.advance(600.,18.,{},clear,blocked,true);
    check(shipDoor.cabinHatchObstructed&&!shipDoor.stationHatchObstructed&&shipDoor.docked&&
        shipDoor.cabinHatch.position==Flight::HatchAngle&&shipDoor.stationLocks.position==1.,
        "a blocked ship leaf prevents departure while station locks complete independently");
    shipDoor.advance(618.,1.,{},clear,clear,true);
    check(shipDoor.docked&&shipDoor.hatchBlocked()&&shipDoor.cabinHatch.velocity==0.,
        "a cleared obstruction leaves the ship hand drive halted until a new command");
    shipDoor.cancelUndock();
    shipDoor.setPassageIsolated(true);
    shipDoor.advance(619.,18.,{},clear,clear,true);
    check(!shipDoor.hatchBlocked()&&shipDoor.cabinLocks.position==1.&&shipDoor.cabinHatch.position==0.,
        "crew can retry ship-side closure after stepping clear");
    Flight irregular,even;
    irregular.resetSealed(600.);even.resetSealed(600.);
    irregular.setPassageIsolated(false);even.setPassageIsolated(false);
    double moment=600.;
    for(int i=0;i<150;++i){
        for(double dt:{.009,.017,.024}){irregular.advance(moment,dt,{});moment+=dt;}
    }
    even.advance(600.,7.5,{});
    check(std::abs(even.stationHatch.position-irregular.stationHatch.position)<1e-12&&
        std::abs(even.stationHatchWorkJ-irregular.stationHatchWorkJ)<1e-12,
        "H1 hand motion retains fractional 240 Hz steps across irregular game frames");
    Flight sealed;
    sealed.reset(560);
    check(sealed.setPassageIsolated(true)&&!sealed.passageOpen(),"crew can isolate H1 without releasing the latch");
    sealed.advance(560,1,{});
    check(sealed.cabinHatch.position>0&&sealed.cabinHatch.position<Flight::HatchAngle,"isolation moves the physical hinge");
    for(int i=0;i<1200;++i)sealed.advance(561+i/60.,1./60,{});
    check(sealed.docked&&sealed.cabinHatch.position==0&&sealed.stationHatch.position==0&&sealed.dockLatch.position==1,
        "sealed hold rests on mechanical stops");
    sealed.setPassageIsolated(false);
    sealed.advance(581,20,{});
    check(sealed.passageOpen(),"crew can reopen while securely docked");
    sealed.undock(601);
    check(!sealed.setPassageIsolated(false),"crew cannot open the two hatches in free flight");
    Flight collar;collar.resetSealed(600.);
    collar.requestUndock();collar.advance(600.,1.,{});
    const auto moving=collar.relativeDock(601.);
    check(collar.docked&&moving.axialM>.001&&std::abs(moving.axialM-Flight::ReleaseStrokeM*(1.-collar.dockLatch.position))<1e-7&&
        std::abs(moving.closingMps-Flight::ReleaseStrokeM*collar.dockLatch.velocity)<1e-7,
        "constrained H1 collar stroke carries its exact offset and rate into the inertial craft pose");
    const auto opening=collar.vestibuleOpening(dockPose(601.,collar.dockCm));
    check(opening&&std::abs(opening->volumeM3-Flight::vestibuleVolumeM3-4.400159094849406*moving.axialM)<1e-7&&
        std::abs(opening->volumeRateM3S+4.400159094849406*moving.closingMps)<1e-7&&opening->openingAreaM2>0.,
        "accepted constrained pose reproduces the source polygonal H1 control volume and moving boundary");
    auto displaced=collar;displaced.state.r.x+=.00001;
    check(!displaced.vestibuleOpening(dockPose(601.,collar.dockCm)),"misplaced ship cannot certify a coaxial vestibule opening");
    collar.cancelUndock();collar.advance(601.,15.,{});
    check(collar.docked&&std::abs(collar.relativeDock(616.).axialM)<1e-7,"relatching retracts the collar without a position jump");
    collar.requestUndock();double releaseTime=616.;
    while(collar.docked&&releaseTime<636.){collar.advance(releaseTime,1./240.,{});releaseTime+=1./240.;}
    const auto separated=collar.relativeDock(releaseTime);
    check(!collar.docked&&std::abs(separated.axialM-.16)<1e-7&&std::abs(separated.closingMps+.1)<1e-6,
        "spring separation starts at the fully extended 160 mm collar and adds 0.1 m/s");
    DockingError entry{};entry.axialM=.18;entry.positionM={.18,0,0};entry.closingMps=.09;
    check(Flight::withinCaptureEnvelope(entry),"H1 can acquire the aligned reducer outside its extended collar");
    entry.closingMps=.11;check(!Flight::withinCaptureEnvelope(entry),"longer collar preserves maximum approach speed");
    Flight mechanism;mechanism.reset(600);check(mechanism.passageOpen()&&mechanism.requestUndock(),"docked boarding passage and departure request");mechanism.advance(600,1,{});check(mechanism.docked&&mechanism.dockLatch.position==1&&mechanism.cabinHatch.position>0,"hatch closure precedes latch release");mechanism.cancelUndock();mechanism.advance(601,20,{});check(mechanism.passageOpen(),"cancelled departure restores boarding passage");
    mechanism.requestUndock();double time=621;for(int i=0;i<2400&&mechanism.docked;i++){mechanism.advance(time,1./60,{});time+=1./60;}
    check(!mechanism.docked&&mechanism.cabinHatch.position==0&&mechanism.stationHatch.position==0&&mechanism.fuelKg==1800,"bounded closing and latch release without propellant");
    check(std::abs(dot(sub(mechanism.state.v,attachedState(time,mechanism.dockCm).v),stationFrame(time).x)*1000-.1)<.001,"authored outward spring impulse");
    Airlock lock;
    check(!lock.toggleOuter(),"outer door blocked at pressure");
    check(lock.toggleInner()&&!lock.cycle(),"inner must close before evacuation");
    lock.advance(2.5,false);
    check(lock.cycle(),"vacuum cycle starts");
    lock.advance(7.,false);
    check(lock.pumping&&!lock.toggleOuter(),"door remains locked while 1 s of evacuation is outstanding");
    lock.advance(1.,false);
    check(!lock.toggleOuter(),"unsuited exterior access blocked");
    lock.suited=true;
    check(lock.toggleOuter()&&!lock.toggleInner()&&!lock.cycle(),"suited vacuum access interlocks the inner door and pump");
    const double oxygen=lock.oxygenSeconds;
    lock.advance(10,true);
    check(lock.oxygenSeconds==oxygen-10,"oxygen follows simulation time");
    {
        Airlock support;
        support.suited=true;
        const auto unobstructed=[](bool,double,double){return true;};
        support.advance(3600.,true,unobstructed,true);
        check(std::abs(support.batteryFraction-.8)<1e-12&&support.oxygenSeconds==18000.,
            "worn helmet light draws 1.6 times baseline power in a pressurised room");
        support.advance(0.,true,unobstructed,true);
        support.suited=false;support.advance(3600.,true,unobstructed,true);
        check(std::abs(support.batteryFraction-.8)<1e-12&&support.oxygenSeconds==18000.,
            "paused or stowed suit has no onboard draw");
        support.suited=true;support.advance(3600.,true);
        check(std::abs(support.batteryFraction-.675)<1e-12&&support.oxygenSeconds==14400.,
            "switching the lamp off restores the eight hour battery load");
        support.advance(24.*3600.,true);
        check(support.batteryFraction==0.&&support.oxygenSeconds==0.,"long intervals stop both reserves at zero");
        double partial=.5;
        const double halfFill=SuitBattery::capacityJ*.5/SuitBattery::efficiency;
        const double firstDraw=SuitBattery::charge(partial,600.);
        check(firstDraw==600.*SuitBattery::chargerW&&std::abs((partial-.5)*SuitBattery::capacityJ-firstDraw*SuitBattery::efficiency)<1e-8,
            "the stand stores only the energy it receives from the station after converter losses");
        const double finalDraw=SuitBattery::charge(partial,1e6);
        check(partial==1.&&std::abs(firstDraw+finalDraw-halfFill)<1e-8&&SuitBattery::charge(partial,3600.)==0.,
            "a full BSA battery stops drawing within a long simulation step");
        Airlock breathing;
        breathing.suited=true;
        breathing.advance(3600.,true);
        check(std::abs((Airlock::FullOxygenSeconds-breathing.oxygenSeconds)*SuitScrubber::oxygenKgPerS-.086)<1e-12&&
            std::abs(breathing.scrubber.capturedKg-.109)<1e-12&&breathing.scrubber.loopKg==0.,
            "one nominal hour consumes 86 g of oxygen and traps 109 g of carbon dioxide");
        breathing.contactMotion(180.,0.,10000.);
        const double expired=(90./(Airlock::muscleEfficiency*SuitScrubber::metabolicW))*SuitScrubber::co2KgPerS;
        check(std::abs(breathing.scrubber.loopKg-expired)<1e-12,"a real impulse has a finite breathing cost");
        breathing.suited=false;
        const double stowedOxygen=breathing.oxygenSeconds;
        breathing.contactMotion(180.,0.,10000.);breathing.advance(100.,true);
        check(breathing.oxygenSeconds==stowedOxygen&&std::abs(breathing.scrubber.loopKg-expired)<1e-12,
            "unworn equipment retains previous loop gas and takes no respiratory load");
        breathing.suited=true;breathing.batteryFraction=10./Airlock::BatterySeconds;
        auto split=breathing;
        breathing.advance(60.,true);
        for(int i=0;i<60;++i)split.advance(1.,true);
        check(std::abs(breathing.scrubber.loopKg-50.*SuitScrubber::co2KgPerS)<1e-12&&
            std::abs(split.scrubber.loopKg-breathing.scrubber.loopKg)<1e-12&&
            std::abs(split.scrubber.capturedKg-breathing.scrubber.capturedKg)<1e-12,
            "circulation ends at battery depletion even within a single time-warp step");
        breathing.batteryFraction=1.;breathing.scrubber.capturedKg=SuitScrubber::capacityKg-.0001;
        const double priorLoop=breathing.scrubber.loopKg;
        breathing.advance(20.,true);
        check(breathing.scrubber.capturedKg==SuitScrubber::capacityKg&&
            std::abs(breathing.scrubber.loopKg-priorLoop-20.*SuitScrubber::co2KgPerS+.0001)<1e-12,
            "a saturated cartridge leaves all excess carbon dioxide in the breathing loop");
        breathing.oxygenSeconds=.1;
        const double beforeEnd=breathing.scrubber.loopKg;
        breathing.advance(5.,true);
        check(breathing.oxygenSeconds==0.&&std::abs(breathing.scrubber.loopKg-beforeEnd-.1*SuitScrubber::co2KgPerS)<1e-12,
            "expired carbon dioxide follows the oxygen actually available at an empty bottle");
    }
    lock.toggleOuter();
    check(!lock.cycle(),"repressurization waits for exterior leaf");
    lock.advance(4.,false);lock.cycle();lock.advance(6.,false);
    check(lock.toggleInner(),"return repressurization matches six simulation seconds");

    Airlock chamber;
    using Access=Airlock::Access;
    check(!chamber.requestAccess(Access::Exterior),"an unsuited operator cannot open an exterior route");
    chamber.suited=true;
    check(chamber.requestAccess(Access::Exterior),"one command requests exterior access");
    chamber.advance(15.,false,[](bool inner,double,double){return !inner;});
    check(chamber.innerObstructed&&chamber.innerProgress==1.&&chamber.pressureKPa==Airlock::FullPressure&&!chamber.pumping,
        "a held inner door blocks all further evacuation");
    chamber.advance(2.5,false);chamber.advance(4.,false);
    check(chamber.innerProgress==0.&&chamber.outerProgress==0.&&chamber.pumping&&
        std::abs(chamber.pressureKPa-Airlock::FullPressure*.5)<1.e-8,"half the nominal pressure remains after four seconds");
    check(!chamber.cycle()&&!chamber.toggleOuter()&&!chamber.toggleInner(),"individual controls cannot bypass an automatic cycle");
    Airlock incremental=chamber;
    chamber.advance(8.,false);
    for(int i=0;i<800;++i)incremental.advance(.01,false);
    check(chamber.access==Access::Idle&&incremental.access==Access::Idle&&chamber.outerProgress==1.&&incremental.outerProgress>.999999&&
        chamber.pressureKPa==0.&&incremental.pressureKPa<1.e-6,"substeps and time jumps complete the same physical exterior route");
    chamber.requestAccess(Access::Interior);
    chamber.advance(30.,false,[](bool inner,double,double){return inner;});
    check(chamber.outerObstructed&&chamber.outerProgress==1.&&chamber.pressureKPa==0.,"outer door obstruction holds repressurization");
    chamber.advance(12.5,false);
    check(chamber.outerProgress==0.&&chamber.innerProgress==1.&&chamber.pressureKPa==Airlock::FullPressure&&chamber.access==Access::Idle,
        "four-second exterior leaf, six-second refill and 2.5-second inner leaf share one accepted-time interval");
    chamber.requestAccess(Access::Exterior);chamber.advance(6.5,false);
    const double halfway=chamber.pressureKPa;
    check(std::abs(halfway-Airlock::FullPressure*.5)<1e-9&&chamber.returnToStation()&&
        chamber.access==Access::Interior&&chamber.pumping&&!chamber.targetVacuum&&chamber.pressureKPa==halfway,
        "the return command reverses a partial evacuation at its actual pressure");
    chamber.advance(5.5,false);
    check(chamber.access==Access::Idle&&chamber.innerProgress==1.&&chamber.outerProgress==0.&&chamber.pressureKPa==Airlock::FullPressure,
        "half a refill plus the inner leaf completes the crew return without an instant pressure jump");
    chamber.requestAccess(Access::Exterior);chamber.advance(12.5,false);
    check(chamber.outerProgress==.5&&chamber.returnToStation()&&!chamber.pumping&&!chamber.outerOpen,
        "an aborted half-open exterior door must close before the return pump starts");
    chamber.advance(2.,false,[](bool inner,double,double){return inner;});
    check(chamber.outerObstructed&&chamber.pressureKPa==0.&&chamber.outerProgress==.5&&!chamber.pumping,
        "an obstruction during the aborted exit retains both the air and the actual door position");
    chamber.advance(10.5,false);
    check(chamber.innerProgress==1.&&chamber.outerProgress==0.&&chamber.access==Access::Idle,
        "the same interrupted return completes after the exterior obstruction clears");
    chamber.requestAccess(Access::Exterior);
    for(int tick=0;tick<130;++tick)chamber.advance(.05f,false);
    chamber.returnToStation();
    for(int tick=0;tick<111;++tick)chamber.advance(.05f,false);
    check(!chamber.pumping&&chamber.pressureKPa==Airlock::FullPressure&&chamber.innerProgress==1.,
        "a reversed pump lands at the equalized endpoint with the game's float frame duration");
    if(failures)return EXIT_FAILURE;
    std::cout<<"PASS inertial dynamics, docking, fuel, pressure interlocks, oxygen\n";
}
