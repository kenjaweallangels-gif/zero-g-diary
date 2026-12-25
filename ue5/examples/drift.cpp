#include "FlightCore.h"
#include <iomanip>
#include <iostream>

// One initial push. No propulsion, cabin circulation, gravity or wall impacts.
int main(){
    std::cout<<"seconds,vacuum_mps,half_pressure_mps,cabin_mps\n"<<std::fixed<<std::setprecision(6);
    for(int t=0;t<=60;t+=10){
        std::cout<<t;
        for(double kPa : {0.,50.6625,101.325})
            std::cout<<','<<2.*AuroraSim::driftRatio(2.,t,kPa,21.,false);
        std::cout<<'\n';
    }
}
