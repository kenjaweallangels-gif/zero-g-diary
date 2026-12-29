#include "EquatorSky.h"
#include <iostream>

int main(){
    using namespace AuroraSim;
    using Sky=EquatorSky;
    using Lift=EquatorialLift;
    int failed=0;
    auto require=[&](bool ok,const char* label){
        if(!ok&&++failed<10)std::cerr<<"FAIL "<<label<<'\n';
    };
    auto near=[](double a,double b,double error=1.e-9){return std::abs(a-b)<error;};
    const auto testFrame=[&](const LiftMission& m){
        const auto t=600.+m.voyageSeconds;
        const auto p=Sky::track(m);
        const auto f=Sky::view(p,t);
        const auto fixed=EarthFixedAxes::at(t);
        const auto center=eciToUeCm({},f);
        require(near(length(f.x),1.)&&near(length(f.y),1.)&&near(length(f.z),1.),"basis length");
        require(near(dot(f.x,f.y),0.)&&near(dot(f.y,f.z),0.)&&near(dot(f.z,f.x),0.),"orthogonal axes");
        require(near(dot({f.x.y*f.y.z-f.x.z*f.y.y,f.x.z*f.y.x-f.x.x*f.y.z,f.x.x*f.y.y-f.x.y*f.y.x},f.z),1.),"right handed before UE conversion");
        require(near(dot(f.y,fixed.north),std::sin(p.latitude)),"inertial latitude");
        require(near(dot(f.y,fixed.east),std::sin(Sky::anchorLongitude+p.longitude)*std::cos(p.latitude)),"east longitude");
        require(near(p.radius,m.radius(),.001),"transfer and dynamics agree");
        require(near(center.x,0.,.0001)&&near(center.y,0.,.0001),"nadir below eye");
        require(near(-center.z*.01,EarthMeanRadiusKm*1000.+m.radius()-Lift::earth+Sky::deckMetres,.0001),"physical visual altitude");
        require(length(ueCmToEci(center,f))<.000001,"ECI round trip");
    };
    for(bool high:{false,true}){
        LiftMission m;
        m.flight.highArc=high;
        testFrame(m);
        const double transfer=m.flight.duration(),ride=m.liner.seconds();
        require(m.depart(),"depart");
        for(int i=0;i<100;++i){testFrame(m);m.advance(transfer/100.);}
        m.advance(1.);
        require(m.phase==LiftMission::Phase::Hub&&near(m.voyageSeconds,transfer,1.e-6),"transfer boundary");
        testFrame(m);
        require(m.depart(),"start descent");
        m.advance(123.);
        const auto before=m.voyageSeconds;
        m.paused=true;m.advance(500.);
        require(near(m.voyageSeconds,before),"pause freezes stars");
        m.paused=false;
        m.advance(1.e6);
        testFrame(m);
        require(m.atGround()&&near(m.voyageSeconds,transfer+ride,1.e-5),"ground has no extra time");
        require(m.depart(),"start ascent");
        m.advance(1.e6);
        testFrame(m);
        require(m.depart(true),"return");
        for(int i=0;i<100;++i){testFrame(m);m.advance(transfer/100.);}
        m.advance(1.);
        testFrame(m);
        require(near(m.voyageSeconds,2.*(ride+transfer),1.e-5),"continuous elapsed seconds");
    }
    LiftMission held;
    held.depart();held.advance(1.e6);held.depart();held.advance(86400.);
    held.action('K');held.advance(210.);held.action('K');held.advance(490.);
    require(held.safety.stopped()&&held.safety.speedRatio==0.,"brakes engaged");
    const auto a=Sky::view(Sky::track(held),held.voyageSeconds);
    const double position=held.elapsed,elapsed=held.voyageSeconds;
    held.advance(900.);
    const auto b=Sky::view(Sky::track(held),held.voyageSeconds);
    require(near(held.elapsed,position)&&near(held.voyageSeconds,elapsed+900.),"hold keeps civil time");
    require(near(dot(a.y,b.y),std::cos(900.*Lift::omega),1.e-6),"sky moves during hold");
    std::cout<<"Equator sky checks failed "<<failed<<'\n';
    return failed?1:0;
}
