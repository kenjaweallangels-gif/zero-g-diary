#pragma once
#include "SimCore.h"
#include "EquatorHabitat.h"

namespace AuroraSim {
// Scenario parameters, SI throughout. The thermal state represents the
// machinery loop, never cabin air temperature. Radiation is dimensionless.
struct EquatorProtection {
    enum class Trip { None,Operator,Pumps,Hot,Stores };
    static constexpr double heatCapacity=12.e6,emissivity=.89,sigma=5.670374419e-8;
    static constexpr double wingArea=6.*20.,wings=4.,sinkK=250.,solarPickup=120.;
    static constexpr double warmK=462.,tripK=484.,restartK=438.,standbyK=310.;
    static constexpr double rampSeconds=280.;
    EquatorHabitat habitat;
    bool pump[2]{true,true};
    bool screens=false,inside=false;
    Trip trip=Trip::None;
    double temperature=standbyK,peakK=standbyK;
    double generated=0.,rejected=0.,heatInJ=0.,heatOutJ=0.,exposure=0.,reference=0.;
    double speedRatio=1.,ratioSlope=0.,eventLeft=0.,missionSeconds=0.;
    int loops()const{return int(pump[0])+int(pump[1]);}
    bool stopped()const{return trip!=Trip::None;}
    bool ready()const{return !stopped()&&loops()==2&&temperature<restartK&&habitat.roomK<habitat.restartK;}
    bool solar()const{return eventLeft>0.;}
    void cut(Trip cause){if(!stopped())trip=cause;}
    void toggleLoop(int i){
        if(i<0||i>1)return;
        pump[i]=!pump[i];
        if(!loops())cut(Trip::Pumps);
    }
    void fault(){
        if(pump[0])toggleLoop(0);
        else if(pump[1])toggleLoop(1);
    }
    bool reset(){
        if(!stopped()||speedRatio>1.e-9||!loops()||temperature>=restartK||habitat.roomK>=habitat.restartK||trip==Trip::Stores)return false;
        trip=Trip::None;return true;
    }
    void exercise(){eventLeft=solar()?0.:7200.;}
    double command()const{
        if(stopped()||!loops())return 0.;
        const double cap=loops()==2?1.:.42;
        return std::min(cap,std::clamp(1.-(temperature-warmK)*.048,.14,1.));
    }
    static double deployment(double h){
        const double x=std::clamp((h-10000.)/28000.,0.,1.);
        return x*x*(3.-2.*x);
    }
    static double radiator(double k,double h){
        // Net outgoing flux on two sides of each clear panel. A constant
        // absorbed environmental load approximates mean illumination.
        const double flux=emissivity*sigma*(k*k*k*k-sinkK*sinkK*sinkK*sinkK)-solarPickup;
        return std::max(0.,flux)*2.*wingArea*wings*deployment(h);
    }
    static double airExchanger(double k,double h){
        // Effective conductance of the forced-flow stage including fans.
        return 17000.*std::exp(-h/20000.)*(1.-deployment(h))*std::max(0.,k-298.);
    }
    double capacity(double h)const{return .5*loops()*(radiator(temperature,h)+airExchanger(temperature,h));}
    static double ambient(double h){
        // Smooth fictional belt profiles for comparing protective actions.
        const auto band=[h](double centre,double width){
            const double x=(h-centre)/width;return std::exp(-.5*x*x);
        };
        return .02+std::clamp(h/1.e6,0.,1.)*(.18+2.8*band(4.e6,1.65e6)+1.4*band(19.e6,6.e6));
    }
    static double burst(double h){return 9.*std::clamp(h/1.e6,0.,1.);}
    bool covered()const{return inside&&screens;}
    double rate(double h)const{
        return ambient(h)*(covered()?.76:1.)+(solar()?burst(h)*(covered()?.36:1.):0.);
    }
    void integrate(double h,double driveHeat,double dt,int persons=0){
        if(!(dt>0.))return;
        missionSeconds+=dt;
        generated=std::max(0.,driveHeat)+habitat.exchange(temperature,loops(),persons,dt);
        // Bypass valve closes at standby. No artificial clipping of the hot end.
        rejected=std::min(capacity(h),generated+std::max(0.,temperature-standbyK)*heatCapacity/dt);
        temperature+=(generated-rejected)*dt/heatCapacity;
        heatInJ+=generated*dt;heatOutJ+=rejected*dt;
        peakK=std::max(peakK,temperature);
        if(temperature>=tripK||habitat.roomK>=habitat.alertK)cut(Trip::Hot);
        const double base=ambient(h)*dt/3600.,extra=burst(h)*std::min(dt,eventLeft)/3600.;
        reference+=base+extra;
        exposure+=covered()?.76*base+.36*extra:base+extra;
        eventLeft=std::max(0.,eventLeft-dt);
    }
    void dock(){
        // Umbilical and ground service. Preserve recorded leg energy and dose index.
        habitat.dock();
        temperature=standbyK;
        generated=rejected=ratioSlope=0.;
        speedRatio=1.;trip=Trip::None;
        pump[0]=pump[1]=true;
        screens=false;
    }
    void start(){
        habitat.start();
        missionSeconds=heatInJ=heatOutJ=0.;
        peakK=temperature;speedRatio=1.;ratioSlope=0.;
    }
};
}
