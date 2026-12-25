#include "VehicleCore.h"
#include "VehicleReference.h"
#include <iostream>
#include <cstdlib>
using namespace AuroraSim;
int main(){
    int failed=0;double largestPositionError=0,largestStateError=0;
    for(const auto& f:RcsFixtures){RcsBank b;b.solve({f.force[0],f.force[1],f.force[2]},{f.torque[0],f.torque[1],f.torque[2]});
        double actual[31]={b.force.x,b.force.y,b.force.z,b.torque.x,b.torque.y,b.torque.z,b.massFlow};for(int j=0;j<24;++j)actual[7+j]=b.levels[j];
        for(int i=0;i<31;++i)if(std::abs(actual[i]-f.expected[i])>1e-9){std::cerr<<"FAIL RCS allocation "<<i<<'\n';++failed;}
    }
    for(const auto& f:VehicleFixtures){RigidVehicle v;const auto& a=f.initial;v.state={{a[0],a[1],a[2]},{a[3],a[4],a[5]}};v.attitude={a[6],a[7],a[8],a[9]};v.omega={a[10],a[11],a[12]};v.fuelKg=a[13];v.dampRotation=f.damp;v.mainThrottle=.2;v.rotationCommand=f.damp?Vec3{}:Vec3{.2,.1,-.3};
        for(int i=0;i<1000;++i)v.step(.01,rotate(v.attitude,{80,-40,120}));
        double actual[]={v.state.r.x,v.state.r.y,v.state.r.z,v.state.v.x,v.state.v.y,v.state.v.z,v.attitude.x,v.attitude.y,v.attitude.z,v.attitude.w,v.omega.x,v.omega.y,v.omega.z,v.fuelKg};
        for(int i=0;i<14;++i){const double error=std::abs(actual[i]-f.expected[i]);if(i<3)largestPositionError=std::max(largestPositionError,error);else largestStateError=std::max(largestStateError,error);if(error>(i<3?1e-7:1e-8)){std::cerr<<"FAIL JS vehicle parity component "<<i<<" error "<<error<<'\n';++failed;}}
    }
    if(failed)return EXIT_FAILURE;
    std::cout<<"PASS restored JS 24-jet allocation and 14-state RK4 vehicle parity; position error "<<largestPositionError*1000<<" m, other state max error "<<largestStateError<<'\n';
}
