#pragma once
#include "ActuatorCore.h"

namespace AuroraSim {
// Hand-operated cabin equipment. The default actuator drives both shutters.
struct QuarterManualDrive {
    BoundedActuator drive{0,0,0,0,1,.55,1.5};
    double workPerStrokeJ=24.*.49,manualWorkJ=0.;
    bool obstructed=false;

    void toggle(){drive.command(drive.target>.5?0.:1.);}

    template<class SweepIsClear>
    void advance(double seconds,SweepIsClear clear){
        if(!(seconds>0.)||!std::isfinite(seconds))return;
        if(drive.settled()){obstructed=false;return;}
        const double count=std::ceil(seconds*120.);
        const double h=seconds/count;
        for(int step=0;step<count&&!drive.settled();++step){
            auto next=drive;
            next.step(h);
            if(std::abs(next.target-next.position)<.0002&&std::abs(next.velocity)<.002){
                next.position=next.target;next.velocity=0.;
            }
            obstructed=!clear(drive.position,next.position);
            if(obstructed){drive.velocity=0.;return;}
            manualWorkJ+=workPerStrokeJ*std::abs(next.position-drive.position);
            drive=next;
        }
    }
};
}
