#pragma once
#include "ActuatorCore.h"

namespace AuroraSim {
// Three-position break-before-make selector for a VECTOR-fed room lighting branch.
struct RoomLightingCircuit {
    BoundedActuator selector{2,2,0,0,2,8,60,12};
    int contact=2;
    double handWorkJ=0.,energyJ=0.,powerW=0.;
    void command(){selector.command((int(selector.target)+1)%3);contact=0;}
    static double fraction(int mode){return mode==2?1.:(mode==1?.08:0.);}
    double demandW(int fixtures)const{
        return .3+fixtures*4.*std::max(fraction(contact),fraction(int(selector.target)));
    }
    double advance(double seconds,int fixtures,bool powered){
        if(!(seconds>0.)||!std::isfinite(seconds)||fixtures==0)return 0.;
        if(selector.position==selector.target&&selector.velocity==0.&&contact==int(selector.target)){
            powerW=powered?.3+fixtures*4.*fraction(contact):0.;
            const double used=seconds*powerW;energyJ+=used;return used;
        }
        const double steps=std::ceil(seconds*120.);
        const double h=seconds/steps;
        double used=0.;
        for(double i=0.;i<steps;++i){
            const double before=selector.position;
            selector.step(h);
            const bool settled=std::abs(selector.target-selector.position)<1e-5&&std::abs(selector.velocity)<1e-4;
            if(settled){selector.position=selector.target;selector.velocity=0.;}
            contact=settled?int(selector.target):0;
            handWorkJ+=std::abs(selector.position-before)*Pi/3.*.015;
            if(powered)used+=(.3+fixtures*4.*fraction(contact))*(settled?(steps-i)*h:h);
            if(settled)break;
        }
        energyJ+=used;powerW=used/seconds;return used;
    }
};
}
