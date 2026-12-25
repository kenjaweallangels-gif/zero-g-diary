#pragma once
#include "ReleasedRadiator.h"

namespace AuroraSim {
// Advisory only. Predict coasting relative motion in ECI. Use a swept
// interval, not point samples, to catch thin plates and fast crossings.
struct RadiatorApproach {
    static constexpr double horizon=8.,step=.25;
    double seconds=-1.;
    bool risk()const{return seconds>=0.;}

    static bool interval(double p,double v,double half,double& enter,double& exit){
        if(std::abs(v)<1.e-12)return std::abs(p)<=half;
        const double a=(-half-p)/v,b=(half-p)/v;
        enter=std::max(enter,std::min(a,b));
        exit=std::min(exit,std::max(a,b));
        return enter<=exit;
    }
    static RadiatorApproach predict(const ReleasedRadiator& panel,const State& eye,Vec3 back){
        if(!panel.free)return {};
        const auto start=mul(sub(eye.r,panel.centre.r),1000.);
        const auto velocity=mul(sub(eye.v,panel.centre.v),1000.);
        const double vv=dot(velocity,velocity);
        const double nearest=vv>1.e-18?std::clamp(-dot(start,velocity)/vv,0.,horizon):0.;
        const auto offset=add(start,mul(velocity,nearest));
        // The box fits in 8.33 m. Include torso offset, suit and margin.
        if(dot(offset,offset)>100.)return {};
        const double rateBound=length(panel.angularMomentum)/ReleasedRadiator::inertia.y;
        const double padding=.015+8.33*rateBound*step*.5;
        auto orientation=panel.attitude;
        for(int i=0;i<static_cast<int>(horizon/step);++i){
            const double t=i*step;
            const auto mid=ReleasedRadiator::turn(orientation,panel.omega(orientation),step*.5);
            const auto inv=conjugate(mid);
            const auto v=rotate(inv,velocity);
            const auto eyeAt=add(start,mul(velocity,t));
            double earliest=step+1.;
            for(int body=0;body<2;++body){
                const auto p=rotate(inv,body?add(eyeAt,mul(back,.62)):eyeAt);
                const double radius=(body?.42:.45)+padding;
                double enter=0.,exit=step;
                if(interval(p.x,v.x,3.6+radius,enter,exit)&&
                   interval(p.y,v.y,7.5+radius,enter,exit)&&
                   interval(p.z,v.z,.2+radius,enter,exit))
                    earliest=std::min(earliest,enter);
            }
            if(earliest<=step)return {t+earliest};
            orientation=ReleasedRadiator::turn(orientation,panel.omega(mid),step);
        }
        return {};
    }
};
}
