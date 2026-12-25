#pragma once
#include "SimCore.h"

namespace AuroraSim {
// Port of the bounded servo used by the restored observatory. Caller supplies units.
struct BoundedActuator {
    double position=0,target=0,velocity=0,min=0,max=1,maxSpeed=1,maxAcceleration=1,response=3;
    void command(double value){if(std::isfinite(value))target=std::clamp(value,min,max);}
    void step(double dt){
        if(!(dt>0))return;
        const double error=target-position;
        const double wanted=(error>0?1:error<0?-1:0)*std::min({maxSpeed,std::abs(error)*response,std::sqrt(2*maxAcceleration*std::abs(error))});
        const double next=velocity+std::clamp(wanted-velocity,-maxAcceleration*dt,maxAcceleration*dt);
        position=std::clamp(position+(velocity+next)*.5*dt,min,max);velocity=next;
        if(std::abs(error)<1e-6&&std::abs(velocity)<=maxAcceleration*dt){position=target;velocity=0;}
    }
    bool settled()const{return std::abs(target-position)<1e-5&&std::abs(velocity)<1e-5;}
};
}
