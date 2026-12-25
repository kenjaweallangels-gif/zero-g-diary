#pragma once
#include "WaterProcessor.h"
#include <array>

namespace AuroraSim {
// Well-mixed VECTOR compartment. Cabin gases, condensate, electrolysis and
// replaceable sorbent share finite mass reservoirs with the WR-01 water rack.
struct VectorEnvironment {
    static constexpr double volumeM3=250.,gasR=8.314462618,mO2=.032,mCO2=.044,mN2=.028,mWater=.018,
        vesselM3=Pi*.19*.19*.84+4./3.*Pi*.19*.19*.19,oxygenCapacity=2.,hydrogenCapacity=.1,bedCapacity=2.;
    WaterProcessor water;
    double temperatureC=22.,coolantC=20.,oxygenKg,co2Kg,nitrogenKg,vapourKg;
    double oxygenStoreKg=.8,hydrogenKg=0.,crewCarbonKg=.5,crewWaterKg=30.,reserveWaterKg=40.;
    std::array<double,2> bedLoadKg{};
    int activeBed=0,sorbentStock=2;
    BoundedActuator bedValve{0,0,0,0,1,.35,.6};
    bool oxygenOn=false,refillOn=false;
    // Four nominally equal parallel branches, isolated at the quick disconnect.
    bool radiatorR4Offline=false;
    double timeS=0.,usedSorbentKg=0.,oxygenRate=0.,co2Rate=0.,condensateRate=0.,coolingW=0.;
    double fanRunS=0.,coolingRunS=0.,electrolyserRunS=0.,oxygenProducedKg=0.,co2CapturedKg=0.,
           condensateKg=0.,transferredWaterKg=0.,chemicalJ=0.,exportedHeatJ=0.;
    VectorEnvironment(){
        const double moles=101300.*volumeM3/(gasR*295.15);
        const double vapour=1160.*volumeM3/(gasR*295.15),dry=moles-vapour;
        oxygenKg=dry*.212*mO2;co2Kg=dry*.003*mCO2;nitrogenKg=dry*.785*mN2;vapourKg=vapour*mWater;
    }
    // Single training aperture, 18 mm diameter. Passive backup limits the
    // discharge even at high time warp. The local clamp remains necessary.
    static constexpr double lossLimitKg=12.;
    bool breach=false;
    double escapedKg=0.;
    bool startLeak(){
        if(breach||escapedKg>0.)return false;
        breach=true;return true;
    }
    void clampLeak(){breach=false;}
    double cabinKg()const{return oxygenKg+co2Kg+nitrogenKg+vapourKg;}
    double leakKgS()const{
        if(!breach||escapedKg>=lossLimitKg||cabinKg()<=0.)return 0.;
        // Choked ideal mixture, gamma 1.4, discharge coefficient 0.8.
        return .8*Pi*.009*.009*std::pow(2./2.4,3.)*
            std::sqrt(1.4*pressureKPa()*1000.*cabinKg()/volumeM3);
    }
    void vent(double h){
        const double rate=leakKgS();
        if(rate<=0.||h<=0.)return;
        const double mass=cabinKg();
        const double lost=std::min(lossLimitKg-escapedKg,-mass*std::expm1(-rate*h/mass));
        const double retained=1.-lost/mass;
        oxygenKg*=retained;co2Kg*=retained;nitrogenKg*=retained;vapourKg*=retained;
        escapedKg+=lost;
    }
    double gasMoles()const{return oxygenKg/mO2+co2Kg/mCO2+nitrogenKg/mN2+vapourKg/mWater;}
    double pressureKPa()const{return gasMoles()*gasR*(temperatureC+273.15)/volumeM3/1000.;}
    double oxygenPercent()const{return 100.*oxygenKg/mO2/gasMoles();}
    double co2MmHg()const{return co2Kg/mCO2*gasR*(temperatureC+273.15)/volumeM3/133.322;}
    double humidityPercent()const{
        const double saturationPa=610.94*std::exp(17.625*temperatureC/(243.04+temperatureC));
        return 100.*vapourKg/mWater*gasR*(temperatureC+273.15)/volumeM3/saturationPa;
    }
    double totalKg()const{
        return water.totalKg()+reserveWaterKg+oxygenKg+co2Kg+nitrogenKg+vapourKg+oxygenStoreKg+
               hydrogenKg+bedLoadKg[0]+bedLoadKg[1]+usedSorbentKg+crewCarbonKg+crewWaterKg;
    }
    bool canGenerate(double coolantPump)const{
        return oxygenOn&&water.productKg>0.&&oxygenStoreKg<oxygenCapacity&&hydrogenKg<hydrogenCapacity&&coolantPump>.2&&coolantC<45.;
    }
    double requestedW(double coolantPump)const{
        return water.requestedW()+(canGenerate(coolantPump)?.00004*8./9.*25e6:0.);
    }
    bool replaceBed(int bed,bool scrubOn,double fan){
        if(bed<0||bed>1||fan>.001||scrubOn||sorbentStock==0)return false;
        --sorbentStock;usedSorbentKg+=bedLoadKg[bed];bedLoadKg[bed]=0.;
        return true;
    }
    // Housekeeping and conversion losses are measured on the shared VECTOR bus.
    // New gas state is based on the same finite 60 Hz steps as the source circuit.
    double step(double h,bool live,bool crew,bool scrub,double fan,double pump,bool generate){
        timeS+=h;bedValve.step(h);
        if(breach)vent(h);
        if(bedValve.position<.05)activeBed=0;else if(bedValve.position>.95)activeBed=1;
        water.step(h,live);
        oxygenRate=0.;
        if(live&&generate){
            const double mass=std::max(0.,std::min({.00004*h,water.productKg,
                (oxygenCapacity-oxygenStoreKg)*9./8.,(hydrogenCapacity-hydrogenKg)*9.}));
            water.productKg-=mass;oxygenStoreKg+=mass*8./9.;hydrogenKg+=mass/9.;
            oxygenRate=mass*8./(9.*h);oxygenProducedKg+=mass*8./9.;electrolyserRunS+=h;chemicalJ+=mass*13.2e6;
        }
        const double kelvin=temperatureC+273.15,wantedO2=21000.*volumeM3*mO2/(gasR*kelvin);
        const double regulatorHeel=(pressureKPa()+10.)*1000.*vesselM3*mO2/(gasR*kelvin);
        const double supplied=std::min({std::max(0.,oxygenStoreKg-regulatorHeel),std::max(0.,wantedO2-oxygenKg),.00008*h});
        oxygenStoreKg-=supplied;oxygenKg+=supplied;
        if(crew){
            const double used=std::min({oxygenKg,9.8e-6*h,crewCarbonKg*32./12.}),carbon=used*12./32.;
            oxygenKg-=used;crewCarbonKg-=carbon;co2Kg+=used+carbon;
            const double vapour=std::min(crewWaterKg,12e-6*h);crewWaterKg-=vapour;vapourKg+=vapour;
        }
        co2Rate=0.;
        if(live&&scrub&&fan>.05){
            if(bedLoadKg[activeBed]>=bedCapacity&&bedLoadKg[1-activeBed]<bedCapacity)bedValve.command(1-activeBed);
            const bool selected=bedValve.position<.05||bedValve.position>.95;
            const double mass=std::min({co2Kg,std::max(0.,bedCapacity-bedLoadKg[activeBed]),selected?.000045*fan*h:0.});
            co2Kg-=mass;bedLoadKg[activeBed]+=mass;co2CapturedKg+=mass;co2Rate=mass/h;
        }
        condensateRate=0.;
        if(live&&fan>.05&&pump>.2&&coolantC<30.){
            const double mass=std::min({vapourKg,std::max(0.,water.feedCapacity-water.feedKg),
                .00004*std::max(0.,(humidityPercent()-40.)/30.)*fan*h});
            vapourKg-=mass;water.feedKg+=mass;condensateRate=mass/h;condensateKg+=mass;
        }
        if(refillOn&&live){
            const double mass=std::min({reserveWaterKg,std::max(0.,water.feedCapacity-water.feedKg),.025*h});
            reserveWaterKg-=mass;water.feedKg+=mass;transferredWaterKg+=mass;
            if(reserveWaterKg<1e-9||water.feedKg>=water.feedCapacity-1e-9)refillOn=false;
        }
        if(live&&fan>.01)fanRunS+=h;
        if(live&&pump>.01)coolingRunS+=h;
        return water.powerW+oxygenRate*25e6;
    }
    void stepHeat(double h,bool crew,double fan,double pump,double housekeepingW,double electricalLossW,double waterLossW){
        const double equipmentW=housekeepingW+oxygenRate*25e6+waterLossW+
            electricalLossW-oxygenRate*9./8.*13.2e6;
        const double transferW=(temperatureC-coolantC)*50.*fan*pump;
        temperatureC+=((crew?90.:0.)+.3*equipmentW-transferW)*h/1.2e6;
        coolingW=std::max(0.,(coolantC-10.)*(radiatorR4Offline?75.:100.)*pump);
        coolantC+=(.7*equipmentW+transferW+condensateRate*2.4e6-coolingW)*h/120000.;
        exportedHeatJ+=coolingW*h;
    }
};
}
