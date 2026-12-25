#pragma once
#include "SimCore.h"

namespace AuroraSim {
struct LunarSurfaceAxes {
    Vec3 meridian,north;
};

// IAU 2009 orientation used by the original Ephemeris.moonPole. The map's
// central meridian and north pole are returned in the J2000 equatorial frame.
inline LunarSurfaceAxes lunarSurfaceAt(double epochSeconds) {
    const double days=(EpochUnixSeconds+epochSeconds-946728000.+69.184)/86400.;
    constexpr double rad=Pi/180.;
    struct Term { double angle,rate,poleRA,poleDec,meridian; };
    static constexpr Term terms[]={
        {125.045,-.0529921,-3.8787,1.5419,3.5610}, {250.089,-.1059842,-.1204,.0239,.1208},
        {260.008,13.0120009,.0700,-.0278,-.0642}, {176.625,13.3407154,-.0172,.0068,.0158},
        {357.529,.9856003,0,0,.0252}, {311.589,26.4057084,.0072,-.0029,-.0066},
        {134.963,13.0649930,0,.0009,-.0047}, {276.617,.3287146,0,0,-.0046},
        {34.226,1.7484877,0,0,.0028}, {15.134,-.1589763,-.0052,.0008,.0052},
        {119.743,.0036096,0,0,.0040}, {239.961,.1643573,0,0,.0019},
        {25.053,12.9590088,.0043,-.0009,-.0044}
    };
    double ra=269.9949+.0031*days/36525.,dec=66.5392+.0130*days/36525.;
    double w=38.3213+13.17635815*days-1.4e-12*days*days;
    for(const Term& term:terms){
        const double phase=(term.angle+term.rate*days)*rad,sine=std::sin(phase);
        ra+=term.poleRA*sine;dec+=term.poleDec*std::cos(phase);w+=term.meridian*sine;
    }
    const double ca=std::cos(ra*rad),sa=std::sin(ra*rad),cd=std::cos(dec*rad),sd=std::sin(dec*rad);
    const double cw=std::cos(w*rad),sw=std::sin(w*rad);
    return {{-sa*cw-ca*sd*sw,ca*cw-sa*sd*sw,cd*sw},{ca*cd,sa*cd,sd}};
}
}
