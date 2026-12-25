#pragma once
#include "ActuatorCore.h"

namespace AuroraSim {
struct CabinCirculator {
    BoundedActuator filter{0,0,0,0,.18,.045,.16};
    int mode=1;
    bool fault=false,obstructed=false;
    double rpm=0.,angle=0.,volumeM3=0.,energyJ=0.,manualWorkJ=0.,powerW=0.;

    bool sealed()const{return filter.position==0.&&filter.target==0.&&filter.velocity==0.;}
    double demandW()const{return .5+(sealed()&&!fault?(mode==2?26.:(mode==1?12.:0.)):0.);}
    double flowM3s()const{return .070*rpm/2800.;}
    double rotorJ()const{return .5e-5*std::pow(rpm*Pi/30.,2);}
    double heatJ()const{return energyJ-rotorJ();}
    bool select(){
        if(!sealed())return false;
        mode=(mode+1)%3;return true;
    }
    void service(){mode=0;filter.command(filter.target>0.?0.:filter.max);}

    template<class Clear>
    double advance(double dt,bool powered,Clear clear){
        if(!(dt>0.)||!std::isfinite(dt))return 0.;
        const bool driven=powered&&sealed()&&!fault&&mode>0;
        const double target=driven?(mode==2?2800.:1800.):0.,tau=driven?.7:1.2;
        const int n=int(std::ceil(dt*120.));
        const double h=dt/n,before=rpm,loss=-std::expm1(-dt/tau);
        rpm=target+(before-target)*(1.-loss);
        angle=std::fmod(angle+(target*dt+(before-target)*tau*loss)*Pi/30.,2.*Pi);
        // The source flow meter samples the end of each 120 Hz substep.
        // Sum that geometric series, including coast after disconnecting the bus.
        const double summedRpm=target*dt+(before-target)*h*loss/std::expm1(h/tau);
        volumeM3+=.070*summedRpm/2800.;
        powerW=powered?demandW():0.;
        const double used=powerW*dt;
        energyJ+=used;obstructed=false;
        if(filter.position==filter.target&&filter.velocity==0.)return used;
        for(int i=1;i<=n;++i){
            const double speed=target+(before-target)*std::exp(-i*h/tau);
            if(speed>=60.){filter.velocity=0.;continue;}
            auto next=filter;next.step(h);
            if(std::abs(next.position-next.target)<.0001&&std::abs(next.velocity)<.001){next.position=next.target;next.velocity=0.;}
            if(!clear(filter.position,next.position)){filter.velocity=0.;obstructed=true;break;}
            manualWorkJ+=8.*std::abs(next.position-filter.position);filter=next;
            if(filter.position==filter.target&&filter.velocity==0.)break;
        }
        return used;
    }
};
}
