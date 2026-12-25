#include "VectorPower.h"
#include "VectorEnvironmentReference.h"
#include <iostream>

int main(){
    AuroraSim::VectorPower bus;
    auto& air=bus.environment;auto& w=air.water;
    using Water=AuroraSim::WaterProcessor;
    using Cmd=Water::Command;
    int errors=0,row=0;
    const auto check=[&](bool condition,const char* name){if(!condition){std::cerr<<"FAIL "<<name<<'\n';++errors;}};
    const auto sample=[&](){
        const double values[]{air.timeS,air.oxygenKg,air.co2Kg,air.pressureKPa(),air.co2MmHg(),air.humidityPercent(),
            air.temperatureC,air.coolantC,air.oxygenStoreKg,air.hydrogenKg,air.bedLoadKg[0],air.bedLoadKg[1],
            w.productKg,w.rejectKg,w.temperatureC,bus.batteryJ,bus.loadJ,air.chemicalJ,air.totalKg()};
        for(int j=0;j<19;++j){
            const double expected=VectorReference::samples[row][j];
            if(std::abs(values[j]-expected)>2e-8+2e-8*std::abs(expected)){
                std::cerr<<"FAIL source state "<<row<<" field "<<j<<" expected "<<expected<<" actual "<<values[j]<<'\n';++errors;
            }
        }
        ++row;
    };
    const auto advance=[&](double seconds,double sun,bool crew){
        for(double left=seconds;left>1e-10;){
            const double h=std::min(1.,left);
            int n=static_cast<int>(std::ceil(h*60.));
            for(int i=0;i<n;++i)bus.step(h/n,sun,0.,[](double,bool){return 0.;},crew);
            left-=h;
        }
    };
    sample();advance(38.5,1,true);sample();
    check(!air.replaceBed(0,bus.scrubOn,bus.fan.position),"isolate the active fan before servicing a bed");
    bus.scrubOn=bus.fanOn=false;advance(12,0,true);
    check(air.replaceBed(0,false,bus.fan.position),"isolated cartridge replacement");
    air.bedValve.command(1.);sample();
    bus.scrubOn=bus.fanOn=air.oxygenOn=true;
    w.command(Cmd::Pump);w.command(Cmd::Heater);advance(4000,1,true);
    check(w.processedKg>0.&&w.rejectKg>0.&&air.bedLoadKg[1]>0.&&air.hydrogenKg>0.,"water treatment, bed B and electrolysis are live");sample();
    check(w.command(Cmd::Drawer)==Water::Result::IsolateAndDrain,"prevent pressurised drawer opening");
    w.command(Cmd::Power);w.command(Cmd::Feed);advance(20,0,false);
    check(w.command(Cmd::Drain)==Water::Result::Accepted,"drain isolated loop");advance(50,0,false);
    check(w.command(Cmd::Drawer)==Water::Result::Accepted,"open depressurised tray");advance(12,0,false);
    check(w.command(Cmd::Filter)==Water::Result::Accepted&&w.filterStock==1,"exchange a finite filter");sample();
    bus.master=false;advance(8,1,true);sample();
    check(bus.loadW==0.&&w.powerW==0.&&air.oxygenRate==0.&&air.co2Rate==0.,"unpowered circuits have zero electrical work and processing");
    check(std::abs(bus.generatedJ-bus.loadJ-bus.lossJ-bus.curtailedJ-(bus.batteryJ-bus.initialJ))<.001,"shared power ledger");
    if(!errors)std::cout<<"PASS 114 issued VECTOR and WR-01 values with finite air, heating, water recovery, service and blackout\n";
    return errors?1:0;
}
