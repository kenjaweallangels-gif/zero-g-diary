#pragma once
#include "VehicleCore.h"
#include "ActuatorCore.h"

namespace AuroraSim {
inline Frame stationFrame(double t,const StationCoast* coast=nullptr) {
    const auto s=coast?coast->sample(t):stationState(t); const Vec3 y=unit(s.r);
    const Vec3 x=unit(sub(s.v,mul(y,dot(s.v,y))));
    return {s.r,x,y,cross(x,y)};
}
inline Vec3 ueDirectionToEci(Vec3 v,const Frame& f) {
    return add(add(mul(f.x,v.x),mul(f.y,v.z)),mul(f.z,v.y));
}
inline State attachedState(double t,Vec3 ueCm,const StationCoast* coast=nullptr) {
    const auto frame=stationFrame(t,coast);
    const auto r=ueCmToEci(ueCm,frame);
    constexpr double h=.05;
    // Only differentiate the rotating lever arm across the numerical seed.
    // Its origin has an explicit velocity on the coasting trajectory.
    if(coast&&coast->epoch()&&t>=*coast->epoch()){
        const auto offset=[&](double time){return ueDirectionToEci(mul(ueCm,.00001),stationFrame(time,coast));};
        const double before=std::max(t-h,*coast->epoch());
        return {r,add(coast->sample(t).v,mul(sub(offset(t+h),offset(before)),1./(t+h-before)))};
    }
    const auto a=ueCmToEci(ueCm,stationFrame(t-h,coast)),b=ueCmToEci(ueCm,stationFrame(t+h,coast));
    return {r,mul(sub(b,a),.5/h)};
}

struct DockPose {
    State state;
    Quaternion attitude;
    Vec3 omega, outward;
};
inline Quaternion dockAttitude(const Frame& frame) {
    return fromBasis(mul(frame.z,-1),frame.y,frame.x);
}
inline DockPose dockPose(double t,Vec3 dockCm,const StationCoast* coast=nullptr) {
    const auto frame=stationFrame(t,coast);
    const auto attitude=dockAttitude(frame);
    constexpr double h=.1;
    const double first=coast&&coast->epoch()&&t>=*coast->epoch()?std::max(t-h,*coast->epoch()):t-h;
    const auto before=stationFrame(first,coast),after=stationFrame(t+h,coast);
    const auto turn=rotationVector(product(conjugate(dockAttitude(before)),dockAttitude(after)));
    return {attachedState(t,dockCm,coast),attitude,mul(turn,1./(t+h-first)),frame.x};
}
struct DockingError {
    Vec3 positionM,velocityMps,angle,angularRate,faceOffsetM;
    double axialM,lateralM,closingMps,lateralMps;
};
inline DockingError dockingError(const RigidVehicle& ship,const DockPose& target) {
    constexpr Vec3 nose{0,0,-4};
    const Vec3 shipArm=rotate(ship.attitude,nose),portArm=rotate(target.attitude,nose);
    const Vec3 shipOmega=rotate(ship.attitude,ship.omega),portOmega=rotate(target.attitude,target.omega);
    const Vec3 position=mul(sub(ship.state.r,target.state.r),1000);
    const Vec3 velocity=mul(sub(ship.state.v,target.state.v),1000);
    const Vec3 interfaceOffset=add(position,sub(shipArm,portArm));
    const Vec3 interfaceVelocity=add(velocity,sub(cross(shipOmega,shipArm),cross(portOmega,portArm)));
    const double axial=dot(interfaceOffset,target.outward),outwardSpeed=dot(interfaceVelocity,target.outward);
    const auto inverse=conjugate(ship.attitude);
    return {position,velocity,rotationVector(product(inverse,target.attitude)),
        rotate(inverse,sub(portOmega,shipOmega)),interfaceOffset,
        axial,length(sub(interfaceOffset,mul(target.outward,axial))),
        -outwardSpeed,length(sub(interfaceVelocity,mul(target.outward,outwardSpeed)))};
}
inline Vec3 limited(Vec3 v,double limit){
    const double norm=length(v);
    return norm>limit?mul(v,limit/norm):v;
}
inline Vec3 manualRcsForce(Vec3 commandAxes,Quaternion commandToEci,bool precise){
    // The 24 physical jets allocate this inertial request in the craft's current body frame.
    return rotate(commandToEci,mul(limited(commandAxes,1.),precise?40.:400.));
}
// Isolated 28 V instrument bus from PilotInstrumentPower, including the cabin lamp.
struct InstrumentSupply {
    static constexpr double CapacityWh=600, DisplaysW=36, ProcessorW=8, LampW=12, Efficiency=.9;
    static constexpr double LoadW=DisplaysW+ProcessorW+LampW;
    // Authored delivered efficacy of the cabin luminaire, including its diffuser.
    static constexpr double LampLumensPerWatt=80.;
    static constexpr double LampCandela=LampW*LampLumensPerWatt/(4.*Pi);
    double remainingWh=CapacityWh;
    bool enabled=true;
    bool online() const { return enabled && remainingWh>0; }
    void advance(double seconds) {
        if(online() && seconds>0)
            remainingWh=std::max(0.,remainingWh-seconds*LoadW/(3600.*Efficiency));
    }
};

struct DockingReadout {
    double rangeM, closingMps, pitchDeg, yawDeg, bankDeg;
};
inline DockingReadout cockpitReadout(const RigidVehicle& ship,const DockPose& port) {
    const auto error=dockingError(ship,port);
    const auto relative=product(conjugate(port.attitude),ship.attitude);
    const auto forward=rotate(relative,{0,0,-1});
    const auto right=rotate(relative,{1,0,0});
    const auto up=rotate(relative,{0,1,0});
    constexpr double degrees=180./Pi;
    return {length(error.faceOffsetM),error.closingMps,
        degrees*std::asin(std::clamp(forward.y,-1.,1.)),
        std::hypot(forward.x,forward.z)>1e-9?degrees*std::atan2(forward.x,-forward.z):NAN,
        std::hypot(right.y,up.y)>1e-9?degrees*std::atan2(-right.y,up.y):NAN};
}

// The authored lever moves at 25 percent per simulated second. Its interval
// average determines the impulse even if the lever hits a stop during the step.
struct PilotLever {
    double position=0;
    std::optional<double> target;
    double advance(double dt,double axis,bool precision){
        if(axis!=0)target.reset();
        if(dt<=0)return position;
        const double stop=target.value_or(axis>0?1.:0.);
        const double rate=.25*(precision?.1:1.)*std::abs(target?1.:std::clamp(axis,-1.,1.));
        if(rate==0)return position;
        const double before=position;
        const double rampTime=std::min(dt,std::abs(stop-before)/rate);
        position=std::clamp(before+std::copysign(rate*rampTime,stop-before),0.,1.);
        if(rampTime<dt)position=stop;
        return position+(before-position)*.5*(rampTime/dt);
    }
};

// Isothermal closed pilot cabin. The restored 64-facet shell and neck enclose
// 13.445077126321424 m³; the original assigns 2 m³ to equipment and crew.
struct PilotCabinGas {
    static constexpr double volumeM3=11.445077126321424,RT=8.31446261815324*293.15;
    static constexpr double initialMol=101325.*volumeM3/RT;
    double oxygenMol=initialMol*.2095,co2Mol=initialMol*.0004,inertMol=initialMol*(1.-.2095-.0004);
    double gasVolumeM3=volumeM3;
    double totalMol()const{return oxygenMol+co2Mol+inertMol;}
    double pressurePa()const{return totalMol()*RT/gasVolumeM3;}
    double oxygenPressurePa()const{return oxygenMol*RT/gasVolumeM3;}
    double co2Ppm()const{return totalMol()>0.?1e6*co2Mol/totalMol():NAN;}
    // The original pressure link advects the well-mixed donor species at
    // min(2e-5 * |deltaPa|, .05) mol/s, integrated through the cap exactly.
    double equalize(PilotCabinGas& other,double seconds){
        const double delta=pressurePa()-other.pressurePa(),magnitude=std::abs(delta);
        if(seconds<=0.||magnitude==0.)return 0.;
        const double k=RT*(1./gasVolumeM3+1./other.gasVolumeM3);
        constexpr double conductance=2e-5,cap=.05;
        const double saturated=std::clamp((magnitude-cap/conductance)/(k*cap),0.,seconds);
        const double remaining=std::max(0.,magnitude-k*cap*saturated);
        const double tail=-remaining*std::expm1(-conductance*k*(seconds-saturated))/k;
        auto& donor=delta>0.?*this:other;
        auto& receiver=delta>0.?other:*this;
        const double moved=std::min({cap*saturated+tail,magnitude/k,donor.totalMol()});
        const double fraction=moved/donor.totalMol();
        for(auto species:{&PilotCabinGas::oxygenMol,&PilotCabinGas::co2Mol,&PilotCabinGas::inertMol}){
            const double amount=donor.*species*fraction;
            donor.*species-=amount;
            receiver.*species+=amount;
        }
        return delta>0.?moved:-moved;
    }
    void breathe(double seconds){
        constexpr double oxygenMolS=5.68e-4/60./.0319988,co2MolS=7.2e-4/60./.0440095;
        if(seconds<=0.||oxygenMol<=0.)return;
        const double used=std::min(oxygenMol,seconds*oxygenMolS);
        oxygenMol-=used;
        co2Mol+=used*(co2MolS/oxygenMolS);
    }
};

struct Flight : RigidVehicle {
    const StationCoast* coast=nullptr;
    const GravityField* gravity()const{return coast?coast->gravity:nullptr;}
    PilotCabinGas cabinGas;
    // Closed design ledger after subtracting real hinge, rail and trapped bore.
    static constexpr double vestibuleVolumeM3=8.59376622939422;
    PilotCabinGas vestibuleGas{0.,0.,0.,vestibuleVolumeM3};
    bool vestibuleInventoryKnown=false;
    bool pressureDoorsLocked()const{
        return cabinHatch.target==0.&&stationHatch.target==0.&&cabinHatch.position==0.&&stationHatch.position==0.&&
            cabinHatch.velocity==0.&&stationHatch.velocity==0.&&cabinLocks.position==1.&&stationLocks.position==1.&&
            cabinLocks.velocity==0.&&stationLocks.velocity==0.;
    }
    bool vestibuleBoundaryClosed()const{
        return docked&&dockLatch.position==1.&&dockLatch.velocity==0.&&pressureDoorsLocked();
    }
    bool vestibulePressureKnown()const{return vestibuleInventoryKnown&&vestibuleBoundaryClosed();}
    std::optional<double> pressureDifferencePa()const{
        if(!vestibulePressureKnown())return {};
        return cabinGas.pressurePa()-vestibuleGas.pressurePa();
    }
    PilotLever lever;
    InstrumentSupply instruments;
    bool docked=true,releaseRequested=false,passageIsolated=false,stationHatchObstructed=false,cabinHatchObstructed=false;
    // A cancelled release restores the crew's two requested leaf positions after relatching.
    struct DoorRequest {bool ship=false,station=false;};
    std::optional<DoorRequest> departureDoors;
    bool captureArmed=false,capturing=false,returnGuiding=false;
    double captureTime=0,mechanicalEnergyJ=250,lastCaptureCorrectionM=0;
    static constexpr double HatchAngle=110*Pi/180,H1Angle=100*Pi/180;
    static constexpr double CaptureTimeLimit=25.,CaptureCorrectionM=.0002;
    static constexpr double LocalReturnRangeM=20.,ReleaseStrokeM=.16,CaptureRangeM=ReleaseStrokeM+.04;
    static constexpr double GuideForceN=320.;
    BoundedActuator cabinHatch{HatchAngle,HatchAngle,0,0,HatchAngle,.22,.4};
    BoundedActuator stationHatch{H1Angle,H1Angle,0,0,H1Angle,.22,.4};
    double stationHatchWorkJ=0.,stationHatchCarry=0.;
    BoundedActuator cabinLocks{0,0,0,0,1,.8,1.6};
    double cabinHatchWorkJ=0.;
    BoundedActuator stationLocks{0,0,0,0,1,.8,1.6};
    BoundedActuator dockLatch{1,1,0,0,1,.35,.7};
    bool hatchBlocked()const{return stationHatchObstructed||cabinHatchObstructed;}
    bool passageOpen()const{return docked&&!releaseRequested&&!passageIsolated&&!hatchBlocked()&&cabinHatch.position==HatchAngle&&cabinHatch.velocity==0.&&stationHatch.position==H1Angle&&stationHatch.velocity==0.;}
    bool hatchControlAvailable()const{return docked&&!releaseRequested&&dockLatch.settled()&&dockLatch.position>=1.-1e-5;}
    bool commandHandHatch(bool ship){
        if(!hatchControlAvailable())return false;
        departureDoors.reset();
        auto& leaf=ship?cabinHatch:stationHatch;
        auto& blocked=ship?cabinHatchObstructed:stationHatchObstructed;
        const bool open=blocked?leaf.target>0.:leaf.target==0.;
        blocked=false;
        leaf.command(open?(ship?HatchAngle:H1Angle):0.);
        passageIsolated=cabinHatch.target==0.&&stationHatch.target==0.;
        return true;
    }
    bool setPassageIsolated(bool isolate){
        if(!hatchControlAvailable())return false;
        stationHatchObstructed=cabinHatchObstructed=false;
        departureDoors.reset();
        passageIsolated=isolate;
        cabinHatch.command(isolate?0:HatchAngle);
        stationHatch.command(isolate?0:H1Angle);
        return true;
    }
    bool requestUndock(){
        if(!docked||releaseRequested)return false;
        if(!departureDoors)departureDoors=DoorRequest{cabinHatch.target>0.,stationHatch.target>0.};
        stationHatchObstructed=cabinHatchObstructed=false;
        releaseRequested=true;
        cabinHatch.command(0.);stationHatch.command(0.);
        return true;
    }
    void cancelUndock(){if(!docked)return;releaseRequested=false;stationHatchObstructed=cabinHatchObstructed=false;dockLatch.command(1);}
    Vec3 dockCm{4755,0,-800};
    void attached(double t){
        const auto pose=dockPose(t,dockCm,coast);
        state=pose.state;attitude=pose.attitude;omega=pose.omega;
        if(docked&&dockLatch.position<1.){
            const Vec3 offset=mul(pose.outward,ReleaseStrokeM*(1.-dockLatch.position));
            const Vec3 strokeVelocity=add(cross(rotate(attitude,omega),offset),
                mul(pose.outward,-ReleaseStrokeM*dockLatch.velocity));
            state.r=add(state.r,mul(offset,.001));
            state.v=add(state.v,mul(strokeVelocity,.001));
        }
        mainForceN=massFlowKgS=0;
        rcs.solve({},{});
    }
    void reset(double t){const auto* path=coast;*this=Flight{};coast=path;attached(t);}
    void resetSealed(double t){
        reset(t);
        passageIsolated=true;
        vestibuleInventoryKnown=true;
        cabinHatch.position=cabinHatch.target=0.;
        stationHatch.position=stationHatch.target=0.;
        cabinLocks.position=cabinLocks.target=1.;
        stationLocks.position=stationLocks.target=1.;
    }
    void undock(double t){departureDoors.reset();vestibuleInventoryKnown=false;cabinLocks.position=cabinLocks.target=1.;cabinLocks.velocity=0.;stationLocks.position=stationLocks.target=1.;stationLocks.velocity=0.;stationHatchObstructed=cabinHatchObstructed=false;attached(t);docked=false;releaseRequested=passageIsolated=false;captureArmed=capturing=returnGuiding=false;captureTime=0;cabinHatch.position=cabinHatch.target=stationHatch.position=stationHatch.target=0;cabinHatch.velocity=stationHatch.velocity=0;dockLatch.position=dockLatch.target=0;dockLatch.velocity=0;}
    DockingError relativeDock(double t) const{return dockingError(*this,dockPose(t,dockCm,coast));}
    struct VestibuleOpening {
        double strokeM,volumeM3,volumeRateM3S,openingAreaM2;
    };
    std::optional<VestibuleOpening> vestibuleOpening(const DockPose& port)const{
        if(!docked||!pressureDoorsLocked())return {};
        const double stroke=ReleaseStrokeM*(1.-dockLatch.position),rate=-ReleaseStrokeM*dockLatch.velocity;
        const Vec3 offset=mul(sub(state.r,port.state.r),1000.);
        const Vec3 portOmega=rotate(port.attitude,port.omega);
        const Vec3 speed=sub(mul(sub(state.v,port.state.v),1000.),cross(portOmega,offset));
        const double positionResidual=length(sub(offset,mul(port.outward,stroke)));
        const double speedResidual=length(sub(speed,mul(port.outward,rate)));
        const double angle=length(rotationVector(product(conjugate(port.attitude),attitude)));
        const double spin=length(sub(rotate(attitude,omega),portOmega));
        if(!(stroke>=0.&&stroke<=ReleaseStrokeM&&positionResidual<=2e-6&&speedResidual<=2e-7&&
            angle<=2e-7&&spin<=2e-7))return {};
        constexpr double apothem=1.183;
        const double perimeter=2.*64.*std::tan(Pi/64.)*apothem,area=.5*perimeter*apothem;
        return VestibuleOpening{stroke,vestibuleVolumeM3+area*stroke,area*rate,perimeter*stroke};
    }
    static bool withinCaptureEnvelope(const DockingError& e) {
        return e.axialM>=-.001&&e.axialM<=CaptureRangeM&&e.lateralM<=.015&&length(e.positionM)<=CaptureRangeM+4.*Pi/180.&&
            e.closingMps>=-.005&&e.closingMps<=std::min(.1,std::max(CaptureCorrectionM,e.axialM))&&
            e.lateralMps<=.02&&length(e.angle)<=Pi/180&&length(e.angularRate)<=.2*Pi/180;
    }
    double captureEnergyRequired(const DockingError& error)const{
        const auto stored=[](double x,double k,double limit) {
            return x<=limit/k?.5*k*x*x:limit*(x-.5*limit/k);
        };
        return 8+stored(length(error.positionM),dryMassKg+fuelKg,1500)
            +stored(length(error.angle),9000,150);
    }
    bool armCapture(double t) {
        if(docked||capturing||mechanicalEnergyJ<8)return false;
        const auto error=relativeDock(t);
        if(error.axialM<-.001||length(error.faceOffsetM)>LocalReturnRangeM||
            (withinCaptureEnvelope(error)&&mechanicalEnergyJ<captureEnergyRequired(error)))return false;
        captureArmed=true;
        return true;
    }
    void cancelCapture() {
        captureArmed=capturing=false;
        captureTime=0;
        dockLatch.command(0);
    }
    bool canGuide(const DockingError& error,const DockPose& target) const {
        const double axial=dot(error.positionM,target.outward);
        const double lateral=length(sub(error.positionM,mul(target.outward,axial)));
        return !docked&&!capturing&&fuelKg>0&&axial>=-.001&&length(error.positionM)<=LocalReturnRangeM
            &&lateral<=5.+axial*std::tan(Pi/12);
    }
    bool startGuide(double t){
        const auto target=dockPose(t,dockCm,coast);
        const auto error=dockingError(*this,target);
        if(!canGuide(error,target))return false;
        // Check the braking distance before accepting a local return. At the outer edge
        // the ship can have outward momentum even while its nose still lies inside the corridor.
        const double range=length(error.positionM);
        const double outwardSpeed=range>1e-8?std::max(0.,dot(error.positionM,error.velocityMps)/range):0.;
        const double closing=std::max(0.,error.closingMps);
        const double inverseTwiceAcceleration=(dryMassKg+fuelKg)/(2*GuideForceN);
        if(range+outwardSpeed*outwardSpeed*inverseTwiceAcceleration>LocalReturnRangeM
            ||closing*closing*inverseTwiceAcceleration>std::max(.001,error.axialM))return false;
        returnGuiding=true;
        lever={};
        mainThrottle=0;
        return true;
    }
    Vec3 referenceAcceleration(double time) const {
        return mul(sub(dockPose(time+.1,dockCm,coast).state.v,dockPose(time-.1,dockCm,coast).state.v),5);
    }
    void advanceGuide(double time,double h,const DockPose& target,const DockingError& error){
        // Establish the approach axis above a stand-off when lateral or attitude errors are large.
        const double standOff=(error.lateralM>.06||length(error.angle)>2*Pi/180)?1.2:(ReleaseStrokeM+.02);
        const auto toGoal=sub(mul(target.outward,standOff),error.positionM);
        const double safeSpeed=std::min(.35,std::sqrt(.032*length(toGoal)));
        const auto desiredVelocity=limited(mul(toGoal,.45),safeSpeed);
        const auto gravityCorrection=mul(sub(referenceAcceleration(time),gravityAt(gravity(),time,state.r)),1000);
        const auto acceleration=add(gravityCorrection,sub(desiredVelocity,error.velocityMps));
        const auto force=limited(mul(acceleration,dryMassKg+fuelKg),GuideForceN);
        const auto angularAcceleration=add(mul(error.angle,.16),error.angularRate);
        const auto manualRotation=rotationCommand;
        const double manualThrottle=mainThrottle;
        const bool damping=dampRotation;
        mainThrottle=0;
        dampRotation=false;
        rotationCommand=limited({angularAcceleration.x*15000/800,angularAcceleration.y*15000/800,
            angularAcceleration.z*9000/800},1);
        step(h,force,{},{},time,gravity());
        rotationCommand=manualRotation;
        mainThrottle=manualThrottle;
        dampRotation=damping;
    }
    bool tryDock(double t) {
        if(docked||capturing||!dockLatch.settled()||dockLatch.position>0)return false;
        const auto error=relativeDock(t);
        if(!withinCaptureEnvelope(error))return false;
        const double escrow=captureEnergyRequired(error);
        if(escrow>mechanicalEnergyJ)return false;
        mechanicalEnergyJ-=escrow;
        capturing=true;
        captureArmed=returnGuiding=false;
        captureTime=0;
        return true;
    }
    void advanceCapture(double time,double h) {
        const auto pose=dockPose(time,dockCm,coast);
        const auto error=dockingError(*this,pose);
        const double mass=dryMassKg+fuelKg;
        // The dock shares the station's prescribed orbit. Feed forward the support acceleration
        // separately from the limited elastic and damping forces so gravity cannot bias the lock.
        const auto support=limited(mul(sub(referenceAcceleration(time),earthGravity(pose.state.r)),1000*mass),400);
        const auto force=add(support,add(limited(mul(error.positionM,-mass),1500),
            limited(mul(error.velocityMps,-2*mass),1500)));
        const auto torque=add(limited(mul(error.angle,9000),150),limited(mul(error.angularRate,30000),150));
        mainThrottle=0;
        rotationCommand={};
        const bool damping=dampRotation;
        dampRotation=false;
        step(h,{},force,torque,time,gravity());
        dampRotation=damping;
        captureTime+=h;
        const auto aligned=relativeDock(time+h);
        if(captureTime>=CaptureTimeLimit||length(aligned.faceOffsetM)>.25||aligned.axialM<-.02){
            cancelCapture();
            return;
        }
        const double residual=length(aligned.positionM);
        const bool seated=residual<=CaptureCorrectionM&&length(aligned.faceOffsetM)<=CaptureCorrectionM
            &&length(aligned.velocityMps)<=.0002&&length(aligned.angle)<=5e-5&&length(aligned.angularRate)<=2e-5;
        if(seated)dockLatch.command(1);
        dockLatch.step(h);
        if(seated&&dockLatch.position==1&&dockLatch.settled()){
            lastCaptureCorrectionM=residual;
            attached(time+h);
            docked=true;
            capturing=false;
            captureTime=0;
        }
    }
    void advanceIdleStationClock(double dt){
        const double time=stationHatchCarry+dt;
        stationHatchCarry=std::max(0.,time-std::floor((time+1e-12)*240.)/240.);
    }
    template<class Sweep> static bool stepHatch(BoundedActuator& leaf,BoundedActuator& locks,double& work,Sweep clear){
        const bool opening=leaf.target>0.;
        const bool locking=!opening&&leaf.position==0.&&leaf.velocity==0.;
        const bool turningLocks=locking||(opening&&(locks.position!=0.||locks.velocity!=0.));
        if(turningLocks)locks.command(locking?1.:0.);
        auto& drive=turningLocks?locks:leaf;
        const double before=drive.position;
        drive.step(1./240.);
        if(std::abs(drive.target-drive.position)<1e-5&&std::abs(drive.velocity)<1e-4){
            drive.position=drive.target;
            drive.velocity=0.;
        }
        if(!turningLocks&&before!=drive.position&&!clear(before,drive.position)){
            drive.position=before;
            drive.velocity=0.;
            return false;
        }
        work+=(turningLocks?8.:12.)*std::abs(drive.position-before);
        return true;
    }
    void advance(double previousTime,double dt,Vec3 forceEciNewton){
        advance(previousTime,dt,forceEciNewton,[](double,double){return true;});
    }
    template<class Sweep> void advance(double previousTime,double dt,Vec3 forceEciNewton,Sweep&& clearH1,bool handTime=true){
        advance(previousTime,dt,forceEciNewton,clearH1,[](double,double){return true;},handTime);
    }
    template<class StationSweep,class ShipSweep> void advance(double previousTime,double dt,Vec3 forceEciNewton,StationSweep&& clearH1,ShipSweep&& clearShip,bool handTime){
        if(dt<=1e-12)return;
        instruments.advance(dt);
        // Inventory validity follows the accepted simulation clock even when
        // accelerated time suspends manual hatch motion.
        if(!vestibuleBoundaryClosed())vestibuleInventoryKnown=false;
        const bool reopenAfterLatch=!passageIsolated&&cabinHatch.target==0.&&stationHatch.target==0.;
        const auto atStop=[](const BoundedActuator& leaf,const BoundedActuator& locks){
            return leaf.position==leaf.target&&leaf.velocity==0.&&locks.velocity==0.&&
                locks.position==(leaf.target==0.?1.:0.);
        };
        if(docked&&!releaseRequested&&!departureDoors&&!reopenAfterLatch&&atStop(cabinHatch,cabinLocks)&&
            atStop(stationHatch,stationLocks)&&dockLatch.position==1&&dockLatch.settled()){
            if(handTime)advanceIdleStationClock(dt);
            attached(previousTime+dt);
            return;
        }
        double left=dt,time=previousTime;
        while(left>1e-12){
            if(!docked){
                if(captureArmed){
                    const auto error=relativeDock(time);
                    if(error.axialM<-.08||length(error.faceOffsetM)>LocalReturnRangeM)captureArmed=false;
                    else if(withinCaptureEnvelope(error))tryDock(time);
                }
                const double h=std::min(left,capturing?1./120:.05);
                if(capturing)advanceCapture(time,h);
                else{
                    dockLatch.step(h);
                    if(returnGuiding){
                        const auto target=dockPose(time,dockCm,coast);
                        const auto error=dockingError(*this,target);
                        if(canGuide(error,target))advanceGuide(time,h,target,error);
                        else returnGuiding=false;
                    }
                    if(!returnGuiding)step(h,forceEciNewton,{},{},time,gravity());
                }
                time+=h;left-=h;
                continue;
            }
            if((!handTime||(stationHatchObstructed&&cabinHatch.position==cabinHatch.target&&cabinHatch.velocity==0&&
                cabinLocks.position==(cabinHatch.target==0.?1.:0.)&&cabinLocks.velocity==0.))&&
                dockLatch.position==1&&dockLatch.settled()&&(!releaseRequested||stationHatchObstructed)){
                if(handTime)advanceIdleStationClock(left);
                break;
            }
            const double h=std::min(left,1./240);left-=h;time+=h;
            if(!releaseRequested&&dockLatch.position==1.&&dockLatch.velocity==0.){
                if(departureDoors){
                    cabinHatch.command(departureDoors->ship?HatchAngle:0.);
                    stationHatch.command(departureDoors->station?H1Angle:0.);
                    passageIsolated=!departureDoors->ship&&!departureDoors->station;
                    departureDoors.reset();
                }else if(!passageIsolated&&cabinHatch.target==0.&&stationHatch.target==0.){
                    cabinHatch.command(HatchAngle);stationHatch.command(H1Angle);
                }
            }
            if(handTime){
                stationHatchCarry+=h;
                if(stationHatchCarry+1e-12>=1./240.){
                    stationHatchCarry=std::max(0.,stationHatchCarry-1./240.);
                    if(!cabinHatchObstructed)cabinHatchObstructed=!stepHatch(cabinHatch,cabinLocks,cabinHatchWorkJ,clearShip);
                    if(!stationHatchObstructed)stationHatchObstructed=!stepHatch(stationHatch,stationLocks,stationHatchWorkJ,clearH1);
                }
            }
            if(releaseRequested&&!hatchBlocked()&&cabinLocks.position==1.&&cabinLocks.velocity==0.&&cabinHatch.position<1e-5&&cabinHatch.settled()&&stationHatch.position<1e-5&&stationHatch.settled()&&stationLocks.position==1.&&stationLocks.velocity==0.)dockLatch.command(0);
            dockLatch.step(h);
            if(!vestibuleBoundaryClosed())vestibuleInventoryKnown=false;
            if(releaseRequested&&dockLatch.position==0.&&dockLatch.velocity==0.){
                undock(time);
                // Source PilotFlight's authored 0.1 m/s spring release; no propellant.
                state.v=add(state.v,mul(stationFrame(time,coast).x,.0001));dampRotation=false;
            }
        }
        if(docked)attached(previousTime+dt);
    }
};
// EvaPhysics.js gives the fictional extended SAFER supply 1,800 s at
// normal flow. Keep it as a fraction instead of inventing a gas mass.
struct SuitJets {
    double reserve=1.;
    static constexpr double NormalAcceleration=.25,NormalBurnSeconds=1800.;
    double burn(double seconds,double flowMultiplier){
        if(seconds<=0||flowMultiplier<=0||reserve<=0)return 0.;
        const double amount=seconds*flowMultiplier/NormalBurnSeconds;
        const double fraction=std::min(1.,reserve/amount);
        reserve=std::max(0.,reserve-amount*fraction);
        return seconds*NormalAcceleration*flowMultiplier*fraction;
    }
};

struct SuitBattery {
    // EMU beginning-of-life reference: NASA NTRS 20160003490, slide 3.
    // The fictional BSA stand takes 0.8 A on VECTOR's 120 V service bus.
    static constexpr double capacityJ=650.*3600.,chargerW=96.,efficiency=.90;
    static double charge(double& fraction,double seconds){
        if(seconds<=0.||fraction>=1.)return 0.;
        const double need=(1.-fraction)*capacityJ;
        const double stored=std::min(need,seconds*chargerW*efficiency);
        fraction=stored>=need?1.:fraction+stored/capacityJ;
        return stored/efficiency;
    }
};

// EVA-07 gas inventory. Baseline metabolic rates are from NASA BVAD Rev 2,
// Table 4-70. Cartridge capacity and circulation rate are game design values.
struct SuitScrubber {
    static constexpr double metabolicW=1.062e6/3600.,oxygenKgPerS=.086/3600.,co2KgPerS=.109/3600.;
    static constexpr double capacityKg=7.*3600.*co2KgPerS,captureKgPerS=2.*co2KgPerS;
    double capturedKg=0.,loopKg=0.;

