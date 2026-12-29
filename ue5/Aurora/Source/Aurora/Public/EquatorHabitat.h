#pragma once
#include <algorithm>
#include <cmath>

namespace AuroraSim {
// Crew and machinery have separate temperatures. Cooling moves cabin heat to
// the hot circuit, including the electrical cost of the compressor. The PCM
// store bridges a pump outage, then refreezes from spare cooling capacity.
struct EquatorHabitat {
    static constexpr double demandW=45000.,roomLoadW=14000.,survivalW=6000.;
    static constexpr double compressorW=22000.,metabolicW=120.;
    static constexpr double capacity=3.2e6,setK=295.,alertK=301.,restartK=298.;
    static constexpr double latentJ=18.e6,dischargeLimit=18000.,chargeLimit=8000.;
    double roomK=setK,maxRoomK=setK,stored=latentJ;
    double electricJ=0.,bodyJ=0.,sentJ=0.,delivered=0.,compressor=0.;
    bool conserve=false;
    double fraction()const{return stored/latentJ;}
    static double cop(double hotK){
        // Half of a reversible cycle between an evaporator and condenser.
        return std::clamp(.5*289./std::max(1.,hotK+8.-289.),.05,4.);
    }
    double load(int running)const{
        return !running?survivalW+2000.:conserve?survivalW+compressorW+2000.:demandW;
    }
    double exchange(double hotK,int running,int persons,double dt){
        if(!(dt>0.))return 0.;
        const double input=load(running);
        const double roomPower=(!running||conserve)?survivalW:roomLoadW;
        const double metabolic=persons*metabolicW;
        const double heat=roomPower+metabolic;
        const double available=running?compressorW*cop(hotK):0.;
        const double sensible=std::max(0.,roomK-setK)*capacity/dt;
        delivered=std::min(available,heat+sensible);
        const double transfer=delivered<heat?
            -std::min({dischargeLimit,stored/dt,heat-delivered}):
             std::min({chargeLimit,(latentJ-stored)/dt,available-delivered});
        stored=std::clamp(stored+transfer*dt,0.,latentJ);
        roomK+=(heat-delivered+std::min(0.,transfer))*dt/capacity;
        maxRoomK=std::max(roomK,maxRoomK);
        // Electrical power outside the cabin includes compressor, pumps and
        // controls. Count the compressor only once in the hot-loop balance.
        const double extracted=delivered+std::max(0.,transfer);
        compressor=extracted/cop(hotK);
        const double sent=input-roomPower+extracted;
        electricJ+=input*dt;
        bodyJ+=metabolic*dt;
        sentJ+=sent*dt;
        return sent;
    }
    void dock(){roomK=setK;stored=latentJ;compressor=delivered=0.;conserve=false;}
    void start(){electricJ=bodyJ=sentJ=0.;maxRoomK=roomK;}
};
}
