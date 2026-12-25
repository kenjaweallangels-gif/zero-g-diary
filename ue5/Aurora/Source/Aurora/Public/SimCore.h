#pragma once
#include <algorithm>
#include <cmath>

// Engine-independent, double precision, km and s. Mirrors the current JS reference, including its
// prescribed circular-orbit velocity convention (slow RAAN/precession drift is not differentiated).
namespace AuroraSim {
constexpr double Pi = 3.14159265358979323846;
constexpr double MuEarth = 398600.4418;
constexpr double J2 = 1.08263e-3;
constexpr double EarthMeanRadiusKm = 6371.0;
constexpr double EarthEquatorialRadiusKm = 6378.137;
constexpr double EpochUnixSeconds = 1792661400.0; // 2026-10-22T09:30:00Z; verified against JS fixtures.
struct Vec3 { double x=0, y=0, z=0; };
inline Vec3 add(Vec3 a, Vec3 b) { return {a.x+b.x,a.y+b.y,a.z+b.z}; }
inline Vec3 sub(Vec3 a, Vec3 b) { return {a.x-b.x,a.y-b.y,a.z-b.z}; }
inline Vec3 mul(Vec3 a, double k) { return {a.x*k,a.y*k,a.z*k}; }
inline double dot(Vec3 a, Vec3 b) { return a.x*b.x+a.y*b.y+a.z*b.z; }
inline double length(Vec3 a) { return std::sqrt(dot(a,a)); }
struct State { Vec3 r, v; };
struct OrbitConfig {
    double altitudeKm=410.0, inclinationRad=51.64*Pi/180.0;
    double raanRad=62.0*Pi/180.0, phaseRad=205.0*Pi/180.0;
    double epochUnixSeconds=EpochUnixSeconds;
};
struct Clock {
    double sim=0.0, rate=1.0;
    bool paused=false;
    void setRate(double value) { rate=(!std::isfinite(value)||value<=0)?1.0:std::clamp(value,0.1,1e6); }
    double advance(double realDt) { const double dt=paused?0.0:realDt*rate; sim+=dt; return dt; }
    void jump(double seconds) { if(std::isfinite(seconds)) sim+=seconds; }
};
// Mean equator of date -> ICRF/J2000. Apply the inverse precession rotations independently
// of the JS matrix implementation, so the parity check also exercises signs and rotation order.
inline Vec3 dateToJ2000(Vec3 v, double daysTT) {
    const double t=daysTT/36525.0,k=Pi/648000.0;
    const double a=(2306.2181+(0.30188+0.017998*t)*t)*t*k;
    const double z=(2306.2181+(1.09468+0.018203*t)*t)*t*k;
    const double theta=(2004.3109+(-0.42665-0.041833*t)*t)*t*k;
    const Vec3 p{std::cos(z)*v.x+std::sin(z)*v.y,-std::sin(z)*v.x+std::cos(z)*v.y,v.z};
    const Vec3 q{std::cos(theta)*p.x+std::sin(theta)*p.z,p.y,-std::sin(theta)*p.x+std::cos(theta)*p.z};
    return {std::cos(a)*q.x+std::sin(a)*q.y,-std::sin(a)*q.x+std::cos(a)*q.y,q.z};
}
// Earth-fixed Cartesian axes expressed in the same J2000 frame as every orbit.
struct EarthFixedAxes {
    Vec3 greenwich,east,north;
    static EarthFixedAxes at(double simSeconds) {
        const double days=(EpochUnixSeconds+simSeconds-946728000.)/86400.;
        const double centuries=days/36525.;
        const double angle=std::remainder(280.46061837+360.98564736629*days+
            (.000387933-centuries/38710000.)*centuries*centuries,360.)*Pi/180.;
        const double terrestrialDays=days+69.184/86400.;
        const double c=std::cos(angle),s=std::sin(angle);
        return {dateToJ2000({c,s,0},terrestrialDays),dateToJ2000({-s,c,0},terrestrialDays),
                dateToJ2000({0,0,1},terrestrialDays)};
    }
    double latitudeDeg(Vec3 position)const {
        return std::atan2(dot(position,north),std::hypot(dot(position,greenwich),dot(position,east)))*180./Pi;
    }
    double longitudeDeg(Vec3 position)const {
        return std::atan2(dot(position,east),dot(position,greenwich))*180./Pi;
    }
};
inline State stationState(double t, const OrbitConfig& o={}) {
    const double a=EarthMeanRadiusKm+o.altitudeKm;
    const double n=std::sqrt(MuEarth/(a*a*a));
    const double rate=-1.5*n*J2*std::pow(EarthMeanRadiusKm/a,2)*std::cos(o.inclinationRad);
    const double theta=o.phaseRad+n*t, raan=o.raanRad+rate*t;
    const double ct=std::cos(theta),st=std::sin(theta),ci=std::cos(o.inclinationRad),si=std::sin(o.inclinationRad);
    const double co=std::cos(raan),so=std::sin(raan),speed=std::sqrt(MuEarth/a);
    const double daysTT=(o.epochUnixSeconds+t-946728000.0+69.184)/86400.0;
    return {dateToJ2000({a*(co*ct-so*ci*st),a*(so*ct+co*ci*st),a*si*st},daysTT),
            dateToJ2000({speed*(-co*st-so*ci*ct),speed*(-so*st+co*ci*ct),speed*si*ct},daysTT)};
}
inline Vec3 earthGravity(Vec3 r, bool withJ2=true) {
    const double r2=dot(r,r), rn=std::sqrt(r2);
    Vec3 out=mul(r,-MuEarth/(r2*rn));
    if(withJ2) {
        const double k=1.5*J2*MuEarth*EarthEquatorialRadiusKm*EarthEquatorialRadiusKm/(r2*r2*rn);
        const double zz=5*r.z*r.z/r2;
        out=add(out,{k*r.x*(zz-1),k*r.y*(zz-1),k*r.z*(zz-3)});
    }
    return out;
}
// Basis vectors are columns of the right-handed render-to-ECI matrix (identity for ECI-oriented view).
struct Frame { Vec3 originKm, x{1,0,0}, y{0,1,0}, z{0,0,1}; };
inline Vec3 eciToUeCm(Vec3 eciKm, const Frame& f) {
    const Vec3 d=sub(eciKm,f.originKm);
    return {1e5*dot(d,f.x),1e5*dot(d,f.z),1e5*dot(d,f.y)};
}
inline Vec3 ueCmToEci(Vec3 cm, const Frame& f) {
    return add(f.originKm,add(add(mul(f.x,cm.x/1e5),mul(f.y,cm.z/1e5)),mul(f.z,cm.y/1e5)));
}
} // namespace AuroraSim
