#pragma once

#include "VehicleCore.h"
#include <cstdint>
#include <string>
#include <vector>

// Visiting ships use station-local metres and seconds, as in Ships/Traffic.js.
// The pilot's SI/ECI integrator has a different frame and is independent.
namespace AuroraSim::Traffic {
struct Path {
    std::vector<Vec3> points;
    std::vector<float> arc;
    double lengthM() const {return arc.empty()?0.:arc.back();}

    void finish(){
        arc.assign(points.size(),0.f);
        for(size_t i=0;i<points.size();++i){
            auto& p=points[i];
            // Match the source path's Float32 position and cumulative distance tables.
            p={float(p.x),float(p.y),float(p.z)};
            if(i)arc[i]=float(arc[i-1]+length(sub(p,points[i-1])));
        }
    }
    void bezier(Vec3 a,Vec3 b,Vec3 c,Vec3 d){
        points.resize(160);
        for(size_t i=0;i<points.size();++i){
            const double t=double(i)/(points.size()-1),u=1.-t;
            points[i]=add(add(mul(a,u*u*u),mul(b,3*u*u*t)),add(mul(c,3*u*t*t),mul(d,t*t*t)));
        }
        finish();
    }
    void corridor(Vec3 start,Vec3 bend,Vec3 end){
        const Vec3 before=sub(bend,start),after=sub(end,bend);
        const double r=std::min({6.,length(before)*.5,length(after)*.5});
        const Vec3 a=sub(bend,mul(unit(before),r)),b=add(bend,mul(unit(after),r));
        points={start};
        for(int i=0;i<=12;++i){
            const double t=i/12.,u=1.-t;
            points.push_back(add(add(mul(a,u*u),mul(bend,2*u*t)),mul(b,t*t)));
        }
        points.push_back(end);
        finish();
    }
    void sample(double distance,Vec3& position,Vec3& tangent) const {
        const double s=std::clamp(distance,0.,lengthM());
        const size_t hi=std::clamp<size_t>(std::upper_bound(arc.begin(),arc.end(),s)-arc.begin(),1,points.size()-1);
        const size_t lo=hi-1;
        const double frac=(s-arc[lo])/std::max(1e-9,double(arc[hi])-arc[lo]);
        position=add(points[lo],mul(sub(points[hi],points[lo]),frac));
        const Vec3 direction=sub(points[std::min(hi+1,points.size()-1)],points[lo?lo-1:0]);
        tangent=dot(direction,direction)<1e-12?Vec3{0,0,1}:unit(direction);
    }
};

enum class Leg {Undock,Depart,Arrive,Approach};
struct Mover {
    double s=0,speed=0,aMax=0,lastAccel=0;
    bool done=false;
    void step(const Path& path,Leg leg,double mainMps2,double dt,Vec3& position,Vec3& tangent){
        const double remaining=std::max(0.,path.lengthM()-s);
        double target=0;
        switch(leg){
            case Leg::Undock:
                target=std::min(s<10?.1:s<50?.4:.8,std::sqrt(.024*remaining));
                break;
            case Leg::Depart:
                target=std::min(7.,std::sqrt(2*mainMps2*(s+.5)));
                break;
            case Leg::Arrive:
                target=remaining>650?std::clamp(std::sqrt(2.25+2*mainMps2*(remaining-650)),1.5,8.):
                    std::clamp(std::sqrt(.024*remaining),.05,1.5);
                break;
            case Leg::Approach:
                target=remaining>50?std::min(.8,.3+std::sqrt(.024*(remaining-50))):
                    remaining>10?.3:.05+.025*remaining;
                break;
        }
        const double dv=std::clamp(target-speed,-aMax*dt,aMax*dt);
        lastAccel=dv/std::max(1e-6,dt);
        speed+=dv;
        s=std::min(path.lengthM(),s+speed*dt);
        done=s>=path.lengthM();
        path.sample(s,position,tangent);
    }
};

inline Quaternion axisAngle(Vec3 axis,double radians){
    const Vec3 v=mul(axis,std::sin(radians*.5));
    return {v.x,v.y,v.z,std::cos(radians*.5)};
}
inline Quaternion pointing(Vec3 nose,Vec3 localUp,Vec3 direction){
    const Vec3 x=unit(nose),y=unit(sub(localUp,mul(x,dot(localUp,x))));
    const Vec3 w=unit(direction);
    Vec3 u=sub({0,1,0},mul(w,w.y));
    if(dot(u,u)<1e-6)u=sub({1,0,0},mul(w,w.x));
    u=unit(u);
    return normalized(product(fromBasis(w,u,cross(w,u)),conjugate(fromBasis(x,y,cross(x,y)))));
}
struct Attitude {
    Quaternion target;
    Vec3 omega,alpha;
    double omegaMax=0,alphaMax=0,error=0;
    void snap(Quaternion& q){q=target;omega=alpha={};error=0;}
    void step(Quaternion& q,double dt){
        const auto delta=rotationVector(product(target,conjugate(q)));
        const double angle=length(delta);
        const double desired=angle<.0015?0.:std::min(omegaMax,std::sqrt(1.4*alphaMax*angle));
        Vec3 change=sub(mul(unit(delta),desired),omega);
        if(length(change)>alphaMax*dt)change=mul(unit(change),alphaMax*dt);
        alpha=mul(change,1/std::max(dt,1e-6));
        omega=add(omega,change);
        const double speed=length(omega),turn=std::min(speed*dt,angle);
        if(speed>1e-9){
            q=normalized(product(axisAngle(mul(omega,1./speed),turn),q));
            if(turn<speed*dt)omega={};
        }
        error=std::max(0.,angle-speed*dt);
    }
};
inline Vec3 dronePosition(int kind,double t){
    if(kind==0){
        const double a=2*Pi*t/1100.;
        return {115*std::cos(a),-68+10*std::sin(2*a+.7),75*std::sin(a)};
    }
    const double a=2*Pi*t/700.;
    return {122+14*std::sin(2*a),46*std::cos(a),46*std::sin(a)};
}

enum class Phase {Idle,Docked,Unlatch,PushOff,Turn,Depart,Arrive,Hold,Approach,Dock,Settle,Loiter};
enum class HullShape {Sphere,Capsule,Box};
struct Collider {
    HullShape shape=HullShape::Sphere;
    Vec3 centre,a,b,half;
    Quaternion rotation;
    double radius=0;
    double distance(Vec3 local) const;
};
struct Hull {
    std::string type;
    bool docks=false,large=false;
    double noseM=0,mainMps2=0,rcsMps2=0,omegaMax=0,alphaMax=0,nearM=0;
    Vec3 mainAxis{0,0,1},upAxis{0,1,0};
    std::vector<Collider> colliders;
    std::vector<std::vector<double>> staticRolls; // indexed by native port
};
struct Port {
    std::string id;
    Vec3 position,out;
    Quaternion rotation;
    bool large=false,pilot=false;
    int occupant=-1,reservation=-1; // indices in Fleet::ships
    Vec3 hold() const {return add(position,mul(out,150));}
    Vec3 back() const {return add(position,mul(out,50));}
    Quaternion dockRotation(double roll) const {
        return product(product(rotation,axisAngle({0,1,0},Pi)),axisAngle({0,0,1},roll));
    }
};
struct Ship {
    int id=0,hull=-1,port=-1,droneKind=0;
    Phase phase=Phase::Idle;
    Vec3 position,velocity,far;
    Quaternion rotation;
    Attitude attitude;
    Path path;
    Mover mover;
    double roll=0,phaseTime=0,dockedSince=-1e9,flipDistance=0,brakeEnd=0;
    double petalOpen=1,petalExtend=1,panelDeploy=1,doorOpen=1,throttle=0;
    bool dockingLights=false;
    bool docked() const {return phase==Phase::Docked||phase==Phase::Settle;}
    bool inbound() const {return phase==Phase::Arrive||phase==Phase::Hold||phase==Phase::Approach||phase==Phase::Dock;}
};
enum class RadioKind {Undock, Depart, Gone, Arrive, Final, Capture, Dock};
struct Transmission {RadioKind kind;int ship,port;double time;};
struct Fleet {
    std::vector<Hull> hulls;
    std::vector<Port> ports;
    std::vector<Ship> ships;
    std::vector<int> flying;
    uint32_t rng=0;
    double time=0,nextUndock=0,nextArrival=1e9;
    int targetDocked=0;
    static constexpr unsigned logLimit=20;
    std::vector<Transmission> radio;
    void transmit(RadioKind kind,int ship);
    void advance(double dt);
    bool fits(int shipIndex,int portIndex,double roll) const;
private:
    double random();
    Vec3 farDirection(const Port& port);
    void placeDocked(int index);
    void makeIdle(int index);
    void beginApproach(Ship& ship);
    void startUndock(int index);
    void startArrival(int index,int portIndex,double roll);
    void planDeparture(Ship& ship);
    void schedule();
    void step(int index,double dt);
    void fastForward(double dt);
};
}
