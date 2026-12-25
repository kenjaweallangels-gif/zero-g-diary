#pragma once
#include <algorithm>
#include <cmath>

namespace AuroraSim {
// Captive carriage. Quintic stroke starts and ends at zero speed and acceleration.
struct RadiatorSlide {
    static constexpr double strokeM=.60,durationS=6.;
    double phaseS=0.;
    bool withdrawing=false;
    bool moving()const{return phaseS!=(withdrawing?durationS:0.);}
    bool installed()const{return !withdrawing&&phaseS==0.;}
    bool request(){
        if(moving())return false;
        withdrawing=!withdrawing;
        return true;
    }
    void advance(double dt){
        if(!moving()||!std::isfinite(dt)||dt<=0.)return;
        phaseS=std::clamp(phaseS+(withdrawing?dt:-dt),0.,durationS);
        if(phaseS<1e-10)phaseS=0.;
        if(durationS-phaseS<1e-10)phaseS=durationS;
    }
    double metres()const{
        const double u=phaseS/durationS;
        return strokeM*u*u*u*(10.+u*(-15.+6.*u));
    }
    double speedMps()const{
        const double u=phaseS/durationS;
        return (withdrawing?1.:-1.)*30.*strokeM*u*u*(1.-u)*(1.-u)/durationS;
    }
};
}
