#pragma once
#include "SimCore.h"
#include <optional>

namespace AuroraSim {
inline constexpr double SunRadiusKm = 696340.;
inline constexpr double SunIlluminanceLux = 110000.;
inline constexpr double SolarSlewRadPerSecond = .5 * Pi / 180.;

inline double slewSolarJoint(double current, double target, double seconds, double repeat=2*Pi) {
    const double difference=std::remainder(target-current,repeat);
    const double maxStep=SolarSlewRadPerSecond*std::max(0.,seconds);
    return std::remainder(current+std::clamp(difference,-maxStep,maxStep),2*Pi);
}

inline double visibleDisc(Vec3 geocentricPositionKm, Vec3 toSourceKm, double sourceRadiusKm) {
    const double radius = length(geocentricPositionKm);
    const double sourceDistance = length(toSourceKm);
    if (radius <= EarthMeanRadiusKm || sourceRadiusKm<=0. || sourceDistance <= sourceRadiusKm) return 0.;
    if (sourceDistance+sourceRadiusKm < radius-EarthMeanRadiusKm) return 1.;
    const double cosine = dot(geocentricPositionKm, toSourceKm) / (radius * sourceDistance);
    const double separation = std::acos(std::clamp(-cosine, -1., 1.));
    const double a=std::asin(EarthMeanRadiusKm/radius),b=std::asin(sourceRadiusKm/sourceDistance);
    if(separation>=a+b)return 1.;
    if(separation+b<=a)return 0.;
    // Areas on the unit celestial sphere. In a partial lunar eclipse the
    // terrestrial limb has appreciable curvature across the apparent Sun.
    const double sourceCap=4.*Pi*std::pow(std::sin(b*.5),2);
    if(separation+a<=b)return 1.-4.*Pi*std::pow(std::sin(a*.5),2)/sourceCap;
    const auto angle=[](double c){return std::acos(std::clamp(c,-1.,1.));};
    const double cd=std::cos(separation),sd=std::sin(separation);
    const double ca=std::cos(a),cb=std::cos(b),sa=std::sin(a),sb=std::sin(b);
    const double alpha=angle((cb-ca*cd)/(sa*sd)),beta=angle((ca-cb*cd)/(sb*sd));
    const double gamma=angle((cd-ca*cb)/(sa*sb));
    const double overlap=2.*(Pi-gamma-alpha*ca-beta*cb);
    return std::clamp(1.-overlap/sourceCap,0.,1.);
}
inline double visibleSolarDisc(Vec3 positionKm,Vec3 toSunKm){
    return visibleDisc(positionKm,toSunKm,SunRadiusKm);
}

inline double reflectedBodyLux(double radiusKm,double geometricAlbedo,double rangeKm,double phaseCosine){
    if(rangeKm<=radiusKm)return 0.;
    const double cosine=std::clamp(phaseCosine,-1.,1.),angle=std::acos(cosine);
    const double phase=(std::sin(angle)+(Pi-angle)*cosine)/Pi;
    return SunIlluminanceLux*geometricAlbedo*std::pow(radiusKm/rangeKm,2)*phase;
}
inline double reflectedMoonLux(double rangeKm,double phaseCosine){
    return reflectedBodyLux(1737.4,.12,rangeKm,phaseCosine);
}

// Search one low-orbit revolution for the centre of the solar disc crossing
// the Earth limb. Limit the prediction to the available ephemeris.
template<class DiscAt>
inline std::optional<double> nextSolarCrossing(double now,double horizon,DiscAt discAt) {
    const bool day=discAt(now)>.5;
    for(double left=now;left<horizon;) {
        double right=std::min(horizon,left+10.);
        if((discAt(right)>.5)!=day) {
            while(right-left>.125) {
                const double mid=(left+right)*.5;
                if((discAt(mid)>.5)==day)left=mid;else right=mid;
            }
            return (left+right)*.5;
        }
        left=right;
    }
    return std::nullopt;
}

inline double apparentAngularDiameterDeg(double bodyRadiusKm,double distanceKm) {
    if(bodyRadiusKm<=0.||distanceKm<bodyRadiusKm)return 0.;
    return (360./Pi)*std::asin(bodyRadiusKm/distanceKm);
}

// A finite Lambertian Earth seen in the local horizontal frame (+Z up).
// Each direction has a normal-incidence weight in lux before a receiver's
// cosine and local geometric occlusion. Sample uniformly on the projected disc.
template<int RadialBins=12,int BearingBins=16,class Receiver>
inline void sampleEarthshine(double radiusKm,Vec3 sun,Receiver receive) {
    if (radiusKm <= EarthMeanRadiusKm) return;
    const double projectedRadius = EarthMeanRadiusKm / radiusKm;
    constexpr double DiffuseAlbedo = .23;
    const double weight = SunIlluminanceLux * DiffuseAlbedo * projectedRadius*projectedRadius / (RadialBins*BearingBins);
    for (int radial = 0; radial < RadialBins; ++radial) {
        const double raySin = projectedRadius * std::sqrt((radial + .5) / RadialBins);
        const double rayCos = std::sqrt(1. - raySin*raySin);
        const double distance = radiusKm * rayCos -
            std::sqrt(EarthMeanRadiusKm*EarthMeanRadiusKm - radiusKm*radiusKm*raySin*raySin);
        const double normalUp = (radiusKm - distance * rayCos) / EarthMeanRadiusKm;
        const double normalSide = distance * raySin / EarthMeanRadiusKm;
        for (int bearing = 0; bearing < BearingBins; ++bearing) {
            const double phi = 2. * Pi * (bearing + .5) / BearingBins;
            const double x = std::cos(phi), y = std::sin(phi);
            const double light = std::max(0.,normalUp*sun.z + normalSide*(sun.x*x+sun.y*y));
            if (light>0.) receive(Vec3{raySin*x,raySin*y,-rayCos},weight*light/rayCos);
        }
    }
}
inline double earthshineLux(double radiusKm, double sunZenithCosine) {
    const double cosine=std::clamp(sunZenithCosine,-1.,1.);
    double lux=0.;
    sampleEarthshine(radiusKm,{std::sqrt(1.-cosine*cosine),0.,cosine},
        [&](Vec3 direction,double weight){lux-=weight*direction.z;});
    return lux;
}
}
