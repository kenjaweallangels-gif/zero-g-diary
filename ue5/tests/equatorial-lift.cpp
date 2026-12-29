#include "EquatorialLift.h"
#include "RingLoads.h"
#include "RingDrift.h"
#include "StationCoast.h"
#include <iostream>

int main(){
    using namespace AuroraSim;
    using L=EquatorialLift;
    using M=LiftMission;
    using P=M::Phase;
    int bad=0;
    const auto test=[&](bool ok,const char* name){if(!ok&&++bad<20){std::cerr<<"FAIL "<<name<<'\n';}};
    const auto close=[](double a,double b,double tolerance=1.e-7){return std::abs(a-b)<tolerance;};
    const double r=L::geo();
    test(close(2.*Pi/L::omega,86164.1,.2)&&close((r-L::earth)/1000.,35786.,1.),"sidereal GEO");
    test(close(L::down(r),0.,1.e-11)&&close(L::down(L::earth),9.7803,.0002)&&L::down(L::tip)<0.,"effective gravity and counterweight");
    for(double x:{L::earth,EquatorialTransfer::start,r,L::tip}){
        test(close(-earthGravity({x/1000.,0.,0.}).x*1000.,L::gravity(x),1.e-10),"equatorial J2 force");
        test(close((L::tension(x+10.)-L::tension(x-10.))/20.,L::density*L::area(x)*L::down(x)),"distributed static balance");
    }
    const auto orbit=stationState(0.);
    test(close(length(earthGravity(orbit.r))*1000.,8.67,.04),"local gravitational acceleration in low orbit");
    State freeBody=orbit;
    integrate(freeBody,600.);
    test(std::abs(length(freeBody.r)-length(orbit.r))<6.,"inertial coast around Earth");
    for(double w:{-.3,.3,0.}){
        const RingDrift a{{1.,32.,24.},{1.,-.8,.6}};
        auto f=a.advance(w,1.e-5),b=a.advance(w,-1.e-5);
        test(length(sub(mul(sub(f.velocity,b.velocity),.5e5),rotatingAcceleration(w,a.position,a.velocity)))<1.e-8,"Coriolis direction");
        test(close(ringSupport(w,42,0,1.,0),42.*w*w),"axial walk");
        test(close(ringSupport(w,42,0,0.,-42.*w),0.),"cancel local tangential speed");
    }
    test(ringSupport(-.3,42.,0.,0.,-1.)>ringSupport(-.3,42.,0.,0.,1.),"spinward heavier");
    test(close(ringSupport(.3,0.,0.,0.,0.),0.),"bearing");
    const double duration=L::duration();
    double work=0.,peak=0.,minimum=100.,last=0.,upWh=0.,recoveredWh=0.,maxLoss=0.;
    test(close(L::cabinKg,19973.1)&&L::cabinKg<=L::maxKg,"full manifest and equipment");
    test(close(duration/3600.,208.335,.01),"reference duration for review");
    for(int i=0;i<20000;++i){
        const double t=duration*(i+.5)/20000.;
        auto up=L::sample(t,false),back=L::sample(duration-t,true);
        test(close(up.height,back.height,1.e-6)&&close(up.speed,-back.speed)&&close(up.side,-back.side),"reversal");
        test(up.height>=last&&up.speed<=L::high&&up.speed>=0.,"monotone ride");last=up.height;
        test(close(up.speed,(L::sample(t+.05,false).height-L::sample(t-.05,false).height)*10.,.00005),"vertical velocity");
        test(close(up.accel,(L::sample(t+.05,false).speed-L::sample(t-.05,false).speed)*10.,1.e-6),"vertical acceleration");
        work+=(up.traction-up.drag)*up.speed*duration/20000.;
        upWh+=up.watts*duration/72000000.;
        recoveredWh-=back.watts*duration/72000000.;
        maxLoss=std::max({maxLoss,up.watts-up.speed*up.traction,back.watts-back.speed*back.traction});
        peak=std::max(peak,up.watts);minimum=std::min({minimum,up.reserve,back.reserve});
    }
    test(std::abs(work/(L::cabinKg*(L::potential(r)-L::potential(L::earth)))-1.)<2.e-5,"lift work");
    test(peak+L::hotelWatts<L::powerLimit&&minimum>1.,"load envelope");
    test(upWh>recoveredWh&&recoveredWh>0.&&maxLoss>0.,"lossy round trip");
    std::cout<<"Full load drive MWh "<<upWh/1.e6<<" recovered MWh "<<recoveredWh/1.e6
        <<" hotel MWh "<<duration*L::hotelWatts/3.6e9<<" peak waste MW "<<maxLoss/1.e6<<'\n';
    using Shield=EquatorProtection;
    test(Shield::deployment(0.)==0.&&Shield::deployment(38000.)==1.,"wing envelope");
    test(Shield::radiator(440.,1.e6)>Shield::radiator(430.,1.e6)&&Shield::radiator(440.,0.)==0.,"radiation law");
    test(Shield::airExchanger(410.,0.)>0.&&Shield::airExchanger(410.,1.e6)==0.,"forced flow requires atmosphere");
    {
        EquatorHabitat h;
        const double normal=h.exchange(433.,2,24,10.);
        test(close(normal,L::hotelWatts+24.*h.metabolicW),"separate internal and external power");
        test(h.compressor<=h.compressorW&&close(h.roomK,h.setK),"compressor rated duty");
        h.conserve=true;
        const auto reduced=h.exchange(433.,2,24,10.);
        test(reduced<normal&&h.compressor<=h.compressorW,"shed load");
        h.conserve=false;
        for(int i=0;i<60;++i)h.exchange(400.,0,24,10.);
        test(h.stored<h.latentJ&&h.stored>0.&&close(h.roomK,h.setK),"latent heat bridge");
        for(int i=0;i<400;++i)h.exchange(400.,0,24,10.);
        test(h.fraction()==0.&&h.roomK>h.alertK,"passive protection is finite");
        auto balance=[&](){
            const double retained=h.capacity*(h.roomK-h.setK)+h.latentJ-h.stored;
            return close(h.electricJ+h.bodyJ-h.sentJ,retained,.01);
        };
        test(balance(),"cold loop power balance");
        for(int i=0;i<700;++i)h.exchange(350.,1,24,10.);
        test(balance()&&h.fraction()>.999&&close(h.roomK,h.setK),"recharge and restore");
        Shield cabin;
        cabin.speedRatio=0.;
        cabin.habitat.roomK=305.;
        cabin.integrate(1.e6,0.,10.,20);
        test(cabin.trip==Shield::Trip::Hot&&!cabin.reset(),"hot cabin inhibits restart");
        for(int i=0;i<100;++i)cabin.integrate(1.e6,0.,10.,20);
        test(cabin.reset(),"restore cabin cooling");
    }
    Shield hot;
    hot.temperature=480.;
    hot.pump[0]=hot.pump[1]=false;
    hot.integrate(1.e6,1.6e6,60.);
    test(hot.trip==Shield::Trip::Hot&&!hot.reset(),"overtemperature latch");
    hot.speedRatio=0.;hot.toggleLoop(0);
    test(!hot.reset(),"do not reset while hot");
    for(int k=0;k<200;++k)hot.integrate(1.e6,0.,10.);
    test(hot.reset()&&hot.temperature<Shield::restartK,"cool and reset");
    const double balance=(hot.temperature-480.)*Shield::heatCapacity;
    test(close(balance,hot.heatInJ-hot.heatOutJ,.001),"conservation of thermal energy");
    for(bool down:{false,true}){
        M m;m.phase=down?P::Hub:P::Terminal;
        m.action('a');test(!m.depart(),"both loops required at departure");
        m.action('a');test(m.depart(),"restored pump interlock");
        m.advance(300000.);
        auto& safe=m.safety;
        const double normal=m.cabin().speed;
        m.action('K');m.advance(5.);
        test(std::abs(m.cabin().speed-normal)<1.1&&safe.loops()==1,"loss of one pump does not teleport");
        m.advance(300.);
        test(close(safe.speedRatio,.42),"derated motion");
        test(close(m.eta(),(m.duration()-m.elapsed)/.42,.001),"derated ETA");
        m.action('K');m.action('Z');test(safe.stopped(),"cannot reset while braking");
        m.advance(400.);
        test(m.eta()<0.,"no ETA on hold");
        const auto hold=m.elapsed,charge=m.liner.days(),exposure=safe.exposure;
        m.advance(500.);
        test(safe.stopped()&&safe.speedRatio==0.&&m.elapsed==hold&&m.cabin().speed==0.,"emergency hold");
        test(m.liner.days()<charge&&safe.exposure>exposure,"life support and dosimeter continue");
        m.action('Z');test(safe.stopped(),"reset needs cooling");
        m.action('a');m.action('b');m.advance(1800.);m.action('Z');m.advance(500.);
        test(m.elapsed>hold&&safe.speedRatio==1.&&!safe.stopped(),"restore and ramp up");
        test(close(m.eta(),m.duration()-m.elapsed,.001),"restored ETA");
        m.action('S');m.action('J');
        const double unprotected=safe.rate(m.cabin().height);
        safe.inside=true;
        test(safe.covered()&&safe.rate(m.cabin().height)<unprotected,"location matters");
        m.advance(7300.);
        test(!safe.solar()&&safe.exposure<safe.reference,"storm expires and shelter reduces accumulated index");
        m.action('X');m.advance(300.);
        test(m.cabin().speed==0.&&safe.trip==Shield::Trip::Operator,"operator stop");
        m.action('Z');m.advance(1.e6);
        test(m.parked(),"complete after restart");
    }
    for(int passengers:{12,16,20})for(bool eco:{false,true}){
        M m;m.phase=P::Hub;
        auto& c=m.liner;c.passengers=passengers;c.eco=eco;
        test(c.ready()&&c.daysLeft()>=c.seconds()/86400.+2.,"two-day reserve");
        m.configure('H');test(!m.depart(),"open hatch");m.configure('H');
        m.configure('D');test(!m.depart(),"no traction");m.configure('D');
        test(m.depart(),"dispatch");
        m.configure('H');m.configure('G');m.configure('D');m.configure('N');
        test(c.drive&&c.hatchClosed&&c.passengers==passengers&&c.eco==eco,"interlocks under way");
        const auto first=c.bank;
        m.configure('V');test(c.bank!=first,"change cartridge bank");
        m.advance(86400.);
        test(close(c.days(),L::storesDays-c.people()),"crew and passenger consumption");
        m.advance(c.seconds()-86401.);
        test((c.bank==first)==(c.people()*(c.seconds()-1.)/86400.>Liner::bankDays)&&c.daysLeft()>2.,"automatic bank crossover");
        m.advance(2.);
        std::cout<<"profile passengers="<<passengers<<" eco="<<eco<<" peak K="<<m.safety.peakK<<" leg seconds="<<m.safety.missionSeconds<<'\n';
        test(m.safety.habitat.maxRoomK<298.&&close(m.safety.habitat.electricJ,c.seconds()*L::hotelWatts,1.),"crew load over leg");
        test(m.safety.peakK<Shield::warmK&&close(m.safety.missionSeconds,c.seconds(),.01),"nominal descent thermal envelope");
        test(m.atGround()&&c.days()==L::storesDays,"terminal resupply");
        test(m.depart(),"upward departure");
        for(int i=0;i<2000;++i){
            m.advance(c.seconds()/2001.);
            const auto v=m.cabin();
            test(v.watts+L::hotelWatts<L::powerLimit&&std::abs(v.traction*v.speed)<L::brakeLimit,"power with hotel load");
            test(close(v.side,2.*L::omega*v.speed)&&v.reserve>1.,"lateral load and line margin");
        }
        m.advance(1.e6);test(m.phase==P::Hub,"return full leg");
    }
    Liner badLoad;badLoad.passengers=21;test(!badLoad.ready(),"seat limit");
    badLoad.passengers=20;badLoad.consume(86400.*5);test(!badLoad.ready(),"reserve interlock");
    for(int rate:{2,3,4})for(bool eco:{false,true}){
        M m;m.rate=rate;m.liner.eco=eco;
        for(auto target:{P::Hub,P::Terminal,P::Hub,P::Home}){
            test(m.depart(target==P::Home),"interactive departure");
            bool near=false,air=false;
            for(int frame=0;frame<22000&&m.moving();++frame){
                double dt=m.timeStep(frame%4?.1:1.75);
                if(dt<=0.)break;
                if(m.riding()){
                    const double h=m.cabin().height;
                    near|=h<150.;air|=h>=5000.&&h<=120000.;
                }
                m.advance(dt);
            }
            test(m.phase==target,"no time-warp stall");
            if(target==P::Terminal)test(near&&air,"ground approach not skipped");
        }
    }
    for(bool high:{false,true}){
        M mission;
        if(high)mission.choose();
        auto& flight=mission.flight;
        test(flight.deltaV()>4500.&&flight.deltaV()<5700.&&close(flight.radius(flight.duration()),r,1.e-4),"arrival at GEO");
        test(close(flight.radius(flight.first()),flight.apo(),1.e-4),"plane change at apsis");
        const auto arrival=flight.position(flight.duration()),leave=flight.position(0.,true);
        test(close(arrival.longitude,0.)&&close(arrival.latitude,0.)&&close(leave.longitude,0.),"phase over anchor");
        const auto before=flight.position(flight.first()-.0001),after=flight.position(flight.first()+.0001);
        test(close(before.longitude,after.longitude)&&close(before.latitude,after.latitude),"continuous apsis crossing");
        const auto probe=flight.position(2000.),reverse=flight.position(flight.duration()-2000.,true);
        test(probe.latitude>0.&&probe.latitude<=flight.inclination&&close(probe.radius,reverse.radius,1.e-5)
             &&close(probe.longitude,-reverse.longitude),"prograde Earth-fixed ground track");
        test(mission.depart()&&!mission.depart(),"launch and inhibit duplicate commands");
        mission.advance(1.e6);
        test(mission.phase==P::Hub&&close(mission.cabin().weight,0.),"GEO stop");
        mission.weather();test(!mission.depart(),"storm interlock");mission.weather();
        mission.depart();mission.advance(100.);
        mission.paused=true;mission.advance(200.);test(mission.elapsed==100.,"pause");
        mission.paused=false;mission.advance(1.e6);
        test(mission.atGround()&&mission.cabin().height==0.&&mission.cabin().speed==0.&&!mission.depart(true),"sealed terminal");
        mission.depart();mission.advance(1.e6);test(mission.phase==P::Hub&&mission.depart(true),"return to ship");
        mission.advance(1.e6);test(mission.phase==P::Home,"return to first station");
        std::cout<<"Ship high arc "<<high<<" time h "<<flight.duration()/3600.<<" delta-v m/s "<<flight.deltaV()<<'\n';
    }
    std::cout<<"GEO km "<<(r-L::earth)/1000.<<" lift hours "<<duration/3600.<<" peak MW "<<peak/1.e6
        <<" reserve "<<minimum<<" ballast tonnes "<<L::ballastKg()/1.e3<<" taper "<<L::area(r)/L::area(L::earth)<<'\n';
    return bad?1:0;
}
