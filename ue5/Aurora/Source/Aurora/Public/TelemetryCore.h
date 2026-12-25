#pragma once
#include "VehicleCore.h"
#include <limits>

namespace AuroraSim {
struct RelativeMotion {
    double rangeKm=0,speedKmps=0,closingKmps=0;
    bool lineOfSightDefined=false;
};
inline RelativeMotion relativeMotion(const State& reference,const State& target) {
    const Vec3 offset=sub(target.r,reference.r),velocity=sub(target.v,reference.v);
    const double range=length(offset),speed=length(velocity);
    const bool directional=range>1e-9;
    return {range,speed,directional?-dot(offset,velocity)/range:0.,directional};
}
inline bool earthOccludes(Vec3 observer,Vec3 target) {
    const auto ray=sub(target,observer);
    const double square=dot(ray,ray);
    if(!(square>0))return false;
    const double nearest=-dot(observer,ray)/square;
    return nearest>0&&nearest<1&&length(add(observer,mul(ray,nearest)))<EarthMeanRadiusKm;
}

struct OrbitalElements {
    double altitudeKm=0,speedKmps=0,eccentricity=0,inclinationDeg=0;
    double periapsisKm=0,apoapsisKm=0,periodSeconds=0;
    double radialMps=0,escapeKmps=0,c3Km2s2=0,latusKm=0;
    Vec3 normal{},periDirection{};
    bool valid=false,bound=false,parabolic=false;
};
inline OrbitalElements osculatingElements(const State& state) {
    OrbitalElements result;
    const double radius=length(state.r),speed=length(state.v);
    if(!std::isfinite(radius)||!std::isfinite(speed)||radius<=0)return result;
    result.altitudeKm=radius-EarthMeanRadiusKm;
    result.speedKmps=speed;
    result.radialMps=1000*dot(state.r,state.v)/radius;
    result.escapeKmps=std::sqrt(2*MuEarth/radius);
    const auto momentum=cross(state.r,state.v);
    const double h=length(momentum),specificEnergy=.5*speed*speed-MuEarth/radius;
    if(!std::isfinite(h)||h<1e-9||!std::isfinite(specificEnergy))return result;
    const auto eccentricity=sub(mul(cross(state.v,momentum),1./MuEarth),mul(state.r,1./radius));
    const double e=length(eccentricity),p=h*h/MuEarth;
    if(!std::isfinite(e)||!std::isfinite(p))return result;
    result.eccentricity=e;
    result.latusKm=p;
    result.normal=mul(momentum,1./h);
    result.periDirection=e>1e-9?mul(eccentricity,1./e):unit(state.r);
    result.c3Km2s2=2*specificEnergy;
    result.parabolic=std::abs(specificEnergy)<=64*std::numeric_limits<double>::epsilon()*MuEarth/radius
        &&std::abs(e-1)<1e-12;
    result.inclinationDeg=std::acos(std::clamp(momentum.z/h,-1.,1.))*180/Pi;
    result.periapsisKm=p/(1+e);
    result.valid=true;
    if(!result.parabolic&&specificEnergy<0&&e<1){
        const double a=-MuEarth/(2*specificEnergy);
        result.apoapsisKm=2*a-result.periapsisKm;
        result.periodSeconds=2*Pi*a*std::sqrt(a/MuEarth);
        result.bound=std::isfinite(result.apoapsisKm)&&std::isfinite(result.periodSeconds);
    }
    return result;
}

// Project both conics into the active vehicle's orbital plane. Coordinates remain in km
// until the HUD chooses a single scale for Earth, both paths and both position markers.
struct OrbitDiagramPoint {double x=0,y=0;};
struct OrbitDiagramPath {
    std::array<OrbitDiagramPoint,129> points{};
    bool clipped=false,valid=false;
    void sample(const OrbitalElements& orbit,Vec3 xAxis,Vec3 yAxis,double radiusLimitKm){
        valid=false;
        clipped=false;
        if(!orbit.valid||!std::isfinite(radiusLimitKm)||radiusLimitKm<=orbit.periapsisKm)return;
        const double e=orbit.eccentricity;
        double first=0,last=2*Pi;
        if(!orbit.bound||orbit.apoapsisKm>radiusLimitKm){
            if(e<=0)return;
            last=std::acos(std::clamp((orbit.latusKm/radiusLimitKm-1)/e,-1.,1.));
            if(!(last>0&&last<Pi))return;
            first=-last;
            clipped=true;
        }
        const auto transverse=unit(cross(orbit.normal,orbit.periDirection));
        const double px=dot(orbit.periDirection,xAxis),py=dot(orbit.periDirection,yAxis);
        const double qx=dot(transverse,xAxis),qy=dot(transverse,yAxis);
        for(size_t i=0;i<points.size();++i){
            const double angle=first+(last-first)*i/(points.size()-1);
            const double c=std::cos(angle),s=std::sin(angle);
            const double r=orbit.latusKm/(1+e*c);
            if(!(r>0&&r<=radiusLimitKm*(1+1e-10)))return;
            points[i]={r*(c*px+s*qx),r*(c*py+s*qy)};
        }
        valid=true;
    }
};

struct OrbitDiagram {
    OrbitDiagramPath craft,station;
    OrbitDiagramPoint craftMarker,stationMarker;
    Vec3 stationRtnM{};
    double extentKm=EarthMeanRadiusKm;
    void update(const State& ship,const OrbitalElements& orbit,const State& base){
        craft.valid=station.valid=false;
        if(!orbit.valid)return;
        auto x=cross({0,0,1},orbit.normal);
        if(length(x)<1e-6)x=sub({1,0,0},mul(orbit.normal,orbit.normal.x));
        x=unit(x);
        const auto y=unit(cross(orbit.normal,x));
        const double limit=std::max({4*EarthMeanRadiusKm,length(ship.r)*1.5,length(base.r)*1.5});
        const auto baseOrbit=osculatingElements(base);
        craft.sample(orbit,x,y,limit);
        station.sample(baseOrbit,x,y,limit);
        craftMarker={dot(ship.r,x),dot(ship.r,y)};
        stationMarker={dot(base.r,x),dot(base.r,y)};
        extentKm=EarthMeanRadiusKm;
        for(const auto* path:{&craft,&station}){
            if(path->valid)for(const auto& point:path->points)
                extentKm=std::max({extentKm,std::abs(point.x),std::abs(point.y)});
        }
        const auto offset=mul(sub(ship.r,base.r),1000.);
        const auto radial=unit(base.r),along=cross(baseOrbit.normal,radial);
        stationRtnM={dot(offset,radial),dot(offset,along),dot(offset,baseOrbit.normal)};
    }
};
}