    void breathe(double& oxygenSeconds,double equivalentSeconds){
        const double used=std::min(oxygenSeconds,std::max(0.,equivalentSeconds));
        oxygenSeconds-=used;
        loopKg+=used*co2KgPerS;
    }
    void circulate(double poweredSeconds){
        const double caught=std::min({loopKg,capacityKg-capturedKg,captureKgPerS*poweredSeconds});
        capturedKg+=caught;loopKg-=caught;
    }
};

// The wearer keeps the pulse across suit changes. The issued game responds
// to thrust, relative motion, braking, a taut tether and a low oxygen supply.
struct CrewVitalSigns {
    double bpm=64.,effort=0.;
    void step(double simSeconds,double realSeconds,double speedMps,double jetGain,
              double workJ,bool taut,bool braking,bool lowOxygen){
        if(simSeconds<=0.)return;
        const double period=std::clamp(realSeconds,0.,.1);
        const double jetUse=jetGain>.10?.9:std::clamp(jetGain/.09,0.,1.)*.5;
        // Positive muscle work over six seconds at baseline metabolism gives
        // the workload contribution for climbing, rail pulls and push-offs.
        effort=std::clamp(effort+workJ/(6.*.24*SuitScrubber::metabolicW)+
            period*(jetUse*.25+(taut?.4:0.)-.08),0.,1.);
        const double target=62.+35.*effort+8.*std::clamp(speedMps,0.,3.)+
            (taut?22.:0.)+(braking?6.:0.)+(lowOxygen?25.:0.);
        bpm=std::clamp(bpm+(target-bpm)*(-std::expm1(-std::min(simSeconds,1.)/6.)),60.,140.);
    }
};

// Exact speed ratio for constant-density, still air: dv/dt = -rho CdA v^2 / (2m).
// Effective areas are gameplay estimates, not measured suit coefficients.
inline double driftRatio(double speedMps,double seconds,double pressureKPa,double tempC,bool suited){
    if(pressureKPa<=0. || seconds<=0. || speedMps<=0. || tempC<=-273.15)return 1.;
    const double density=1000.*pressureKPa/(287.05*(273.15+tempC));
    return 1./(1.+density*(suited?.85:.55)*speedMps*seconds/(2.*(suited?180.:90.)));
}
// A stretching line resists motion. During recoil it cannot push the wearer.
inline double tetherTensionN(double extensionM,double radialMps){
    return extensionM<=0.?0.:std::clamp(400.*extensionM+140.*radialMps,0.,2500.);
}
struct Airlock {
    enum class Access { Idle, Exterior, Interior };
    static constexpr double FullPressure=101.325,DepressSeconds=8.,RepressSeconds=6.;
    static constexpr double FullOxygenSeconds=6.*3600.,BatterySeconds=8.*3600.;
    Access access=Access::Idle;
    double pressureKPa=101.325, oxygenSeconds=FullOxygenSeconds,batteryFraction=1.;
    SuitScrubber scrubber;
    // Effective resistance of this garment at the shoulder and hips, and
    // mechanical efficiency used for the avatar's contact-work model.
    static constexpr double articulationN=45.,muscleEfficiency=.24;
    double pendingWearerWorkJ=0.;
    bool lowOxygen()const{return oxygenSeconds<.1*FullOxygenSeconds;}
    void muscleWork(double mechanicalJ){
        pendingWearerWorkJ+=std::max(0.,mechanicalJ);
        if(suited&&mechanicalJ>0.)scrubber.breathe(oxygenSeconds,mechanicalJ/(muscleEfficiency*SuitScrubber::metabolicW));
    }
    void contactMotion(double massKg,double fromSpeedSquaredCm,double toSpeedSquaredCm){
        const double kineticChangeJ=.00005*massKg*(toSpeedSquaredCm-fromSpeedSquaredCm);
        // The avatar spends a quarter of the positive-work cost during braking.
        muscleWork(kineticChangeJ>=0.?kineticChangeJ:-.25*kineticChangeJ);
    }
    double innerProgress=1,outerProgress=0;
    bool innerOpen=true,outerOpen=false,pumping=false,targetVacuum=false,suited=false;
    bool innerObstructed=false,outerObstructed=false;
    bool toggleInner() {if(access!=Access::Idle||(!innerOpen&&(outerOpen||outerProgress>.001||pumping||pressureKPa<100.8)))return false;innerOpen=!innerOpen;return true;}
    bool toggleOuter() {if(access!=Access::Idle||(!outerOpen&&(innerOpen||innerProgress>.001||pumping||pressureKPa>.5||!suited)))return false;outerOpen=!outerOpen;return true;}
    bool cycle() {if(access!=Access::Idle||innerOpen||outerOpen||innerProgress>.001||outerProgress>.001||pumping)return false;pumping=true;targetVacuum=pressureKPa>50;return true;}
    bool requestAccess(Access destination) {
        if(destination==Access::Idle||access!=Access::Idle||pumping||(destination==Access::Exterior&&!suited))return false;
        access=destination;
        commandAccess();
        return true;
    }
    bool returnToStation() {
        if(access==Access::Exterior||(pumping&&targetVacuum)){
            // Stop drawing gas before reversing the sequence. commandAccess
            // closes the outer leaf before it can admit any cabin air.
            pumping=false;targetVacuum=false;access=Access::Interior;
            commandAccess();
            return true;
        }
        return requestAccess(Access::Interior);
    }
    void commandAccess(){
        if(access==Access::Idle||pumping)return;
        const bool outside=access==Access::Exterior;
        if(outside&&!suited){access=Access::Idle;return;}
        const bool equalized=outside?pressureKPa<=.5:pressureKPa>=100.8;
        const bool peerClosed=(outside?innerProgress:outerProgress)<=.000001;
        innerOpen=!outside&&peerClosed&&equalized;
        outerOpen=outside&&peerClosed&&equalized;
        if(!equalized&&innerProgress<=.000001&&outerProgress<=.000001){pumping=true;targetVacuum=outside;}
        if(equalized&&peerClosed&&(outside?outerProgress:innerProgress)>=.999999)access=Access::Idle;
    }
    static double ease(double p){return p*p*(3-2*p);}
    template<class Clearance> void advanceLeaves(double seconds,Clearance&& clear) {
        const double nextInner=innerProgress+std::clamp((innerOpen?1.:0.)-innerProgress,-seconds/2.5,seconds/2.5);
        const double nextOuter=outerProgress+std::clamp((outerOpen?1.:0.)-outerProgress,-seconds/4,seconds/4);
        const bool allowInner=nextInner<=innerProgress||(!pumping&&outerProgress<=.001&&pressureKPa>=100.8);
        const bool allowOuter=nextOuter<=outerProgress||(!pumping&&innerProgress<=.001&&pressureKPa<=.5);
        innerObstructed=nextInner!=innerProgress&&!clear(true,innerProgress,nextInner);
        outerObstructed=nextOuter!=outerProgress&&!clear(false,outerProgress,nextOuter);
        if(allowInner&&!innerObstructed)innerProgress=nextInner;
        if(allowOuter&&!outerObstructed)outerProgress=nextOuter;
        if(pumping){
            const double target=targetVacuum?0.:FullPressure;
            const double step=FullPressure*seconds/(targetVacuum?DepressSeconds:RepressSeconds);
            pressureKPa+=std::clamp(target-pressureKPa,-step,step);
            if(std::abs(target-pressureKPa)<1e-6){pressureKPa=target;pumping=false;}
        }
    }
    template<class Clearance> void advance(double seconds,bool usingSuit,Clearance&& clear,bool helmetLamp=false) {
        if(!(seconds>0))return;
        if(suited&&usingSuit){
            // Player.js defines eight hours of life-support power at baseline
            // and a 60% increase with the issued helmet lamp energised.
            const double draw=(helmetLamp?1.6:1.)/BatterySeconds;
            const double poweredSeconds=std::min(seconds,batteryFraction/draw);
            scrubber.breathe(oxygenSeconds,poweredSeconds);
            scrubber.circulate(poweredSeconds);
            scrubber.breathe(oxygenSeconds,seconds-poweredSeconds);
            batteryFraction=std::max(0.,batteryFraction-seconds*draw);
        }
        while(seconds>1e-9){
            commandAccess();
            double step=seconds;
            if(access!=Access::Idle){
                // Split at real actuator / pressure endpoints even on time warp.
                // An obstruction holds the sequence at the existing pose.
                for(double event:{std::abs((innerOpen?1.:0.)-innerProgress)*2.5,
                    std::abs((outerOpen?1.:0.)-outerProgress)*4.,
                    pumping?std::abs((targetVacuum?0.:FullPressure)-pressureKPa)*(targetVacuum?DepressSeconds:RepressSeconds)/FullPressure:0.})
                    if(event>1e-9)step=std::min(step,event);
            }
            advanceLeaves(step,clear);
            seconds-=step;
            if(innerObstructed||outerObstructed)break;
        }
        commandAccess();
    }
    void advance(double seconds,bool usingSuit) {
        advance(seconds,usingSuit,[](bool,double,double){return true;});
    }
};
}
