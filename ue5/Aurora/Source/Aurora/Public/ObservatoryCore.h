#pragma once
#include "RoomLightingCircuit.h"
#include <limits>

namespace AuroraSim {
struct Observatory {
    enum class Phase { Docked, Closing, Evacuating, Retracting, Observing, Parking, Extending, Pressurizing, Opening, Releasing, Capturing, Stopping, Stopped };
    Phase phase=Phase::Docked;
    BoundedActuator az{0,0,0,-2.356194490192345,2.356194490192345,.05235987756,.01745329252};
    BoundedActuator el{0,0,0,-.0872664626,1.4835298642,.05235987756,.01745329252};
    BoundedActuator hatch{1,1,0,0,1,.65,1.5};
    BoundedActuator bridge{1,1,0,0,1,.375,.46875};
    BoundedActuator cover{1,1,0,0,1,.6,1.2};
    BoundedActuator shutter{0,0,0,0,1,3,12};
    double pressureKPa=101.3,airbankKg=20-101300*.85/(287*293),compressorWh=0,airLostKg=0;
    BoundedActuator solarStop{0,0,0,0,1,2,8};
    BoundedActuator filterWheel{0,0,0,-4*Pi,4*Pi,Pi,2*Pi};
    BoundedActuator focusMm{0,0,0,-2,30,10,20};
    BoundedActuator mirrorXArcsec{0,0,0,-120,120,120,240},mirrorYArcsec{0,0,0,-120,120,120,240};
    static constexpr double ArcsecRad=Pi/648000.;
    bool autoFocus=true;
    double opticalRangeKm=std::numeric_limits<double>::infinity();
    double exposureEV=0.,latchSeconds=0.;
    bool neutralFilter=false;
    bool stationObscured=false;
    bool returnPending=false;
    bool seated=false,solarFilter=false,ocular=false,sunGuard=false;
    bool shutterRequested=true;
    Vec3 sunInMount{};
    bool tracking=false,targetNearSun=false,opticalNearSun=false,manualSlew=false;
    double manualAzRate=0.,manualElRate=0.;
    bool mainPower=true,backupEnabled=true,crewPresent=false,cranking=false;
    double backupWh=500.,oxygenKg=.12,co2CapacityKg=.14,sessionSeconds=0.,electricalWh=0.,consumptionW=0.;
    double motorWorkJ=0.,brakeHeatJ=0.,manualJ=0.,manualWorkJ=0.;
    RoomLightingCircuit cabinLights;
    bool powered()const{return mainPower||(backupEnabled&&backupWh>0.);}
    static constexpr double ChamberM3=.85,GasR=287,TemperatureK=293;
    bool parked()const{
        return std::abs(az.position)<1e-5&&std::abs(el.position)<1e-5&&
            std::abs(az.velocity)<1e-6&&std::abs(el.velocity)<1e-6;
    }
    bool canBoard()const{
        const auto open=[](const BoundedActuator& drive){return drive.position==1.&&drive.velocity==0.;};
        return phase==Phase::Docked&&parked()&&open(hatch)&&open(bridge)&&std::abs(pressureKPa-101.3)<=.5;
    }
    bool emergencyStop(){
        if(phase!=Phase::Observing&&phase!=Phase::Parking)return false;
        phase=Phase::Stopping;returnPending=false;manualSlew=false;
        ocular=false;shutter.command(0.);
        return true;
    }
    bool requestObserve(){
        if(phase==Phase::Stopped&&(seated||crewPresent)&&powered()){
            phase=Phase::Observing;return true;
        }
        if(!canBoard()||(!seated&&!crewPresent)||!powered())return false;
        returnPending=false;sessionSeconds=0.;phase=Phase::Closing;
        hatch.command(0);return true;
    }
    void requestDock(){
        if(phase==Phase::Docked||phase==Phase::Opening||phase==Phase::Pressurizing||phase==Phase::Extending||phase==Phase::Capturing)return;
        ocular=false;manualSlew=false;shutter.command(0);cover.command(1);
        if(phase==Phase::Evacuating||phase==Phase::Releasing){
            latchSeconds=0.;phase=Phase::Pressurizing;
        }else if(phase==Phase::Closing||phase==Phase::Retracting){
            returnPending=true;
        }else{
            phase=Phase::Parking;az.command(0);el.command(0);
        }
    }
    void setPower(bool main,bool backup){
        mainPower=main;backupEnabled=backup;
        if(!powered()){consumptionW=0.;cabinLights.powerW=0.;}
        if(!main&&seated)requestDock();
    }
    bool pointingAvailable()const{return phase==Phase::Observing&&(seated||crewPresent)&&powered()&&hatch.position==0.&&bridge.position==0.;}
    bool command(double a,double e){if(!pointingAvailable()||a<az.min||a>az.max||e<el.min||e>el.max)return false;manualSlew=false;az.command(a);el.command(e);return true;}
    void manualPoint(double right,double up,double fieldDeg,bool fast){
        if(phase==Phase::Stopped&&(right||up))requestObserve();
        if(!pointingAvailable())return;
        if(!manualSlew&&!right&&!up)return;
        const double speed=(fast?3.:std::min(3.,fieldDeg*.75))*Pi/180.;
        manualSlew=true;manualAzRate=-right*speed;manualElRate=up*speed;
    }
    double apertureM()const{return solarFilter?.5:6.;}
    bool solarEntranceActive()const{return solarFilter&&filterAligned()&&cover.position>.999&&solarStop.position>.999;}
    // Centres are relative to the physical entrance in km. A ray missing
    // both bodies focuses at infinity, even if the mount tracks a named body.
    static double surfaceRangeKm(Vec3 direction,Vec3 earthCentre,Vec3 moonCentre){
        const auto intersect=[&](Vec3 centre,double radius){
            const double along=dot(centre,direction);
            const double disc=along*along-dot(centre,centre)+radius*radius;
            if(disc>=0.){
                const double root=std::sqrt(disc);
                if(along-root>1.e-6)return along-root;
                if(along+root>1.e-6)return along+root;
            }
            return std::numeric_limits<double>::infinity();
        };
        return std::min(intersect(earthCentre,EarthMeanRadiusKm),intersect(moonCentre,1737.4));
    }
    void measureRange(Vec3 direction,Vec3 earthCentre,Vec3 moonCentre){
        opticalRangeKm=surfaceRangeKm(direction,earthCentre,moonCentre);
        if(autoFocus)focusMm.command(bestFocusMm());
    }
    double bestFocusMm()const{
        constexpr double focalLengthM=60.;
        const double distanceM=1000.*opticalRangeKm;
        return std::isfinite(distanceM)&&distanceM>focalLengthM?1000.*focalLengthM*focalLengthM/(distanceM-focalLengthM):0.;
    }
    void engageAutoFocus(){autoFocus=true;focusMm.command(bestFocusMm());}
    double defocusRadians()const{return apertureM()*std::abs(focusMm.position-bestFocusMm())*.001/(60.*60.);}
    double geometricBlurRadians()const{
        const double collimation=.08*ArcsecRad*std::hypot(mirrorXArcsec.position,mirrorYArcsec.position);
        return std::hypot(defocusRadians(),collimation);
    }
    double transmission()const{return solarFilter?1.e-5:neutralFilter?.082:.82;}
    double filterAngle()const{return solarFilter?-2.*Pi/3.:neutralFilter?2.*Pi/3.:0.;}
    bool filterAligned()const{return std::abs(std::remainder(filterWheel.position-filterAngle(),2.*Pi))<1.e-5&&std::abs(filterWheel.velocity)<1.e-5;}
    double detectorGain()const{
        if(!clearOptics())return 0.;
        const double ratio=apertureM()/6.;
        return std::min(40.,transmission()*ratio*ratio*std::exp2(exposureEV));
    }
    void selectFilter(bool solar,bool neutral){
        if(solar==solarFilter&&neutral==neutralFilter)return;
        solarFilter=solar;neutralFilter=!solar&&neutral;shutter.command(0.);
        exposureEV=solar?std::log2(.82*144./1.e-5):0.;
    }
    bool clearOptics()const{
        const bool apertureReady=solarFilter?cover.position>.999&&solarStop.position>.999:
            cover.position<.001&&solarStop.position<.001;
        return !stationObscured&&shutterRequested&&powered()&&phase==Phase::Observing&&(seated||crewPresent)&&shutter.position>.999&&
            apertureReady&&filterAligned()&&(!(sunGuard||targetNearSun||opticalNearSun)||solarFilter);
    }
    void step(double dt){
        while(dt>1e-10){
            const double h=std::min(dt,1./120);dt-=h;
            if(mainPower||!powered()){advance(h,mainPower);continue;}
            auto candidate=*this;
            candidate.advance(h,true);
            if(candidate.consumptionW*h/3600.<=backupWh){
                candidate.backupWh=std::max(0.,backupWh-candidate.consumptionW*h/3600.);
                if(candidate.backupWh==0.){candidate.cabinLights.powerW=0.;candidate.consumptionW=0.;}
                *this=candidate;continue;
            }
            // Resolve the last powered fraction before a finite reserve opens the relay.
            double lo=0.,hi=h;
            for(int i=0;i<32;++i){
                const double span=(lo+hi)*.5;
                candidate=*this;candidate.advance(span,true);
                if(candidate.consumptionW*span/3600.<=backupWh)lo=span;else hi=span;
            }
            if(lo>0.)advance(lo,true);
            backupWh=0.;advance(h-lo,false);
        }
    }
private:
    static void stepManualAxis(BoundedActuator& axis,double rate,double h){
        const double margin=std::min(axis.maxSpeed/30.,(axis.max-axis.min)*.05);
        const auto limit=[&](double remaining){
            return std::sqrt(2.*axis.maxAcceleration*std::max(0.,remaining-margin));
        };
        const double demand=std::clamp(rate,-limit(axis.position-axis.min),limit(axis.max-axis.position));
        const double next=axis.velocity+std::clamp(demand-axis.velocity,-axis.maxAcceleration*h,axis.maxAcceleration*h);
        if(std::abs(axis.velocity)<=axis.maxAcceleration*h&&std::abs(demand)<1.e-10){
            axis.velocity=0.;
        }else{
            const double position=axis.position+.5*(axis.velocity+next)*h;
            axis.position=std::clamp(position,axis.min,axis.max);
            axis.velocity=position==axis.position?next:0.;
        }
        axis.command(axis.position);
    }
    void updateSunGuard(){
        if(dot(sunInMount,sunInMount)<.5)return;
        const Vec3 direction{-std::sin(az.position)*std::cos(el.position),std::sin(el.position),
            -std::cos(az.position)*std::cos(el.position)};
        constexpr double Degree=Pi/180.;
        const double speed=std::abs(az.velocity)+std::abs(el.velocity);
        const bool acquired=tracking&&speed<.5*Degree&&std::abs(az.target-az.position)<.05*Degree&&
            std::abs(el.target-el.position)<.05*Degree;
        const double stoppingArc=acquired?.5*speed*std::max(std::abs(az.velocity),std::abs(el.velocity))/az.maxAcceleration:
            az.maxSpeed*az.maxSpeed/az.maxAcceleration;
        const double guard=7.*Degree+stoppingArc+(sunGuard?(acquired?.25:2.)*Degree:0.);
        sunGuard=dot(direction,sunInMount)>std::cos(guard);
    }
    void advance(double h,bool supply){
        if(h<=0.)return;
        if(supply){focusMm.step(h);mirrorXArcsec.step(h);mirrorYArcsec.step(h);}
        updateSunGuard();
        if((seated||crewPresent)&&phase!=Phase::Docked){
            sessionSeconds+=h;oxygenKg=std::max(0.,oxygenKg-.00001*h);
            co2CapacityKg=std::max(0.,co2CapacityKg-.0000116*h);
            if(sessionSeconds>=7200.||oxygenKg<.015||co2CapacityKg<.015||(!mainPower&&backupWh<60.))requestDock();
        }
        if(cranking&&seated&&!supply){
            manualJ=std::min(1000.,manualJ+100.*h);requestDock();
        }
        const double oldAz=az.velocity,oldEl=el.velocity,beforeCompressor=compressorWh;
        const bool manual=!supply&&manualJ>=41.2*h&&phase!=Phase::Docked;
        const bool mechanisms=supply||manual;
        if(mechanisms){
            if(phase==Phase::Observing&&!pointingAvailable()){az.command(az.position);el.command(el.position);}
            if(phase==Phase::Closing&&hatch.position==0.&&hatch.velocity==0.){
                phase=returnPending?Phase::Pressurizing:Phase::Evacuating;returnPending=false;
            }
            if(phase==Phase::Evacuating){
                // Source GondolaController: finite isothermal airbank and bounded compressor work.
                const double rt=GasR*TemperatureK,requested=std::max(0.,std::min(8*h,pressureKPa-.1))*1000*ChamberM3/rt;
                const double inlet=std::max(.1,pressureKPa-requested*rt/(1000*ChamberM3)),outlet=(airbankKg+requested)*rt/2000;
                const double joulesPerKg=rt*std::max(0.,std::log(std::max(1.,outlet/inlet)))/.6;
                const double pumpBudget=supply?20000*h:std::max(0.,manualJ-41.2*h);
                const double mass=std::min(requested,pumpBudget/std::max(joulesPerKg,1.));
                if(!supply){const double work=mass*joulesPerKg;manualJ-=work;manualWorkJ+=work;}
                airbankKg+=mass;compressorWh+=mass*joulesPerKg/3600;pressureKPa=std::max(.1,pressureKPa-mass*rt/(1000*ChamberM3));
                if(pressureKPa<=.1+1e-8){phase=Phase::Releasing;latchSeconds=0.;}
            }else if(phase==Phase::Releasing){
                latchSeconds+=h;
                if(latchSeconds>=1.5){
                    airLostKg+=pressureKPa*1000*ChamberM3/(GasR*TemperatureK);
                    pressureKPa=0.;phase=Phase::Retracting;latchSeconds=0.;bridge.command(0.);
                }
            }
            if(phase==Phase::Retracting&&bridge.position==0.&&bridge.velocity==0.){
                phase=Phase::Observing;
                if(returnPending){returnPending=false;requestDock();}
            }
            // With the optical power isolated, the hand crank returns the occupied
            // mount and bridge independently of the cover and shutter.
            if(phase==Phase::Parking&&parked()&&(manual||(cover.settled()&&shutter.settled()))){
                az.velocity=el.velocity=0.;phase=Phase::Extending;bridge.command(1);
            }
            if(phase==Phase::Extending&&bridge.position==1.&&bridge.velocity==0.){
                phase=Phase::Capturing;latchSeconds=0.;
            }else if(phase==Phase::Capturing){
                latchSeconds+=h;
                if(latchSeconds>=1.5){phase=Phase::Pressurizing;latchSeconds=0.;}
            }
            if(phase==Phase::Pressurizing){
                const double rt=GasR*TemperatureK,delta=std::min(8*h,std::max(0.,101.3-pressureKPa));
                const double equilibrium=std::max(0.,(airbankKg*rt/2000-pressureKPa)*1000/(rt*(.5+1/ChamberM3)));
                const double mass=std::min({delta*1000*ChamberM3/rt,airbankKg,equilibrium});
                airbankKg-=mass;pressureKPa+=mass*rt/(1000*ChamberM3);
                if(pressureKPa>101.299){phase=Phase::Opening;hatch.command(1);}
            }
            if(phase==Phase::Opening&&hatch.position==1.&&hatch.velocity==0.)phase=Phase::Docked;
            if(phase==Phase::Observing){
                const bool protectedCover=solarFilter||sunGuard||targetNearSun;
                if(shutter.position<.001){
                    filterWheel.command(filterWheel.position+std::remainder(filterAngle()-filterWheel.position,2.*Pi));
                    solarStop.command(solarFilter&&filterAligned()&&cover.position>.999&&cover.settled()?1.:0.);
                    // Retract the subaperture before uncovering the primary mirror.
                    if(protectedCover||solarStop.position<.001)cover.command(protectedCover?1.:0.);
                }
                const bool ready=filterAligned()&&cover.position==cover.target&&cover.velocity==0.&&
                    solarStop.position==solarStop.target&&solarStop.velocity==0.&&(solarFilter?
                    cover.position>.999&&solarStop.position>.999:cover.position<.001&&solarStop.position<.001);
                shutter.command(shutterRequested&&(seated||crewPresent)&&ready&&(!(sunGuard||targetNearSun)||solarFilter)?1:0);
            }else if(shutter.position<.001)solarStop.command(0.);
            hatch.step(h);bridge.step(h);
            if(supply){
                shutter.step(h);
                if(shutter.position<.001){
                    cover.step(h);solarStop.step(h);
                    filterWheel.step(h);
                    const double wrapped=std::remainder(filterWheel.position,2.*Pi);
                    filterWheel.target+=wrapped-filterWheel.position;filterWheel.position=wrapped;
                }
            }
            if(manual){manualJ-=40.*h;manualWorkJ+=40.*h;}
        }
        if(phase==Phase::Stopping){
            const auto brake=[&](BoundedActuator& axis){
                const double elapsed=std::min(h,std::abs(axis.velocity)/axis.maxAcceleration);
                const double next=axis.velocity-std::copysign(axis.maxAcceleration*elapsed,axis.velocity);
                axis.position=std::clamp(axis.position+.5*(axis.velocity+next)*elapsed,axis.min,axis.max);
                axis.velocity=std::abs(next)<1.e-10?0.:next;
                axis.command(axis.position);
            };
            brake(az);brake(el);
            if(az.velocity==0.&&el.velocity==0.)phase=Phase::Stopped;
        }else if(phase==Phase::Observing||phase==Phase::Parking){
            if(supply){
                const bool hold=(sunGuard||targetNearSun||solarFilter)&&cover.position<.99999;
                const auto drive=[&](BoundedActuator& axis){
                    const double target=axis.target;
                    if(hold)axis.command(axis.position);
                    axis.step(h);axis.command(target);
                };
                if(manualSlew&&phase==Phase::Observing){
                    stepManualAxis(az,(hold||!pointingAvailable())?0.:manualAzRate,h);
                    stepManualAxis(el,(hold||!pointingAvailable())?0.:manualElRate,h);
                }else{drive(az);drive(el);}
            }
            else{
                const auto unpowered=[&](BoundedActuator& axis){
                    if(manual&&phase==Phase::Parking){
                        auto screw=axis;screw.maxSpeed=Pi/1800.;screw.maxAcceleration=Pi/9000.;
                        screw.command(0.);screw.step(h);axis.position=screw.position;axis.velocity=screw.velocity;
                    }else{
                        const double next=axis.velocity+std::clamp(-axis.velocity,-axis.maxAcceleration*h,axis.maxAcceleration*h);
                        axis.position=std::clamp(axis.position+.5*(axis.velocity+next)*h,axis.min,axis.max);axis.velocity=next;
                    }
                };
                unpowered(az);unpowered(el);
            }
        }
        const double azWork=.5*250000.*(az.velocity*az.velocity-oldAz*oldAz);
        const double elWork=.5*170000.*(el.velocity*el.velocity-oldEl*oldEl);
        const double work=std::max(0.,azWork)+std::max(0.,elWork);
        brakeHeatJ+=std::max(0.,-azWork)+std::max(0.,-elWork);
        if(supply)motorWorkJ+=work;
        else if(manual){
            const double used=std::min(manualJ,2.*(work+50.*(std::abs(az.velocity)+std::abs(el.velocity))*h));
            manualJ-=used;manualWorkJ+=used;
        }
        cabinLights.advance(h,2,supply);
        const double pumpW=(compressorWh-beforeCompressor)*3600./h;
        consumptionW=supply?(seated?220.:20.)-8.3+cabinLights.powerW+
            (std::abs(az.velocity)+std::abs(el.velocity)>1.e-6?60.:0.)+work/(h*.7)+pumpW:0.;
        electricalWh+=consumptionW*h/3600.;
    }
};
}
