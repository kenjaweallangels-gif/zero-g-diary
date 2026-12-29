#pragma once
#include "EquatorialLift.h"

namespace AuroraSim {
// Local north, vertical and east form the right-handed basis consumed by
// eciToUeCm. The engine mirrors the last two axes into north/east/up.
struct EquatorSky {
    static constexpr double anchorLongitude=-.36; // equatorial Atlantic, radians
    static constexpr double deckMetres=12.;
    static EquatorialTransfer::Position track(const LiftMission& trip){
        using Phase=LiftMission::Phase;
        if(trip.ship())return trip.flight.position(trip.elapsed,trip.phase==Phase::Inbound);
        if(trip.phase==Phase::Home){
            const bool returned=trip.voyageSeconds>0.;
            return trip.flight.position(returned?trip.flight.duration():0.,returned);
        }
        return {trip.radius(),0.,0.};
    }
    static Frame view(EquatorialTransfer::Position point,double seconds){
        const auto axes=EarthFixedAxes::at(seconds);
        const double lon=point.longitude+anchorLongitude,lat=point.latitude;
        const Vec3 equator=add(mul(axes.greenwich,std::cos(lon)),mul(axes.east,std::sin(lon)));
        const Vec3 east=add(mul(axes.east,std::cos(lon)),mul(axes.greenwich,-std::sin(lon)));
        const Vec3 up=add(mul(equator,std::cos(lat)),mul(axes.north,std::sin(lat)));
        const Vec3 north=add(mul(axes.north,std::cos(lat)),mul(equator,-std::sin(lat)));
        // Dynamics use the equator. Match altitude above the spherical visual
        // sea surface, including the terminal deck clearance, in the renderer.
        const double height=point.radius-EquatorialLift::earth+deckMetres;
        return {mul(up,EarthMeanRadiusKm+height*.001),north,up,east};
    }
};
}
