#include "QuarterDoorCore.h"
#include "QuarterVentilation.h"
#include "CommonStowageCore.h"
#include "VectorPower.h"
#include <iostream>

int main(){
    // Original CabinCirculatorModel, both power states and a complete filter service.
    AuroraSim::CabinCirculator fan;
    struct FilterSample {double dt;bool power;char action;bool block;double rpm,angle,volume,position,energy,work;};
    for(const auto& s:std::initializer_list<FilterSample>{
        {.37,true,'-',false,738.996417316,3.00571959635,.00379336641696,0,4.625,0},
        {1.63,true,'m',false,2599.18644498,5.29562445403,.0855330323836,0,47.82,0},
        {.8,false,'-',false,1334.46681641,.862162225723,.123343032091,0,47.82,0},
        {.45,true,'f',false,917.16473582,3.03640579646,.135818675853,0,48.045,0},
        {4.,true,'-',false,32.718928684,1.08180827505,.162260026928,.0266708333333,50.045,.213366666667},
        {.8,false,'-',true,16.7984581028,3.08243361183,.162735984582,.0266708333333,50.045,.213366666667},
        {7.,false,'-',false,.0491909197357,5.18720860124,.163236719902,.18,50.045,1.44},
        {1.1,false,'f',false,.0196689722532,5.19091843857,.163237602488,.136829166667,50.045,1.78536666667},
        {6.,false,'-',false,.000132528492569,5.19337346050,.163238186549,0,50.045,2.88},
        {.5,true,'m',false,918.825077676,.671840254740,.169754271038,0,56.295,2.88}}){
        if(s.action=='m'&&!fan.select())return 1;
        if(s.action=='f')fan.service();
        fan.advance(s.dt,s.power,[&](double,double){return !s.block;});
        if(std::abs(fan.rpm-s.rpm)>1e-7||std::abs(fan.angle-s.angle)>1e-8||std::abs(fan.volumeM3-s.volume)>1e-10||
            std::abs(fan.filter.position-s.position)>1e-10||std::abs(fan.energyJ-s.energy)>1e-8||
            std::abs(fan.manualWorkJ-s.work)>1e-9||fan.heatJ()<0.||fan.obstructed!=s.block){
            std::cerr<<"Common air recirculator differs from reference after "<<s.dt<<" seconds\n";return 1;
        }
    }
    // Independent CommonStowageModel samples include the captive bolt dwell,
    // obstruction, seated full extension, reversal and re-engagement.
    AuroraSim::CommonCassetteDrive cargo;
    cargo.toggle();
    struct CassetteSample {double dt;bool blocked,reverse;double slide,bolt,slideJ,boltJ;};
    for(const auto& s:std::initializer_list<CassetteSample>{
        {.2,false,false,0.,.00402298944840249,0.,.03218391558722},
        {.31,false,false,0.,.00892633427570043,0.,.0714106742056034},
        {.7,true,false,0.,.0116436364001437,0.,.09314909120115},
        {1.8,false,false,.08246875,.012,1.1545625,.096},
        {4.,false,false,.28,.012,3.92,.096},
        {.57,false,true,.241874291115311,.012,4.45375992438567,.096},
        {2.04,false,false,.0684742911153104,.012,6.88135992438565,.096},
        {4.,false,false,0.,.000055038317065924,7.84,.191559693463473}}){
        if(s.reverse)cargo.toggle();
        cargo.advance(s.dt,[&](double,double){return !s.blocked;});
        if(std::abs(cargo.slide.position-s.slide)>1e-9||std::abs(cargo.latch.position-s.bolt)>1e-9||
            std::abs(cargo.slideWorkJ-s.slideJ)>1e-9||std::abs(cargo.latchWorkJ-s.boltJ)>1e-9){
            std::cerr<<"Common cargo drive differs from reference at "<<s.dt<<" seconds\n";return 1;
        }
    }
    // Separately sampled from the original QuarterModel with the bus disconnected.
    struct Sample {double seconds;bool blocked;double position,velocity,joules;};
    const Sample samples[]={
        {.35,false,.091875,.525,1.08045},
        {.40,true,.091875,0.,1.08045},
        {.18,false,.116175,.27,1.366218},
        {2.8,false,.998067727152593,.005947436081816915,11.737276471314487},
        {4.,false,1.,0.,11.76},
    };
    AuroraSim::QuarterManualDrive door;
    door.toggle();
    for(const auto& s:samples){
        door.advance(s.seconds,[&](double,double){return !s.blocked;});
        if(std::abs(door.drive.position-s.position)>1e-9||std::abs(door.drive.velocity-s.velocity)>1e-9||
           std::abs(door.manualWorkJ-s.joules)>1e-9||door.obstructed!=s.blocked){
            std::cerr<<"Privacy shutter differs from original at interval "<<s.seconds<<'\n';
            return 1;
        }
    }
    door.toggle();
    door.advance(100.,[](double,double){return true;});
    if(door.drive.position!=0.||std::abs(door.manualWorkJ-23.52)>1e-8)return 1;

    struct Appliance {double speed,acceleration,work,first,resumed;};
    for(const auto& a:{Appliance{.6,1.8,1.62,.11,.13916},Appliance{.55,1.6,.45*AuroraSim::Pi,.09795833333333329,.12387833333333328}}){
        AuroraSim::QuarterManualDrive mechanism;
        mechanism.drive.maxSpeed=a.speed;
        mechanism.drive.maxAcceleration=a.acceleration;
        mechanism.workPerStrokeJ=a.work;
        mechanism.toggle();
        const auto clear=[](double,double){return true;};
        mechanism.advance(.35,clear);
        if(std::abs(mechanism.drive.position-a.first)>1e-9)return 1;
        mechanism.advance(.4,[](double,double){return false;});
        if(!mechanism.obstructed||mechanism.drive.velocity!=0.||std::abs(mechanism.drive.position-a.first)>1e-9)return 1;
        mechanism.advance(.18,clear);
        if(std::abs(mechanism.drive.position-a.resumed)>1e-9)return 1;
        mechanism.advance(8.,clear);
        if(mechanism.drive.position!=1.||std::abs(mechanism.manualWorkJ-a.work)>1e-9)return 1;
        mechanism.toggle();
        mechanism.advance(8.,clear);
        if(mechanism.drive.position!=0.||std::abs(mechanism.manualWorkJ-2*a.work)>1e-9)return 1;
    }
    // Independent QuarterModel trace. Includes a single impeller fault, a
    // complete electrical outage with coasting rotors, and repair under load.
    AuroraSim::QuarterVentilation air;
    struct VentSample {double dt;bool powered,high,failed;int lamp;double rpmA,rpmB,phaseA,phaseB,volume,energy,heat;};
    const VentSample ventilation[]={
        {.35,true,false,false,2,708.244812517,708.244812517,1.798435723,1.998435723,.0005275915235,2.190474348,2.184973571},
        {.40,true,true,false,2,1531.691563226,1531.691563226,.438282665,.638282665,.0023237895814,5.060096639,5.034369004},
        {.18,true,true,true,2,1773.922232041,1184.392357298,.378335325,.815410099,.0033719838303,6.187559739,6.162613846},
        {2.8,false,true,true,2,32.490519019,21.692902719,1.609905657,3.858005868,.0073345800773,6.187559739,6.187551370},
        {4.,true,true,true,0,2591.531055199,.071554164,5.726767793,5.433518121,.030776547827,26.522397558,26.485572785},
        {37.,true,true,false,0,2600.,2600.,.920859452,.287759947,.397896311402,486.549904434,486.475772739},
    };
    for(const auto& s:ventilation){
        air.high=s.high;air.fault[1]=s.failed;air.advance(s.dt,s.powered,s.lamp);
        if(std::abs(air.rpm[0]-s.rpmA)>1e-7||std::abs(air.rpm[1]-s.rpmB)>1e-7||
           std::abs(air.phase[0]-s.phaseA)>1e-7||std::abs(air.phase[1]-s.phaseB)>1e-7||
           std::abs(air.volumeM3-s.volume)>1e-10||std::abs(air.energyJ-s.energy)>1e-7||
           std::abs(air.heatJ()-s.heat)>1e-7)return 1;
    }
    double volume=air.volumeM3,energy=air.energyJ;
    air.advance(0.,false,0);air.advance(86400.,true,1);
    if(std::abs(air.volumeM3-volume-864.)>1e-7||std::abs(air.energyJ-energy-12.85*86400.)>1e-5)return 1;
    AuroraSim::VectorPower bus;
    AuroraSim::QuarterVentilation fresh;
    const auto appliance=[&](double dt,bool live){
        const double before=fresh.energyJ;
        fresh.advance(dt,live,2);
        return fresh.energyJ-before;
    };
    const auto connected=[&](double seconds,double sun){
        for(double t=0.;t<seconds;){
            const double demand=fresh.requestedW(2);
            const double h=bus.stepSize(seconds-t,sun,demand);
            bus.step(h,sun,demand,appliance);t+=h;
        }
    };
    connected(30.,1.);
    if(std::abs(bus.fanPhaseRad-std::fmod(360.,2.*AuroraSim::Pi))>1e-8)return 1;
    if(std::abs(bus.generatedJ-180000.)>1e-8||std::abs(bus.batteryJ-bus.initialJ-27600.)>1e-6||
       std::abs(bus.curtailedJ-(150000.-bus.loadJ))>1e-6||std::abs(bus.lossJ-2400.)>1e-6)return 1;
    const double stored=bus.batteryJ,initialLoad=bus.loadJ;
    connected(600.,0.);
    if(!bus.live||std::abs((stored-bus.batteryJ)*.95-(bus.loadJ-initialLoad))>1e-6)return 1;
    bus.batteryConnected=false;
    const double consumed=fresh.energyJ,low=bus.batteryJ;
    connected(20.,0.);
    if(bus.live||bus.fan.position>1e-5||fresh.energyJ!=consumed||fresh.rpm[0]>.001||bus.batteryJ!=low)return 1;
    connected(20.,1.);
    if(!bus.live||bus.batteryJ!=low||fresh.rpm[0]<1799.9)return 1;
    bus.master=false;
    connected(5.,1.);
    if(bus.live||bus.solarW!=0.||bus.loadW!=0.||bus.batteryJ!=low)return 1;
    const double balance=bus.generatedJ-bus.loadJ-bus.curtailedJ-bus.lossJ-(bus.batteryJ-bus.initialJ);
    if(std::abs(balance)>1e-5||std::abs(bus.externalJ-fresh.energyJ)>1e-7)return 1;
    AuroraSim::RoomLightingCircuit commons;
    struct LightSample {double dt;bool command,live;double position,speed;int contact;double energy,work;};
    const LightSample lights[]={
        {.20,false,true,2.,0.,2,9.66,0.},
        {.12,true,true,1.568,-7.2,0,9.696,.006785840},
        {1.80,false,true,0.,0.,0,10.236,.031415927},
        {.12,true,false,.432,7.2,0,10.236,.038201767},
        {1.80,false,false,1.,0.,1,10.236,.047123890},
        {.50,false,true,1.,0.,1,12.306,.047123890},
        {2.00,true,true,2.,0.,2,63.706,.062831853},
    };
    for(const auto& s:lights){
        if(s.command)commons.command();
        const double before=commons.energyJ;
        commons.advance(s.dt,12,s.live);
        if(std::abs(commons.powerW-(s.energy-before)/s.dt)>1e-7)return 1;
        if(std::abs(commons.selector.position-s.position)>1e-9||std::abs(commons.selector.velocity-s.speed)>1e-9||
           commons.contact!=s.contact||std::abs(commons.energyJ-s.energy)>1e-8||std::abs(commons.handWorkJ-s.work)>1e-9)return 1;
    }
    AuroraSim::LabPhotometer optics;
    optics.begin(100.);
    optics.advance(2.,true,110000.);optics.advance(3.,true,0.);
    if(optics.count!=1||optics.lux[0]!=44000.||optics.energyJ!=50.)return 1;
    optics.advance(2.5,true,5000.);
    const auto partial=optics;
    optics.advance(30.,false,110000.);
    if(optics.recording||optics.count!=1||optics.partialLuxSeconds!=12500.||optics.energyJ!=75.)return 1;
    optics=partial;
    optics.advance(897.5,true,5000.);
    if(optics.recording||optics.count!=180||optics.duration()!=900.||optics.lux[1]!=5000.||
       optics.lux.back()!=5000.||optics.energyJ!=9035.)return 1;
    optics.begin(1200.);
    for(int frame=0;frame<300;++frame)optics.advance(1./60.,true,110000.);
    if(optics.count!=1||std::abs(optics.duration()-5.)>1.e-10||std::abs(optics.lux[0]-110000.)>1.e-7)return 1;
    std::cout<<"PASS private room mechanisms, metered ventilation, lighting and optical acquisition\n";
}
