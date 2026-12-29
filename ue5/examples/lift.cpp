// Nominal mission profile. Outputs SI units apart from the labelled columns.
// No engine, external libraries or network data are required.
#include "EquatorSky.h"

#include <algorithm>
#include <charconv>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <string_view>
#include <vector>

namespace {
int usage(){
    std::cerr << "Usage: lift-demo [--descent] [--eco] [--passengers 0..20]\n";
    return 2;
}
}

int main(int argc,char** argv){
    using Lift=AuroraSim::EquatorialLift;
    AuroraSim::Liner cab;
    bool down=false;
    for(int i=1;i<argc;++i){
        std::string_view option(argv[i]);
        if(option=="--descent")down=true;
        else if(option=="--eco")cab.eco=true;
        else if(option=="--passengers"&&i+1<argc){
            const std::string_view value(argv[++i]);
            const auto end=value.data()+value.size();
            const auto r=std::from_chars(value.data(),end,cab.passengers);
            if(r.ec!=std::errc{}||r.ptr!=end||cab.passengers<0||cab.passengers>Lift::seats)return usage();
        }else return usage();
    }
    if(!cab.ready()){
        std::cerr << "Cabin dispatch interlock is open.\n";
        return 1;
    }
    const double duration=Lift::duration();
    std::vector<double> samples;
    for(int i=0;i<120;++i)samples.push_back(duration*i/120.);
    samples.push_back(duration);
    // Keep boundaries and midpoints of the short speed ramps. A regular
    // cruise cadence alone would miss the peak acceleration near the ground.
    const double air=Lift::startRamp+Lift::airCruise;
    const double mid=air+Lift::blend+Lift::midCruise;
    for(const double t:{Lift::startRamp*.5,Lift::startRamp,air,air+.5*Lift::blend,
                        air+Lift::blend,mid,mid+.5*Lift::upperRamp,mid+Lift::upperRamp,
                        duration-Lift::stopRamp,duration-.5*Lift::stopRamp})
        samples.push_back(down?duration-t:t);
    std::sort(samples.begin(),samples.end());
    samples.erase(std::unique(samples.begin(),samples.end()),samples.end());
    std::cout << "seconds,height_km,speed_m_s,axial_g,east_N,drive_MW,traction_kN,reserve_ratio,mass_kg\n"
              << std::fixed << std::setprecision(7);
    for(const auto t:samples){
        const auto s=Lift::sample(t,down,cab.mass(),cab.pace());
        std::cout<<t/cab.pace()<<','<<s.height*.001<<','<<s.speed<<','<<s.weight/Lift::g0
                 <<','<<cab.mass()*s.side<<','<<s.watts*1.e-6<<','<<s.traction*.001
                 <<','<<s.reserve<<','<<cab.mass()<<'\n';
    }
    return std::cout?0:1;
}
