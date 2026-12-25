#pragma once
#include "SimCore.h"
#include <array>
#include <optional>
#include <vector>

namespace AuroraSim {
// Position and its derivative share the same cubic Hermite polynomial.
inline State hermiteState(const State& a,const State& b,double u,double h){
    const double u2=u*u,u3=u2*u;
    const auto offset=sub(b.r,a.r);
    return {add(a.r,add(mul(offset,3*u2-2*u3),add(mul(a.v,h*(u3-2*u2+u)),mul(b.v,h*(u3-u2))))),
        add(mul(offset,(6*u-6*u2)/h),add(mul(a.v,3*u2-4*u+1),mul(b.v,3*u2-2*u)))};
}
struct EphemerisTrack {
    double start=0.,spacing=1.;
    std::vector<State> samples;
    State at(double t)const{
        const double index=std::clamp((t-start)/spacing,0.,double(samples.size()-1));
        const auto cell=std::min(static_cast<size_t>(index),samples.size()-2);
        return hermiteState(samples[cell],samples[cell+1],index-cell,spacing);
    }
};
struct GravityField {
    EphemerisTrack moon,sun;
    static Vec3 tidal(Vec3 r,Vec3 body,double mu){
        const auto d=sub(body,r);const double nr=length(d),nb=length(body);
        return sub(mul(d,mu/(nr*nr*nr)),mul(body,mu/(nb*nb*nb)));
    }
    Vec3 at(double t,Vec3 r)const{
        auto g=earthGravity(r);
        if(!moon.samples.empty())g=add(g,tidal(r,moon.at(t).r,4902.800066));
        if(!sun.samples.empty())g=add(g,tidal(r,sun.at(t).r,1.32712440018e11));
        return g;
    }
};
inline Vec3 gravityAt(const GravityField* field,double t,Vec3 r){
    return field?field->at(t,r):earthGravity(r);
}
inline void integrate(State& state,double seconds,Vec3 accelerationKm={},double t=0.,const GravityField* field=nullptr){
    // Same ECI force and epochs as the station's RK4 and the rigid-body flight stages.
    while(seconds>1e-10){
        const double h=std::min(2.,seconds);
        const auto v1=state.v,a1=add(gravityAt(field,t,state.r),accelerationKm);
        const auto v2=add(v1,mul(a1,.5*h)),a2=add(gravityAt(field,t+.5*h,add(state.r,mul(v1,.5*h))),accelerationKm);
        const auto v3=add(v1,mul(a2,.5*h)),a3=add(gravityAt(field,t+.5*h,add(state.r,mul(v2,.5*h))),accelerationKm);
        const auto v4=add(v1,mul(a3,h)),a4=add(gravityAt(field,t+h,add(state.r,mul(v3,h))),accelerationKm);
        state.r=add(state.r,mul(add(add(v1,v4),mul(add(v2,v3),2.)),h/6.));
        state.v=add(state.v,mul(add(add(a1,a4),mul(add(a2,a3),2.)),h/6.));
        seconds-=h;t+=h;
    }
}
// Mirrors StationManeuver.ensureDynamicTrajectory. Before the first release the
// station uses its issued analytic orbit. Thereafter every physical observer
// samples the same numerical coast, including after a save/load or clock seek.
class StationCoast {
    static constexpr int cells=300;
    static constexpr double step=2.,span=step*cells;
    struct Page {int number=-1;std::array<State,cells+1> knots;};
    mutable std::array<Page,2> cache{};
    mutable std::vector<State> starts;
    std::optional<double> start;
    OrbitConfig orbit;
    void fill(Page& page,int number)const{
        page.number=number;page.knots[0]=starts[number];
        for(int i=0;i<cells;++i){
            page.knots[i+1]=page.knots[i];
            integrate(page.knots[i+1],step,{},*start+number*span+i*step,gravity);
        }
        if(static_cast<size_t>(number+1)==starts.size())starts.push_back(page.knots.back());
    }
public:
    const GravityField* gravity=nullptr;
    std::optional<double> epoch()const{return start;}
    void restore(std::optional<double> epoch,const OrbitConfig& config={}){
        start=epoch;orbit=config;starts.clear();
        for(auto& p:cache)p.number=-1;
        if(start)starts.push_back(stationState(*start,orbit));
    }
    void begin(double epoch,const OrbitConfig& config={}){
        if(!start)restore(epoch,config);
    }
    State sample(double t)const{
        if(!start||t<*start)return stationState(t,orbit);
        const double elapsed=t-*start;
        const int number=static_cast<int>(std::floor(elapsed/span));
        for(int i=static_cast<int>(starts.size())-1;i<number;++i)fill(cache[i%2],i);
        auto& p=cache[number%2];
        if(p.number!=number)fill(p,number);
        const double offset=(elapsed-number*span)/step;
        const int cell=std::clamp(static_cast<int>(offset),0,cells-1);
        return hermiteState(p.knots[cell],p.knots[cell+1],offset-cell,step);
    }
};
}
