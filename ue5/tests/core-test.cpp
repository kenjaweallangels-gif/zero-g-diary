#include "SimCore.h"
#include "OrbitalLightingCore.h"
#include "LunarSurfaceCore.h"
#include "EarthTileWindow.h"
#include "TelemetryCore.h"
#include "OrbitReference.h"
#include "StationCoastReference.h"
#include <cstdlib>
#include <iostream>
#include <limits>
using namespace AuroraSim;
int main() {
    int failed=0;
    const auto check=[&](bool ok,const char* what){ if(!ok){std::cerr<<"FAIL "<<what<<'\n';++failed;} };
    check(EpochUnixSeconds==ReferenceEpoch,"UTC epoch");
    {
        EarthTileWindow window;
        for(int size:{4,5})for(double longitude:{179.9,-179.9,180.,-180.,-540.,540.}){
            window.centre(0.,longitude,size);
            unsigned slots=0;
            for(int i=0;i<size*size;++i){
                const auto& tile=window.nearest[i];
                slots|=1u<<tile.slot;
                check(tile.id%100<3||tile.id%100>=69,"night atlas wraps actual source longitude");
            }
            check(slots==(1u<<(size*size))-1,"date-line tile window has no aliased slots");
            check(!window.centre(0.,longitude,size),"stationary footprint reuses its atlas");
        }
        window.centre(75.,0.,5);check(window.row==3,"first real polar texture row");
        window.centre(-74.999,0.,5);check(window.row==28,"last real polar texture row");
        check(!EarthTileWindow::covered(-75.)&&!EarthTileWindow::covered(75.001),"polar void uses the global Earth map");
    }
    for(const auto& r:References) {
        const auto s=stationState(r.t);
        check(length(sub(s.r,r.r))<1e-8,"station position agrees with JS (<0.01 mm)");
        check(length(sub(s.v,r.v))<1e-11,"station velocity agrees with JS");
        check(length(sub(earthGravity(s.r),r.gravity))<1e-14,"J2 acceleration agrees with JS");
    }
    // Restored Orbit.update with its JPL ephemeris, including a date before epoch
    // and a longitude on the opposite side of the international date line.
    const double groundSamples[][3]={{0,-19.352942988615492,84.80861732875567},
        {600,-44.7472134440111,117.8017951507164},{2000,-19.68186695639382,-136.24800435763106},
        {-86400,6.171102773315124,-100.45718084674144},{86400,31.729273764433994,-87.99713382144097}};
    for(const auto& x:groundSamples){
        const auto axes=EarthFixedAxes::at(x[0]);const auto position=stationState(x[0]).r;
        check(std::abs(axes.latitudeDeg(position)-x[1])<1e-8&&std::abs(axes.longitudeDeg(position)-x[2])<1e-8,
            "HUD ground track matches the terrestrial meridian on the Earth mesh");
    }
    // Independent bodyRotation('moon', ttFromUtcDays(...)) from the JS reference.
    struct LunarFixture { double time; Vec3 meridian,north; };
    constexpr LunarFixture lunarSamples[]={
        {-86400,{-.8948004446225363,.4084840207834794,.18020257786134297},{.014581673475894143,-.3766661872847711,.9262342890192503}},
        {600,{-.9733297049426284,.20676380187559243,.09938820709846154},{.014540382898657875,-.3767604896113508,.9261965832008752}},
        {1987200,{-.3375415359564174,.8699245357607096,.35957893929663953},{.015442986341519391,-.376829066001843,.9261540742171543}}
    };
    for(const auto& sample:lunarSamples){
        const auto axes=lunarSurfaceAt(sample.time);
        check(length(sub(axes.meridian,sample.meridian))<1e-10&&length(sub(axes.north,sample.north))<1e-10,
            "lunar map meridian and north include periodic libration at the orbit epoch");
    }
    const auto field=CoastReference::field();
    const auto solar=[&](double t){
        const auto position=stationState(t).r;
        return visibleSolarDisc(position,sub(field.sun.at(t).r,position));
    };
    const auto sunset=nextSolarCrossing(0,3500,solar),sunrise=nextSolarCrossing(2000,3500,solar);
    check(sunset&&*sunset>1160&&*sunset<1170&&solar(*sunset-1)>.5&&solar(*sunset+1)<.5,
        "forecast sunset matches the reference ten-second observation interval");
    check(sunrise&&*sunrise>3190&&*sunrise<3200&&solar(*sunrise-1)<.5&&solar(*sunrise+1)>.5,
        "forecast sunrise matches the reference ten-second observation interval");
    check(!nextSolarCrossing(0,200,solar)&&!nextSolarCrossing(2000,2000,solar),
        "a bounded ephemeris without a crossing has no countdown");
    Clock c;c.setRate(3600);c.advance(.02);check(c.sim==72,"time warp");
    c.paused=true;c.advance(1);check(c.sim==72,"pause");c.jump(-86400);check(c.sim==-86328,"reverse jump");
    c.setRate(std::numeric_limits<double>::quiet_NaN());check(c.rate==1,"invalid rate");
    c.setRate(1e9);check(c.rate==1e6,"rate clamp");
    const Frame f{{384400,1000,-2000},{0,1,0},{0,0,1},{1,0,0}};
    const Vec3 eci{384400.00001,1000.00002,-2000.00003};
    check(length(sub(eci,ueCmToEci(eciToUeCm(eci,f),f)))<1e-10,"camera-relative lunar precision / rotated frame roundtrip");
    const Vec3 axes=eciToUeCm({1,2,3},{});
    check(axes.x==1e5&&axes.y==3e5&&axes.z==2e5,"RH render km -> LH Unreal cm");
    const double r=EarthMeanRadiusKm+410,au=149597870.7;
    const double limb=std::asin(EarthMeanRadiusKm/r);
    check(visibleSolarDisc({r,0,0},{au,0,0})==1,"clear solar disc on dayside");
    check(visibleSolarDisc({r,0,0},{-au,0,0})==0,"umbra removes local direct sunlight");
    const double halfSun=visibleSolarDisc({r,0,0},{-au*std::cos(limb),au*std::sin(limb),0});
    check(halfSun>.5&&halfSun<.501,"the curved terrestrial limb exposes just over half the Sun at the geometric horizon");
    const double beforeLimb=visibleSolarDisc({r,0,0},{-au*std::cos(limb-.002),au*std::sin(limb-.002),0});
    check(beforeLimb>.2&&beforeLimb<.25,"penumbra has a finite solar angular width");
    constexpr double lunarDistance=384400.,lunarRadius=1737.4;
    const double moonLux=reflectedMoonLux(lunarDistance,1.);
    check(moonLux>.26&&moonLux<.28,"full Moon illuminance at mean distance");
    check(std::abs(reflectedMoonLux(lunarDistance,0.)/moonLux-1./Pi)<1e-12
        &&reflectedMoonLux(lunarDistance,-1.)<1e-12,"quarter and new Moon follow the Lambert phase law");
    check(std::abs(reflectedMoonLux(2.*lunarDistance,1.)/moonLux-.25)<1e-12,"lunar illuminance follows inverse-square dilution");
    check(visibleDisc({r,0,0},{-lunarDistance,0,0},lunarRadius)==0.
        &&visibleDisc({r,0,0},{lunarDistance,0,0},lunarRadius)==1.,"the Earth blocks the lunar disc below the station horizon");
    const double halfMoon=visibleDisc({r,0,0},{-lunarDistance*std::cos(limb),lunarDistance*std::sin(limb),0},lunarRadius);
    check(halfMoon>.5&&halfMoon<.501,"just over half the Moon is exposed at the geometric horizon");
    const double lunarLimb=std::asin(EarthMeanRadiusKm/lunarDistance);
    const double partialEclipse=visibleSolarDisc({lunarDistance,0,0},{-au*std::cos(lunarLimb),au*std::sin(lunarLimb),0});
    check(partialEclipse>.52&&partialEclipse<.54,"the curved Earth limb changes solar illumination during partial lunar eclipse");
    const double earthshine=earthshineLux(r,1);
    double nadirLux=0.,eastLux=0.,westLux=0.,zenithLux=0.;
    sampleEarthshine(r,{0,0,1},[&](Vec3 ray,double w){
        nadirLux+=w*std::max(0.,-ray.z);zenithLux+=w*std::max(0.,ray.z);
        eastLux+=w*std::max(0.,ray.x);westLux+=w*std::max(0.,-ray.x);
    });
    check(std::abs(nadirLux-earthshine)<1e-8&&zenithLux==0.&&eastLux>1000.&&std::abs(westLux-eastLux)<1e-8,
        "finite terrestrial disc illuminates vertical plates and preserves flux on the nadir face");
    check(std::abs(apparentAngularDiameterDeg(1,2)-60.)<1e-10&&
        apparentAngularDiameterDeg(EarthMeanRadiusKm,r)>130.&&apparentAngularDiameterDeg(EarthMeanRadiusKm,r)<151.,
        "the terrestrial fill subtends the actual planetary disc at station altitude");
    check(earthshine>19000&&earthshine<23000,"dayside Earthshine obeys the albedo and projected solid angle");
    check(earthshineLux(r,-1)==0&&earthshineLux(r,0)>0&&earthshineLux(r,0)<earthshine*.2,
        "Earthshine follows the illuminated portion of the visible surface");
    check(earthshineLux(10*r,1)<earthshine*.01,"Earthshine dilutes with distance");
    check(std::abs(slewSolarJoint(0,1,2)-Pi/180)<1e-12,"solar array travel bounded to half a degree per second");
    check(slewSolarJoint(0,-Pi+.1,1)<0&&slewSolarJoint(0,-Pi+.1,1,Pi)>0,
        "radiator chooses the nearest equivalent orientation");
    check(slewSolarJoint(.5,0,0)==.5,"paused solar drives do not move");
    check(slewSolarJoint(2.,0,0,Pi)==2.,"radiator retains its physical pose across equivalent thermal orientations");
    const auto circular=osculatingElements({{7000,0,0},{0,std::sqrt(MuEarth/7000),0}});
    check(circular.valid&&circular.bound&&circular.eccentricity<1e-12&&std::abs(circular.apoapsisKm-7000)<1e-9,
        "ECI telemetry recovers a circular orbit");
    const auto elliptical=osculatingElements({{7000,0,0},{0,0,std::sqrt(MuEarth*(2./7000-1./10000))}});
    check(elliptical.bound&&std::abs(elliptical.periapsisKm-7000)<1e-9&&std::abs(elliptical.apoapsisKm-13000)<1e-8
        &&std::abs(elliptical.inclinationDeg-90)<1e-12,"vis-viva recovers a polar ellipse");
    check(osculatingElements({{7000,0,0},{0,12,0}}).valid&&!osculatingElements({{7000,0,0},{0,12,0}}).bound,
        "hyperbolic telemetry has no apoapsis or period");
    check(!osculatingElements({{7000,0,0},{12,0,0}}).valid,"radial trajectory has no classical orbital plane");
    const State referenceCircle{{7000,0,0},{0,std::sqrt(MuEarth/7000),0}};
    OrbitDiagram diagram;
    diagram.update(referenceCircle,circular,referenceCircle);
    check(diagram.craft.valid&&!diagram.craft.clipped&&diagram.station.valid
        &&std::abs(diagram.craft.points.front().x-7000)<1e-8&&std::abs(diagram.craft.points.back().y)<1e-8
        &&std::abs(diagram.extentKm-7000)<1e-8&&length(diagram.stationRtnM)<1e-12,
        "diagram retains a full circular orbit and a common scale with the reference station");
    const State moving{{7000.001,.002,-.003},{0,12,0}};
    const auto outbound=osculatingElements(moving);
    diagram.update(moving,outbound,referenceCircle);
    const auto& first=diagram.craft.points.front();
    const auto& last=diagram.craft.points.back();
    check(diagram.craft.valid&&diagram.craft.clipped&&std::hypot(first.x-last.x,first.y-last.y)>1000
        &&std::abs(std::hypot(last.x,last.y)-4*EarthMeanRadiusKm)<1e-6
        &&length(sub(diagram.stationRtnM,{1,2,-3}))<1e-7,
        "hyperbolic branches end at the diagram radius and preserve signed station RTN position");
    const State escape{{7000,0,0},{0,std::sqrt(2*MuEarth/7000),0}};
    const auto parabola=osculatingElements(escape);
    diagram.update(escape,parabola,referenceCircle);
    check(parabola.parabolic&&!parabola.bound&&diagram.craft.valid&&diagram.craft.clipped,
        "a numerical parabola has no period and cannot close across the plot boundary");
    diagram.update({},{},referenceCircle);
    check(!diagram.craft.valid&&!diagram.station.valid,"an unavailable orbital plane clears both paths");
    const State reference{{1,2,3},{4,5,6}};
    const auto relative=relativeMotion(reference,{{1,5,7},{4,2,2}});
    check(relative.lineOfSightDefined&&relative.rangeKm==5&&std::abs(relative.closingKmps-5)<1e-12,
        "closing speed projects the relative velocity onto the actual line of sight");
    check(relativeMotion(reference,{{1,5,7},{4,8,10}}).closingKmps<0,"receding has a negative closing speed");
    check(!relativeMotion(reference,{reference.r,{0,0,0}}).lineOfSightDefined,"coincident states have no signed range rate");
    check(earthOccludes({7000,0,0},{-380000,0,0})&&!earthOccludes({7000,0,0},{380000,0,0}),
        "instrument target occlusion follows the finite Earth-to-target line segment");
    if(failed)return EXIT_FAILURE;
    std::cout<<"PASS orbital/time/frame parity with JS, "<<std::size(References)<<" epochs\n";
}
