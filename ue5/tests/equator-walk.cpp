#include "EquatorWalk.h"
#include <iostream>
#include <cstdlib>
#include <chrono>
#include <string_view>
#include <vector>

using namespace AuroraSim;
using Walk=EquatorWalk;

static int checks=0;
static void check(bool ok,const char* what,int id=-1){
    if(!ok){std::cerr<<"FAIL "<<what<<" id="<<id<<"\n";std::exit(1);}
    ++checks;
}
static Vec3 toward(const Walk& w,int k){
    auto d=sub(Walk::mount(k).at,w.eye);
    return mul(d,1./length(d));
}
static void traverse(double dt,double g){
    Walk w;
    int seen=0;
    for(double t=0.;t<32.;t+=dt){
        w.step(dt,{1.,0.,0.},180.,g,false);
        check(Walk::clear(w.eye),"forward collision");
        seen|=1<<Walk::section(w.eye.x);
    }
    check(seen==62&&w.eye.x< -2616.,"continuous route");
    for(double t=0.;t<32.;t+=dt){
        w.step(dt,{1.,0.,0.},0.,g,false);
        check(Walk::clear(w.eye),"return collision");
    }
    check(w.eye.x< -87.&&w.eye.x> -92.,"front limit");
    for(int i=0;i<60;++i)w.step(.12,{0.,1.,0.},0.,g,false);
    check(w.eye.y<=14.&&w.eye.y>10.,"pilot chair");
}
// Optional wall-clock diagnostic for the interaction and simulation code,
// independent of rendering and GPU timing. A release threshold belongs to
// the target machine, never a shared build host.
static void profile(){
    using Clock=std::chrono::steady_clock;
    for(int rate:{0,4}){
        LiftMission m;
        Walk w;
        m.phase=LiftMission::Phase::Hub;
        check(m.depart(),"benchmark departure");
        m.rate=rate;
        std::vector<double> samples;
        samples.reserve(3000);
        int hitCount=0;
        for(int i=0;i<3200;++i){
            if(m.parked())check(m.depart(),"benchmark return");
            const double yaw=(i/680)%2?0.:180.;
            const auto t=Clock::now();
            w.step(1./30.,{1.,0.,0.},yaw,m.cabin().weight,false);
            m.safety.inside=Walk::shelter(w.eye.x);
            hitCount+=w.aim({0.,-.6,-.8})>=0;
            m.advance(m.timeStep(1./30.));
            const double us=std::chrono::duration<double,std::micro>(Clock::now()-t).count();
            if(i>=200)samples.push_back(us);
        }
        std::sort(samples.begin(),samples.end());
        check(hitCount>0&&m.safety.missionSeconds>0.,"benchmark interactions");
        std::cout<<"core x"<<m.multiplier()<<" 30Hz samples="<<samples.size()
                 <<" p50_us="<<samples[1500]<<" p95_us="<<samples[2850]
                 <<" p99_us="<<samples[2970]<<" high_us="<<samples.back()
                 <<" aim_hits="<<hitCount<<"\n";
    }
}
int main(int argc,char** argv){
    if(argc==2&&std::string_view(argv[1])=="--profile")profile();
    for(double dt:{1./120.,1./30.,.15})for(double g:{0.,9.8})traverse(dt,g);
    Walk w;
    LiftMission m;
    check(!w.use({1.,0.,0.},m),"interlock outside");
    m.phase=LiftMission::Phase::Hub;
    for(int k=0;k<Walk::count;++k){
        const auto f=Walk::mount(k);
        const auto kind=f.job;
        const double x=std::clamp(f.at.x,-2590.,-100.);
        w.place({x,0.,0.});
        check(Walk::clear(w.eye),"no approach",k);
        const auto d=toward(w,k);
        check(w.aim(d)==k,"cannot pick",k);
        check(w.aim(mul(d,-1.))!=k,"reverse ray",k);
        if(k>=Walk::equipment){
            Vec3 start=w.eye;
            check(w.use(d,m)&&w.resting==k,"rest",k);
            const auto eye=w.eye;
            w.step(.1,{1.,1.,1.},0.,0.,false);
            check(length(sub(w.eye,eye))<1.e-10,"resting drift",k);
            check(w.use(d,m)&&w.resting<0&&length(sub(start,w.eye))<1.e-10,"stand",k);
        }else if(kind!=Walk::Job::Departure&&kind!=Walk::Job::Stop){
            check(w.use(d,m)&&w.use(d,m),"toggle",k);
        }else if(kind==Walk::Job::Stop)check(!w.use(d,m),"parked stop",k);
        w.place({x< -1300.?-150.:-2400.,0.,0.});
        check(w.aim(toward(w,k))!=k,"remote interaction",k);
    }
    check(!Walk::sight({-295.,0.,0.},{-360.,145.,0.}),"bulkhead occlusion");
    check(!Walk::sight({-400.,0.,0.},{-460.,112.,-40.}),"seat occlusion");
    w.place({-381.,0.,0.});
    for(int i=0;i<80;++i)w.step(.1,{0.,0.,1.},0.,0.,false);
    check(w.eye.z<=35.&&w.eye.z>31.,"overhead");
    for(int i=0;i<80;++i)w.step(.1,{0.,0.,-1.},0.,0.,false);
    check(w.eye.z>=-75.&&w.eye.z< -71.,"lower limit");
    w.place({-400.,0.,0.});
    w.step(.1,{-1.,0.,0.},0.,0.,false);
    double old=w.eye.x;
    w.step(.1,{},0.,0.,false);
    check(w.eye.x<old,"drift");
    w.step(.1,{},0.,0.,true);
    check(length(w.velocity)==0.,"grip");
    w.place({-100.,0.,0.});
    check(w.use(toward(w,12),m)&&m.riding(),"launch");
    m.advance(45000.);
    check(!w.use(toward(w,3),m)&&m.liner.hatchClosed,"flight hatch");
    check(w.use(toward(w,0),m)&&m.safety.stopped(),"stop");
    check(!w.use(toward(w,0),m),"unsafe restart");
    m.advance(500.);
    check(w.use(toward(w,0),m)&&!m.safety.stopped(),"restart");
    m.action('K');m.action('K');m.advance(500.);
    w.place({-2150.,0.,0.});
    check(w.use(toward(w,7),m)&&w.use(toward(w,8),m)&&m.safety.loops()==2,"repair");
    check(m.safety.stopped(),"latched");
    w.place({-1970.,0.,0.});
    check(w.use(toward(w,10),m)&&!m.safety.stopped(),"service reset");
    w.place({-1900.,0.,0.});
    m.action('J');
    check(w.use(toward(w,6),m),"screens");
    m.safety.inside=Walk::shelter(w.eye.x);
    m.advance(60.);
    check(m.safety.covered()&&m.safety.exposure<m.safety.reference,"in refuge");
    check(!Walk::shelter(-1935.)&&!Walk::shelter(-1157.),"outside refuge");
    std::cout<<"cabins=5 mounts="<<Walk::count<<" checks="<<checks<<"\n";
}
