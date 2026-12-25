#pragma once
#include <algorithm>
#include <array>
#include <cmath>

namespace AuroraSim {
// The optics rack records the station lighting model's direct solar illuminance
// on a sun-normal plane outside the hull. Each sample integrates five seconds.
struct LabPhotometer {
    static constexpr int SampleCount=180;
    static constexpr double SampleSeconds=5.,ConsoleW=7.,RecorderW=3.;
    std::array<double,SampleCount> lux{};
    int count=0;
    double startEpoch=0.,partialSeconds=0.,partialLuxSeconds=0.,energyJ=0.;
    bool recording=false;

    double demandW()const{return ConsoleW+(recording?RecorderW:0.);}
    double duration()const{return count*SampleSeconds+partialSeconds;}
    void begin(double epoch){
        count=0;partialSeconds=0.;partialLuxSeconds=0.;startEpoch=epoch;recording=true;
    }
    double advance(double seconds,bool powered,double directLux){
        if(!(seconds>0.))return 0.;
        if(!powered){recording=false;return 0.;}
        double used=ConsoleW*seconds;
        while(recording&&seconds>0.){
            const double remaining=SampleSeconds-partialSeconds;
            const double step=std::min(seconds,remaining);
            partialLuxSeconds+=directLux*step;
            used+=RecorderW*step;
            seconds-=step;
            if(partialSeconds+step<SampleSeconds-1.e-12){partialSeconds+=step;break;}
            lux[count++]=partialLuxSeconds/SampleSeconds;
            partialLuxSeconds=partialSeconds=0.;
            if(count==SampleCount)recording=false;
        }
        energyJ+=used;
        return used;
    }
};
}
