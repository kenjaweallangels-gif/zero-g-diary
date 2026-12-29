#pragma once
#include "SimCore.h"
namespace AuroraSim {
// Radial acceleration provided by the deck in m/s². omega is signed.
// Only the azimuthal component changes the load, not motion along the axis.
inline double ringSupport(double omega,double y,double z,double vy,double vz){
    const double r=std::hypot(y,z);
    if(!(r>1.e-8))return 0.;
    const double speed=omega*r+(y*vz-z*vy)/r;
    return speed*speed/r;
}
inline Vec3 rotatingAcceleration(double omega,Vec3 p,Vec3 v){
    return {0.,omega*omega*p.y+2.*omega*v.z,omega*omega*p.z-2.*omega*v.y};
}
}
