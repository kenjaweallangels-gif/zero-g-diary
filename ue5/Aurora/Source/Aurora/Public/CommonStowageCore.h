#pragma once
#include "ActuatorCore.h"

namespace AuroraSim {
// The captive bolt withdraws before the manually guided cassette can move.
// Lengths are metres, work is in joules. This rack has no electrical load.
struct CommonCassetteDrive {
    BoundedActuator slide{0,0,0,0,.28,.085,.35};
    BoundedActuator latch{0,0,0,0,.012,.035,.25};
    double slideWorkJ=0,latchWorkJ=0;
    bool obstructed=false;

    enum class Mount { Installed, Parked, Sheared };
    Mount mount=Mount::Installed;
    // Gameplay calibration for the sacrificial pin, not a rated load.
    static constexpr double shearEnergyJ=85.;
    bool stable() const {
        return slide.position==slide.target && slide.velocity==0. &&
            latch.position==(slide.position==0.?0.:latch.max) && latch.velocity==0.;
    }
    bool service(){
        if(!stable())return false;
        if(mount==Mount::Installed){
            if(slide.position!=slide.max)return false;
            mount=Mount::Parked;
        }else mount=Mount::Installed;
        return true;
    }
    bool strike(double massKg,double inwardMps,double remainingMps){
        if(mount!=Mount::Installed||!stable()||!std::isfinite(massKg)||
            !std::isfinite(inwardMps)||!std::isfinite(remainingMps)||
            massKg<=0.||inwardMps<=0.)return false;
        const double lost=.5*massKg*(inwardMps*inwardMps-remainingMps*remainingMps);
        if(!std::isfinite(lost)||lost<shearEnergyJ)return false;
        mount=Mount::Sheared;
        return true;
    }
    void toggle(){
        if(mount==Mount::Installed)slide.command(slide.target>0.?0.:slide.max);
    }

    template<class Clear>
    void advance(double dt,Clear clear){
        if(mount!=Mount::Installed||!(dt>0.)||!std::isfinite(dt))return;
        const int steps=int(std::ceil(dt*120.));
        const double h=dt/steps;
        for(int i=0;i<steps;++i){
            const bool moving=std::abs(slide.target-slide.position)>1e-5||std::abs(slide.velocity)>1e-5;
            latch.command(moving||slide.position!=0.?latch.max:0.);
            if(!moving&&latch.settled()&&latch.position==latch.target){obstructed=false;break;}
            const double before=latch.position;
            latch.step(h);
            if(std::abs(latch.target-latch.position)<.00004&&std::abs(latch.velocity)<.0004){
                latch.position=latch.target;latch.velocity=0.;
            }
            latchWorkJ+=8.*std::abs(latch.position-before);
            obstructed=false;
            if(!moving||latch.position!=latch.max){slide.velocity=0.;continue;}
            auto next=slide;
            next.step(h);
            if(std::abs(next.target-next.position)<.00015&&std::abs(next.velocity)<.0015){
                next.position=next.target;next.velocity=0.;
            }
            if(!clear(slide.position,next.position)){slide.velocity=0.;obstructed=true;break;}
            slideWorkJ+=14.*std::abs(next.position-slide.position);
            slide=next;
        }
    }
};
}
