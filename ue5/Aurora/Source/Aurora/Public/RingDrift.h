#pragma once
#include "SimCore.h"

namespace AuroraSim {
// Uniform rotation around X. Position relative to the bearing and velocity
// relative to the rotating air use the same length unit (UE uses cm).
struct RingDrift {
    Vec3 position,velocity;
    RingDrift advance(double omega,double dt) const {
        const double c=std::cos(omega*dt),s=std::sin(omega*dt);
        const auto unwind=[=](Vec3 p){return Vec3{p.x,c*p.y+s*p.z,c*p.z-s*p.y};};
        const auto surface=[=](Vec3 p){return Vec3{0.,-omega*p.z,omega*p.y};};
        const auto inertial=add(velocity,surface(position));
        const auto next=unwind(add(position,mul(inertial,dt)));
        return {next,sub(unwind(inertial),surface(next))};
    }
};
}
