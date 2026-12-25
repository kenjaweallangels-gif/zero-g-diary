#pragma once
#include "ActuatorCore.h"

namespace AuroraSim {
// VECTOR closed-loop water processor. Reservoirs and filter throughput are in kg.
// The hot wet loop feeds the product and reject tanks only above the treatment threshold.
struct WaterProcessor {
    enum class Command {Power, Feed, Pump, Heater, Drain, Drawer, Filter};
    enum class Result {Accepted, CloseDrawer, NeedPower, WetLoop, IsolatePower, CloseFeed,
                       RejectFull, IsolateAndDrain, OpenDrawer, NoFilter};
    static constexpr double feedCapacity=24.,loopCapacity=.5,productCapacity=40.,rejectCapacity=12.,
                            filterCapacity=50.,recovery=.94,thermalCapacity=6000.,ambientC=22.;
    double feedKg=feedCapacity,loopKg=loopCapacity,productKg=8.,rejectKg=0.,filterLoadKg=0.;
    int filterStock=2,usedFilters=0;
    BoundedActuator feedValve{1,1,0,0,1,.5,1},pump{0,0,0,0,1,.4,.8},drawer{0,0,0,0,.35,.06,.12};
    bool power=true,pumpOn=false,heatOn=false,draining=false,obstructed=false;
    double pressureKPa=0.,temperatureC=ambientC,flowKgS=0.,powerW=0.,energyJ=0.,heatLossJ=0.,
           processedKg=0.,pumpRunS=0.,heaterRunS=0.,timeS=0.;
    double totalKg()const{return feedKg+loopKg+productKg+rejectKg;}
    double requestedW()const{return power?5.+12.*std::max(pump.position,pumpOn?1.:0.)+(heatOn?110.:0.):0.;}
    bool maintenanceSafe()const{return !power&&feedValve.position==0.&&pump.position==0.&&pressureKPa<1.&&loopKg<1e-9;}
    Result command(Command c){
        switch(c){
        case Command::Power:
            if(!power&&drawer.position>1e-6)return Result::CloseDrawer;
            power=!power;if(!power)pumpOn=heatOn=false;
            break;
        case Command::Feed:
            if(feedValve.target==0.&&drawer.position>1e-6)return Result::CloseDrawer;
            feedValve.command(feedValve.target>0.?0.:1.);
            break;
        case Command::Pump:
            if(!power||drawer.position>1e-6)return Result::NeedPower;
            pumpOn=!pumpOn;
            break;
        case Command::Heater:
            if(!power||loopKg<.49)return Result::WetLoop;
            heatOn=!heatOn;
            break;
        case Command::Drain:
            if(power)return Result::IsolatePower;
            if(feedValve.position!=0.)return Result::CloseFeed;
            if(rejectKg>=rejectCapacity)return Result::RejectFull;
            draining=true;
            break;
        case Command::Drawer:
            if(drawer.target>0.)drawer.command(0.);
            else if(maintenanceSafe())drawer.command(drawer.max);
            else return Result::IsolateAndDrain;
            break;
        case Command::Filter:
            if(!maintenanceSafe()||drawer.position<drawer.max-1e-6)return Result::OpenDrawer;
            if(filterStock<=0)return Result::NoFilter;
            --filterStock;++usedFilters;filterLoadKg=0.;
            break;
        }
        return Result::Accepted;
    }
    // Called at the shared process step (<=1/60 s), after the supply contact has been resolved.
    void step(double h,bool supply){
        timeS+=h;feedValve.step(h);
        if(obstructed)drawer.velocity=0.;else drawer.step(h);
        const bool powered=power&&supply;
        const bool available=powered&&drawer.position<1e-6&&feedValve.position>.01&&feedKg>0.&&!draining;
        pump.command(available&&pumpOn?1.:0.);pump.step(h);
        const double targetPressure=180.*pump.position*pump.position;
        pressureKPa=targetPressure+(pressureKPa-targetPressure)*std::exp(-h/(draining?1.:3.));
        if(available&&pump.position>0.&&loopKg<loopCapacity){
            const double fill=std::min({loopCapacity-loopKg,feedKg,.003*pump.position*h});
            loopKg+=fill;feedKg-=fill;
        }
        const double heat=powered&&heatOn&&loopKg>=.49&&temperatureC<75.?110.:0.;
        const double equilibrium=ambientC+heat/1.1;
        const double change=(equilibrium-temperatureC)*(-std::expm1(-1.1*h/thermalCapacity));
        temperatureC+=change;heatLossJ+=heat*h-thermalCapacity*change;
        flowKgS=0.;
        if(available&&loopKg>=.49&&temperatureC>=70.&&filterLoadKg<filterCapacity){
            const double mass=std::max(0.,std::min({.0006*pump.position*feedValve.position*h,feedKg,
                filterCapacity-filterLoadKg,(productCapacity-productKg)/recovery,(rejectCapacity-rejectKg)/(1.-recovery)}));
            feedKg-=mass;productKg+=mass*recovery;rejectKg+=mass*(1.-recovery);
            filterLoadKg+=mass;processedKg+=mass;flowKgS=mass/h;
        }
        if(draining&&pressureKPa<1.&&pump.position==0.){
            const double mass=std::min({loopKg,std::max(0.,rejectCapacity-rejectKg),.025*h});
            loopKg-=mass;rejectKg+=mass;
            if(loopKg<1e-9){loopKg=0.;draining=heatOn=false;}
        }
        if(powered&&pump.position>.01)pumpRunS+=h;
        if(heat>0.)heaterRunS+=h;
        powerW=powered?5.+12.*pump.position+heat:0.;
        energyJ+=powerW*h;
    }
};
}
