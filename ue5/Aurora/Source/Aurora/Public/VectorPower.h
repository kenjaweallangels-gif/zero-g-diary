#pragma once
#include "RoomLightingCircuit.h"
#include "VectorEnvironment.h"
#include "CabinCirculator.h"
#include "LabPhotometer.h"
#include <vector>

namespace AuroraSim {
// VECTOR 120 V service distribution, including the central air fan and coolant pump.
// External appliances reserve power first and return their metered energy for each step.
struct VectorPower {
    static constexpr double capacityJ=12e6,initialJ=10e6,solarAllocationW=6000.,chargeLimitW=1000.;
    bool master=true,batteryConnected=true,fanOn=true,pumpOn=true,scrubOn=true,live=true;
    BoundedActuator fan{1,1,0,0,1,.3,.5},pump{1,1,0,0,1,.4,.6};
    double batteryJ=initialJ,generatedJ=0.,loadJ=0.,lossJ=0.,curtailedJ=0.,externalJ=0.;
    double suitChargerInputJ=0.;
    double solarW=0.,loadW=0.;
    double fanPhaseRad=0.;
    VectorEnvironment environment;
    RoomLightingCircuit commonLights;
    CabinCirculator circulator;
    LabPhotometer photometer;
    std::vector<RoomLightingCircuit> compartmentLights;

    double equipmentEnergyJ()const{
        double joules=suitChargerInputJ+commonLights.energyJ+circulator.energyJ+photometer.energyJ;
        for(const auto& circuit:compartmentLights)joules+=circuit.energyJ;
        return joules;
    }

    double housekeepingDemand()const{
        return 18.+100.*std::max(fan.position,fanOn?1.:0.)+
               70.*std::max(pump.position,pumpOn?1.:0.)+(scrubOn?45.:0.);
    }
    bool available(double sun,double requestedW,double seconds)const{
        const double solar=solarAllocationW*std::clamp(sun,0.,1.);
        const double deficit=std::max(0.,housekeepingDemand()+environment.requestedW(pump.position)+requestedW-solar);
        return master&&(deficit==0.||(batteryConnected&&batteryJ>deficit*seconds/.95));
    }
    // Use the original 60 Hz boundary during mechanical transients and when
    // approaching an empty UPS. Steady branches can integrate a longer interval.
    double stepSize(double limit,double sun,double demand)const{
        const bool next=available(sun,demand,std::min(limit,1./60.));
        if(std::abs(fan.position-(next&&fanOn?1.:0.))>1e-6||fan.velocity!=0.||
           std::abs(pump.position-(next&&pumpOn?1.:0.))>1e-6||pump.velocity!=0.)return std::min(limit,1./60.);
        if(!next&&master&&batteryConnected&&sun>0.)return std::min(limit,1./60.);
        // Coolant or newly treated product can enable electrolysis inside a long interval.
        // If the UPS cannot cover that change, resolve the relay again on the next process tick.
        if(next&&environment.oxygenOn&&!environment.canGenerate(pump.position)&&
           !available(sun,demand+.00004*8./9.*25e6,limit))return std::min(limit,1./60.);
        if(next&&!available(sun,demand,limit)){
            const double deficit=housekeepingDemand()+environment.requestedW(pump.position)+demand-solarAllocationW*std::clamp(sun,0.,1.);
            return std::min(limit,std::max(1./60.,.5*batteryJ*.95/deficit));
        }
        return limit;
    }
    template<class StepConsumers>
    void step(double h,double sun,double requestedW,StepConsumers stepConsumers,bool crew=false){
        if(!(h>0.))return;
        live=available(sun,requestedW,h);
        solarW=master?solarAllocationW*std::clamp(sun,0.,1.):0.;
        // The external branches resolve their own mechanical transients. Meter them
        // once per accepted bus interval, then integrate the plant at its design rate.
        const double appliancesJ=stepConsumers(h,live);
        externalJ+=appliancesJ;
        const int count=std::max(1,static_cast<int>(std::ceil(h*60.)));
        const double dt=h/count;
        double batteryChange=0.,used=0.,lost=0.,curtailed=0.;
        for(int i=0;i<count;++i){
            const bool generate=environment.canGenerate(pump.position);
            fan.command(live&&fanOn?1.:0.);pump.command(live&&pumpOn?1.:0.);
            fan.step(dt);pump.step(dt);
            const double oldWaterLoss=environment.water.heatLossJ;
            const double plantW=environment.step(dt,live,crew,scrubOn,fan.position,pump.position,generate);
            const double housekeeping=live?18.+100.*fan.position+70.*pump.position+(scrubOn?45.:0.):0.;
            loadW=housekeeping+plantW+appliancesJ/h;
            const double surplus=(solarW-loadW)*dt;
            double loss;
            if(surplus>=0.){
                const double charge=batteryConnected?std::max(0.,std::min({surplus,chargeLimitW*dt,(capacityJ-batteryJ-batteryChange)/.92})):0.;
                batteryChange+=charge*.92;loss=charge*.08;curtailed+=surplus-charge;
            }else{
                const double drain=-surplus/.95;batteryChange-=drain;loss=drain+surplus;
            }
            lost+=loss;used+=loadW*dt;
            environment.stepHeat(dt,crew,fan.position,pump.position,housekeeping,loss/dt,(environment.water.heatLossJ-oldWaterLoss)/dt);
            fanPhaseRad=std::fmod(fanPhaseRad+12.*fan.position*dt,2.*Pi);
        }
        batteryJ=std::clamp(batteryJ+batteryChange,0.,capacityJ);
        generatedJ+=solarW*h;lossJ+=lost;loadJ+=used;curtailedJ+=curtailed;
    }
};
}
