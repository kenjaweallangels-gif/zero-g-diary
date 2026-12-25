#pragma once
#include "SimCore.h"

namespace AuroraSim {
// MERIDIAN has two counter-rotating impellers in one cabin air circuit.
struct QuarterVentilation {
    bool high=false,fault[2]={};
    double rpm[2]={},phase[2]={0.,.2};
    double volumeM3=0.,energyJ=0.;

    double flowM3s()const{return .010*std::hypot(rpm[0],rpm[1])/(2600.*std::sqrt(2.));}
    double rotorJ()const{return .5e-6*(rpm[0]*rpm[0]+rpm[1]*rpm[1])*Pi*Pi/900.;}
    double heatJ()const{return energyJ-rotorJ();}
    static double lampW(int mode){return mode==2?3.2:(mode==1?.25:0.);}
    double requestedW(int lightMode)const{
        double fansW=0.;
        for(int i=0;i<2;++i)if(!fault[i]){
            const double n=std::max(rpm[i],high?2600.:1800.)/2600.;
            fansW+=1.2+4.8*n*n*n;
        }
        return .6+std::max(high?12.:6.,fansW)+lampW(lightMode);
    }

    void advance(double seconds,bool powered,int lightMode){
        if(!(seconds>0.)||!std::isfinite(seconds))return;
        const double count=std::ceil(seconds*120.);
        const double h=seconds/count;
        const double decay=std::exp(-h/.7);
        const double target[2]={powered&&!fault[0]?(high?2600.:1800.):0.,
                                powered&&!fault[1]?(high?2600.:1800.):0.};
        const double circuitW=powered?.6+lampW(lightMode):0.;
        for(double step=0.;step<count;++step){
            double watts=circuitW;
            bool steady=true;
            for(int i=0;i<2;++i){
                rpm[i]=target[i]+(rpm[i]-target[i])*decay;
                steady=steady&&std::abs(rpm[i]-target[i])<1e-10;
                if(powered&&!fault[i]){
                    const double n=rpm[i]/2600.;
                    watts+=1.2+4.8*n*n*n;
                }
            }
            // After spin-up or coast-down the same flow and load persist.
            // Integrate that interval in one step at high simulation rates.
            const double dt=steady?(count-step)*h:h;
            for(int i=0;i<2;++i)phase[i]=std::fmod(phase[i]+rpm[i]*Pi/30.*dt,2.*Pi);
            volumeM3+=flowM3s()*dt;
            energyJ+=watts*dt;
            if(steady)break;
        }
    }
};
}
