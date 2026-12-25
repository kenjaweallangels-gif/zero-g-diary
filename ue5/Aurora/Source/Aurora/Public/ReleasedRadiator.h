#pragma once
#include "FlightCore.h"

namespace AuroraSim {
// The antenna-side R4 plate is approximated by its collision box. Local
// right-handed axes are width, span, thickness (UE X,Z,Y respectively).
struct ReleasedRadiator {
    State centre{};             // Earth-centred inertial km and km/s
    Quaternion attitude{};
    Vec3 angularMomentum{};     // inertial angular momentum per kg, m²/s
    bool free=false;
    // Provisional game parameters for the panel and its crushable skin.
    static constexpr double massKg=480.,dentEnergyJ=120.;
    double peakLossJ=0.;
    // Contact relative to centre in the body's width, span, thickness axes.
    // Older saves contain the peak energy but no measured contact location.
    std::optional<Vec3> damageSite;
    static bool validSite(Vec3 p){
        return std::abs(p.x)<=3.6001&&std::abs(p.y)<=7.5001&&std::abs(p.z)<=.2001;
    }
    bool dented()const{return peakLossJ>=dentEnergyJ;}
    struct Impact {
        double impulseNs=0.,approachMps=0.,departureMps=0.,lostJ=0.;
    };
    // Outward unit normal and contact arm in inertial axes. The suit supplies
    // the effective inverse mass and normal speed of its own rotating contact.
    Impact strike(Vec3 normal,Vec3 arm,Vec3 relativeMps,double suitSpinMps,double suitInvMass){
        if(!free||!(suitInvMass>0.)||std::abs(dot(normal,normal)-1.)>1.e-6)return {};
        const auto lever=cross(arm,normal);
        const auto local=rotate(conjugate(attitude),lever);
        const double closing=dot(omega(attitude),local)-dot(relativeMps,normal)-suitSpinMps;
        if(!(closing>0.)||!std::isfinite(closing))return {};
        const double inverse=suitInvMass+(1.+local.x*local.x/inertia.x+
            local.y*local.y/inertia.y+local.z*local.z/inertia.z)/massKg;
        const double restitution=dented()?.08:.25;
        const double impulse=(1.+restitution)*closing/inverse;
        const double lost=.5*(1.-restitution)*impulse*closing;
        if(!std::isfinite(lost))return {};
        centre.v=sub(centre.v,mul(normal,.001*impulse/massKg));
        angularMomentum=sub(angularMomentum,mul(lever,impulse/massKg));
        if(lost>=dentEnergyJ&&lost>peakLossJ){
            const auto p=rotate(conjugate(attitude),arm);
            damageSite=Vec3{std::clamp(p.x,-3.6,3.6),std::clamp(p.y,-7.5,7.5),std::clamp(p.z,-.2,.2)};
        }
        peakLossJ=std::max(peakLossJ,lost);
        return {impulse,closing,restitution*closing,lost};
    }
    static constexpr Vec3 inertia{(225.+.16)/12.,(51.84+.16)/12.,(51.84+225.)/12.};
    static Quaternion pose(const Frame& f,double angle){
        const double c=std::cos(angle),s=std::sin(angle);
        return fromBasis(ueDirectionToEci({c,-s,0},f),f.y,ueDirectionToEci({s,c,0},f));
    }
    static ReleasedRadiator separate(const StationCoast& coast,double t,Vec3 centreCm,
                                      double angle,double jointRate,double strokeSpeed){
        ReleasedRadiator part;
        const auto f=stationFrame(t,&coast);
        part.centre=attachedState(t,centreCm,&coast);
        // Unlatching transfers no impulse. The drive has already accelerated
        // the plate along the local radial guide through its centre of mass.
        part.centre.v=add(part.centre.v,mul(f.y,strokeSpeed*.001));
        part.attitude=pose(f,angle);
        constexpr double dt=.025;
        const auto after=pose(stationFrame(t+dt,&coast),angle+jointRate*dt);
        const Vec3 w=mul(rotationVector(product(conjugate(part.attitude),after)),1./dt);
        part.angularMomentum=rotate(part.attitude,{inertia.x*w.x,inertia.y*w.y,inertia.z*w.z});
        part.free=true;
        return part;
    }
    Vec3 omega(Quaternion q)const{
        const auto l=rotate(conjugate(q),angularMomentum);
        return {l.x/inertia.x,l.y/inertia.y,l.z/inertia.z};
    }
    static Quaternion turn(Quaternion q,Vec3 bodyRate,double h){
        const double speed=length(bodyRate);
        if(speed<1e-15)return q;
        const double half=.5*speed*h;
        const auto dv=mul(bodyRate,std::sin(half)/speed);
        return normalized(product(q,{dv.x,dv.y,dv.z,std::cos(half)}));
    }
    void advance(double t,double dt,const GravityField* gravity){
        if(!free||!std::isfinite(dt)||dt<=0.)return;
        integrate(centre,dt,{},t,gravity);
        // Preserve inertial angular momentum while the body axes rotate.
        while(dt>1.e-10){
            const double h=std::min(.5,dt);
            const auto mid=turn(attitude,omega(attitude),.5*h);
            attitude=turn(attitude,omega(mid),h);
            dt-=h;
        }
    }
};
}
