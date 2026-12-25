#include "FlightCore.h"
#include "RingDrift.h"
#include "RadiatorApproach.h"
#include "VectorEnvironment.h"
#include "RadiatorSlide.h"
#include "CommonStowageCore.h"
#include <iostream>
#include <limits>
using namespace AuroraSim;

int main(){
    int failures=0;
    auto check=[&](bool value,const char* label){
        if(!value){++failures;std::cerr<<"FAIL "<<label<<'\n';}
    };
    // The J2 field is axisymmetric. Energy and axial angular momentum
    // are invariants even when the orbital plane precesses.
    const auto energy=[](State s){
        const double r=length(s.r),z=s.r.z/r;
        const double ratio=EarthEquatorialRadiusKm/r;
        return .5*dot(s.v,s.v)-MuEarth/r*(1.-.5*J2*ratio*ratio*(3*z*z-1));
    };
    State s={{6800,0,0},{0,5.,5.8}};
    const double e0=energy(s),l0=cross(s.r,s.v).z;
    double de=0.,dl=0.;
    for(int i=0;i<1440;++i){
        integrate(s,60.);
        de=std::max(de,std::abs(energy(s)/e0-1));
        dl=std::max(dl,std::abs(cross(s.r,s.v).z/l0-1));
    }
    std::cout<<"24 h Earth+J2 peak relative energy error "<<de<<", axial momentum "<<dl<<'\n';
    check(std::isfinite(length(s.r))&&de<1.e-9&&dl<1.e-9,"24 h orbital drift");
    // A circular equatorial orbit includes the extra equatorial J2 attraction.
    const double r=6800.,v=std::sqrt(-earthGravity({r,0,0}).x*r);
    s={{r,0,0},{0,v,0}};
    integrate(s,2*Pi*r/v);
    const double errorM=1000.*length(sub(s.r,{r,0,0}));
    std::cout<<"equatorial return error (m) "<<errorM<<'\n';
    check(errorM<.001,"one orbit closure");
    check(length(GravityField::tidal({},{384400.,0.,0.},4902.8))<1.e-18,"tidal origin");
    check(driftRatio(3.,120.,0.,21.,false)==1.,"vacuum inertia");
    StationCoast coast;
    coast.begin(0.);
    const Vec3 centreCm{9800.,0.,1395.};
    const auto attached=attachedState(10.,centreCm,&coast);
    const auto frame=stationFrame(10.,&coast);
    const auto released=ReleasedRadiator::separate(coast,10.,centreCm,.6,.008,.1875);
    check(length(sub(released.centre.r,attached.r))<1e-12,"continuous release position");
    check(length(sub(mul(sub(released.centre.v,attached.v),1000.),mul(frame.y,.1875)))<1e-10,
          "release adds no impulse beyond prior guide speed");
    check(length(sub(rotate(released.attitude,{0,1,0}),frame.y))<1e-10,"span radial at release");
    const auto spinEnergy=[](const ReleasedRadiator& part){
        return .5*dot(part.angularMomentum,rotate(part.attitude,part.omega(part.attitude)));
    };
    auto flight=released;
    flight.advance(10.,600.,nullptr);
    check(length(sub(flight.angularMomentum,released.angularMomentum))==0.,"free angular momentum");
    check(std::abs(spinEnergy(flight)/spinEnergy(released)-1.)<1e-6,"free rotational energy");
    check(std::abs(energy(flight.centre)/energy(released.centre)-1.)<1e-9,"panel orbital energy");
    check(length(sub(flight.centre.r,coast.sample(610.).r))>.12,"panel drifts away from station");
    ReleasedRadiator target;
    const auto warning=[&](Vec3 posM,Vec3 velMps,Vec3 back=Vec3{0.,-1.,0.}){
        return RadiatorApproach::predict(target,{mul(posM,.001),mul(velMps,.001)},back);
    };
    check(!warning({0,0,4},{0,0,-1}).risk(),"no alarm before separation");
    target.free=true;
    const auto normal=warning({0,0,4},{0,0,-1});
    check(normal.seconds>3.32&&normal.seconds<3.35,"broadside time to approach");
    check(!warning({0,0,4},{0,0,1}).risk(),"receding track");
    check(!warning({0,0,10},{0,0,-1}).risk(),"beyond warning horizon");
    check(!warning({4.2,0,4},{0,0,-1}).risk(),"clear near miss outside plate edge");
    check(warning({4.2,0,4},{0,0,-1},{-1,0,0}).risk(),"torso exposed despite clear helmet");
    check(warning({0,0,10},{0,0,-100}).risk(),"fast crossing between consecutive samples");
    check(!warning({3.,0.,.8},{0,0,0}).risk(),"stationary clearance");
    target.angularMomentum={0.,-.01*ReleasedRadiator::inertia.y,0.};
    check(warning({3.,0.,.8},{0,0,0}).risk(),"rotating leading edge approaches stationary wearer");
    // Frictionless normal contact. Momentum is evaluated about the plate
    // centre and energy in a local inertial frame, all in SI.
    for(const double armLength:{0.,3.,7.}){
        ReleasedRadiator part;
        part.free=true;
        const Vec3 n{0.,0.,1.},arm{0.,armLength,.2},v0{.5,0.,-4.};
        constexpr double suitKg=180.,panelKg=ReleasedRadiator::massKg;
        const auto hit=part.strike(n,arm,v0,0.,1./suitKg);
        const auto suitV=add(v0,mul(n,hit.impulseNs/suitKg));
        const auto panelV=mul(part.centre.v,1000.);
        const auto contactV=add(panelV,cross(part.omega(part.attitude),arm));
        const auto deltaP=mul(sub(suitV,v0),suitKg);
        const double loss=.5*suitKg*(dot(v0,v0)-dot(suitV,suitV))-
            panelKg*(.5*dot(panelV,panelV)+spinEnergy(part));
        check(length(add(deltaP,mul(panelV,panelKg)))<1e-9,"reciprocal linear impulse");
        check(length(add(cross(arm,deltaP),mul(part.angularMomentum,panelKg)))<1e-9,"reciprocal torque");
        check(std::abs(dot(sub(suitV,contactV),n)-1.)<1e-10,"relative contact rebound");
        check(part.damageSite&&length(sub(*part.damageSite,arm))<1e-10,"strongest hit is recorded in panel coordinates");
        check(std::abs(hit.lostJ-loss)<1e-8&&part.dented(),"absorbed energy and damage");
        check(part.strike(n,arm,sub(suitV,panelV),0.,1./suitKg).impulseNs==0.,"separation has no second impulse");
        const auto second=part.strike(n,{0.,0.,.2},{0.,0.,-1.},0.,1./suitKg);
        check(part.damageSite&&length(sub(*part.damageSite,arm))<1e-10,"weak contact preserves damage location");
        check(std::abs(second.departureMps-.08)<1e-10&&part.peakLossJ==hit.lostJ,"damaged panel remains less elastic");
    }
    ReleasedRadiator tilted;
    tilted.free=true;
    tilted.attitude=ReleasedRadiator::pose(frame,.85);
    const Vec3 rear{2.,-3.,-.2};
    const auto axis=rotate(tilted.attitude,{0.,0.,-1.});
    tilted.strike(axis,rotate(tilted.attitude,rear),mul(axis,-4.),0.,1./180.);
    check(tilted.damageSite&&length(sub(*tilted.damageSite,rear))<1e-9,"back side remains correct after rotation");
    check(!ReleasedRadiator::validSite({0.,8.,0.})&&!ReleasedRadiator::validSite({0.,0.,.3}),"reject invalid stored damage sites");
    ReleasedRadiator gentle;
    gentle.free=true;
    check(gentle.strike({0.,0.,1.},{0.,0.,.2},{0.,0.,-.1},0.,1./180.).impulseNs>0.&&!gentle.dented(),
        "gentle contact leaves panel intact");
    VectorEnvironment puncture;
    const double initialMass=puncture.totalKg(),initialFraction=puncture.oxygenPercent();
    check(puncture.startLeak()&&!puncture.startLeak()&&puncture.leakKgS()>.04&&puncture.leakKgS()<.06,"18 mm aperture");
    auto coarse=puncture;
    coarse.vent(60.);
    for(int i=0;i<3600;++i)puncture.vent(1./60.);
    check(std::abs(puncture.escapedKg-coarse.escapedKg)<1e-9&&puncture.pressureKPa()<101.&&
        std::abs(puncture.oxygenPercent()-initialFraction)<1e-9,"mixture and step invariance");
    puncture.clampLeak();
    const double retainedPressure=puncture.pressureKPa();
    puncture.vent(100.);
    check(!puncture.startLeak()&&puncture.pressureKPa()==retainedPressure,"clamp stops flow without restoring gas");
    coarse.step(1./60.,false,false,false,0.,0.,false);
    check(coarse.escapedKg>puncture.escapedKg,"unpowered leak");
    coarse.vent(1e6);
    check(coarse.escapedKg==12.&&coarse.leakKgS()==0.&&coarse.breach&&
        std::abs(coarse.totalKg()+coarse.escapedKg-initialMass)<1e-8,"passive shutoff and mass balance");
    VectorEnvironment full,isolated;
    isolated.radiatorR4Offline=true;
    for(auto* env:{&full,&isolated})env->stepHeat(1.,false,1.,1.,0.,0.,0.);
    check(isolated.coolingW==.75*full.coolingW&&isolated.coolantC>full.coolantC,"loss of one thermal branch");
    check(std::abs(120000.*(isolated.coolantC-full.coolantC)-(full.exportedHeatJ-isolated.exportedHeatJ))<1.e-8,
          "unexported heat remains in coolant");
    for(int hz:{30,60,120}){
        // Release 42 m off axis into vacuum and convert back to inertial
        // coordinates after 1 second, including the tangential launch speed.
        for(double w:{-.3,0.,.3}){
            RingDrift body{{0.,42.,0.},{.5,0.,0.}};
            for(int k=0;k<hz;++k)body=body.advance(w,1./hz);
            const double c=std::cos(w),sn=std::sin(w);
            const auto rotateX=[=](Vec3 p){return Vec3{p.x,c*p.y-sn*p.z,c*p.z+sn*p.y};};
            const auto r1=rotateX(body.position);
            const auto v1=add(rotateX(body.velocity),{0.,-w*r1.z,w*r1.y});
            check(length(sub(r1,{.5,42.,42.*w}))<1e-9,"ring inertial position");
            check(length(sub(v1,{.5,0.,42.*w}))<1e-9,"ring inertial velocity");
            const auto shortStep=RingDrift{{0.,42.,0.},{}}.advance(w,1e-4);
            check(std::abs(shortStep.velocity.y/1e-4-w*w*42.)<1.e-7,"centrifugal acceleration");
        }
        RadiatorSlide carriage;
        check(carriage.installed()&&carriage.request()&&!carriage.request(),"radiator stroke interlock");
        carriage.advance(std::numeric_limits<double>::infinity());
        carriage.advance(-1.);
        check(carriage.metres()==0.&&carriage.speedMps()==0.,"reject invalid stroke times");
        for(int direction:{1,-1}){
            if(direction<0)check(carriage.request(),"begin radiator return");
            for(int k=1;k<=6*hz;++k){
                const double before=carriage.metres();
                carriage.advance(1./hz);
                check(direction*(carriage.metres()-before)>=-1e-12,"monotone slide");
                check(std::abs(carriage.speedMps())<=.187500001,"bounded service speed");
                if(k==3*hz){
                    check(std::abs(carriage.metres()-.30)<1.e-10&&
                          std::abs(carriage.speedMps()-.1875*direction)<1.e-10,"midstroke pose");
                    RadiatorSlide resumed{carriage.phaseS,carriage.withdrawing};
                    resumed.advance(3600.);
                    check(resumed.installed()==(direction<0)&&!resumed.moving(),"resume and time warp");
                }
            }
            check(!carriage.moving()&&carriage.speedMps()==0.&&
                  carriage.installed()==(direction<0),"zero speed at stops");
        }
        double speed=2.;
        CommonCassetteDrive d;
        check(!d.service(),"cannot remove loaded latch");
        d.toggle();
        check(!d.service()&&!d.strike(180.,2.,0.),"moving drawer interlock");
        for(int i=0;i<10*hz;++i){
            speed*=driftRatio(speed,1./hz,101.325,21.,false);
            d.advance(1./hz,[](double,double){return true;});
        }
        check(std::abs(speed-2.*driftRatio(2.,10.,101.325,21.,false))<1e-11,"air drag split step");
        check(d.stable()&&d.service(),"park after extension");
        d.toggle();
        check(d.slide.target==d.slide.max&&!d.strike(180.,2.,0.),"clip protects latch");
        check(d.service()&&!d.strike(90.,-.1,0.)&&!d.strike(90.,1.,0.)&&
            !d.strike(90.,2.,1.9)&&!d.strike(90.,std::numeric_limits<double>::infinity(),0.),"reject non-damaging inputs");
        check(d.strike(90.,1.6,0.)&&!d.strike(90.,1.6,0.),"one fracture per pin");
        d.toggle();
        check(d.slide.target==d.slide.max&&d.service(),"repair before return");
        d.toggle();
        d.advance(10.,[](double,double){return true;});
        check(d.stable()&&d.slide.position==0.&&std::abs(d.slideWorkJ-7.84)<1.e-8,"no extra actuator work");
    }
    return failures?1:0;
}
