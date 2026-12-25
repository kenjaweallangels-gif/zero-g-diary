#pragma once

#include <cmath>

namespace AuroraSim::PilotSeal {
constexpr int Stations=64, SectionSteps=32;
constexpr double CordRadius=.0015, GrooveDepth=.0025, MeanApothem=.664;
constexpr double HingeX=.73, HalfLeafThickness=.03;
constexpr double Pi=3.14159265358979323846;

// The ellipse touches the gland floor and, during closure, the hinged rear face.
// Its cross-sectional area is constant. Lengths are in metres.
inline double halfHeight(double stationCos,double sinLeaf,double cosLeaf){
    const double facetScale=1./std::cos(Pi/Stations);
    const double x=MeanApothem*facetScale*stationCos;
    const double plane=sinLeaf*(HingeX-x)+cosLeaf*(GrooveDepth+HalfLeafThickness)-HalfLeafThickness;
    const double transverse=sinLeaf*stationCos*facetScale*CordRadius*CordRadius;
    const auto clearance=[&](double height){
        return plane-cosLeaf*height-std::hypot(transverse/height,cosLeaf*height);
    };
    if(clearance(CordRadius)>=0.)return CordRadius;
    double low=.7*CordRadius,high=CordRadius;
    for(int i=0;i<32;++i){
        const double mid=(low+high)*.5;
        if(clearance(mid)>=0.)low=mid;
        else high=mid;
    }
    return (low+high)*.5;
}
}
