#pragma once
#include "SimCore.h"
#include "EquatorProtection.h"

// SI units. Nominal equatorial line, locally vertical, steady Earth spin.
// Tether properties, weather and vehicle limits are scenario assumptions.
namespace AuroraSim {
struct EquatorialLift {
    static constexpr double mu=MuEarth*1.e9,earth=EarthEquatorialRadiusKm*1000.;
    static constexpr double omega=7.292115e-5,g0=9.80665;
    static constexpr double tip=100.e6,baseTension=2.e6,density=1300.,stress=30.e9,limit=45.e9;
    // Budget for one leg, including retained waste and a fresh load at either port.
    static constexpr int seats=20,crew=4;
    static constexpr double dryKg=15600.,personKg=105.,storesDays=290.;
    static constexpr double oxygen=.84,water=3.,food=.8,absorbent=1.75;
    static constexpr double storesKg=storesDays*(oxygen+water+food+absorbent);
    static constexpr double cabinKg=dryKg+storesKg+(crew+seats)*personKg;
    static constexpr double maxKg=20000.,dragArea=21.,powerLimit=6.e6;
    static constexpr double hotelWatts=EquatorHabitat::demandW,brakeLimit=6.e6;
    static double gravity(double r){
        return mu/(r*r)*(1.+1.5*J2*earth*earth/(r*r));
    }
    static double down(double r){return gravity(r)-omega*omega*r;}
    static double geo(){
        static const double radius=[](){
            double lo=earth,hi=tip;
            for(int i=0;i<60;++i){
                const double r=.5*(lo+hi);
                if(down(r)>0.)lo=r;else hi=r;
            }
            return .5*(lo+hi);
        }();
        return radius;
    }
    static double potential(double r){
        return -mu/r*(1.+.5*J2*earth*earth/(r*r))-.5*omega*omega*r*r;
    }
    static double tension(double r){
        return baseTension*std::exp(density*(potential(r)-potential(earth))/stress);
    }
    static double area(double r){return tension(r)/stress;}
    static double ballastKg(){return tension(tip)/(-down(tip));}

    // Piecewise cosine speed ramps, with continuous acceleration. A slower
    // first 100 km keeps drag and ground terminal approach speed bounded.
    static constexpr double airHeight=100000.,low=18.,mid=24.,high=55.,startRamp=180.,blend=720.,stopRamp=900.;
    static constexpr double airCruise=airHeight/low-startRamp*.5;
    static constexpr double midHeight=4.e6,upperRamp=12000.;
    static constexpr double midCruise=(midHeight-airHeight-(low+mid)*.5*blend)/mid;
    static double cruise(){return (geo()-earth-midHeight-(mid+high)*.5*upperRamp-high*.5*stopRamp)/high;}
    static double duration(){return startRamp+airCruise+blend+midCruise+upperRamp+cruise()+stopRamp;}
    struct Sample {
        double height=0.,speed=0.,accel=0.,weight=0.,side=0.,drag=0.,traction=0.,watts=0.,reserve=0.;
    };
    static Sample sample(double elapsed,bool descending,double mass=cabinKg,double pace=1.){
        const double time=std::clamp(elapsed,0.,duration());
        double left=descending?duration()-time:time;
        Sample s;
        const auto section=[&](double dt,double v0,double v1){
            if(left<=0.)return;
            const double t=std::min(dt,left),a=Pi*t/dt;
            s.height+=.5*((v0+v1)*t-(v1-v0)*dt/Pi*std::sin(a));
            s.speed=.5*(v0+v1-(v1-v0)*std::cos(a));
            s.accel=.5*(v1-v0)*Pi/dt*std::sin(a);
            left-=t;
        };
        section(startRamp,0.,low);section(airCruise,low,low);
        section(blend,low,mid);section(midCruise,mid,mid);
        section(upperRamp,mid,high);section(cruise(),high,high);section(stopRamp,high,0.);
        s.speed*=descending?-pace:pace;
        s.accel*=pace*pace;
        if(time==0.||time==duration()){
            s.height=((time==0.)==descending)?geo()-earth:0.;
            s.speed=s.accel=0.;
        }
        resolve(s,mass);
        return s;
    }
    static void resolve(Sample& s,double mass){
        const double r=earth+s.height;
        s.weight=down(r)+s.accel;
        s.side=2.*omega*s.speed; // eastward reaction on a rising climber
        const double rho=1.225*std::exp(-s.height/8500.);
        s.drag=.5*rho*dragArea*s.speed*std::abs(s.speed);
        s.traction=mass*s.weight+s.drag;
        const double mechanical=s.traction*s.speed;
        s.watts=mechanical>=0.?mechanical/.88:mechanical*.65;
        s.reserve=limit*area(r)/(tension(r)+std::hypot(s.traction,mass*s.side));
    }
};

// Transfer from the 410 km, 51.64 degree station orbit. The transfer plane
// changes at the slow high apsis. Ideal impulses at a pre-phased node.
struct EquatorialTransfer {
    static constexpr double start=(EarthMeanRadiusKm+410.)*1.e3;
    static constexpr double inclination=51.64*Pi/180.;
    bool highArc=false;
    static double orbital(double r){return std::sqrt(EquatorialLift::mu/r);}
    static double apsis(double r,double other){return orbital(r)*std::sqrt(2.*other/(r+other));}
    static double halfPeriod(double a,double b){
        const double q=.5*(a+b);
        return Pi*std::sqrt(q*q*q/EquatorialLift::mu);
    }
    double apo()const{return highArc?80.e6:EquatorialLift::geo();}
    double first()const{return halfPeriod(start,apo());}
    double duration()const{return first()+(highArc?halfPeriod(apo(),EquatorialLift::geo()):0.);}
    double deltaV()const{
        const double r=EquatorialLift::geo();
        const double u=apsis(apo(),start),v=apsis(apo(),r);
        return apsis(start,apo())-orbital(start)+std::sqrt(u*u+v*v-2.*u*v*std::cos(inclination))
            +apsis(r,apo())-orbital(r);
    }
    struct Position { double radius,latitude,longitude; };
    static double anomaly(double perigee,double apogee,double time){
        const double a=.5*(perigee+apogee),e=1.-perigee/a;
        const double m=Pi*std::clamp(time/halfPeriod(perigee,apogee),0.,1.);
        double eccentric=Pi;
        for(int i=0;i<10;++i)eccentric-=(eccentric-e*std::sin(eccentric)-m)/(1.-e*std::cos(eccentric));
        return eccentric;
    }
    // Longitude is measured eastward relative to the anchor. Select the
    // node so the ship meets the hub at the end of the last half-ellipse.
    Position position(double t,bool inbound=false)const{
        const double time=std::clamp(inbound?duration()-t:t,0.,duration());
        const bool second=highArc&&time>first();
        const double p=second?EquatorialLift::geo():start,a=.5*(p+apo()),e=1.-p/a;
        const double E=anomaly(p,apo(),second?duration()-time:time);
        const double x=std::cos(E)-e,y=std::sqrt(1.-e*e)*std::sin(E);
        const double inc=second?0.:inclination;
        const double z=y*std::sin(inc);
        const double lat=std::atan2(z,std::hypot(x,y*std::cos(inc)));
        const double node=second?-std::atan2(y,x):std::atan2(y*std::cos(inc),x)-(highArc?2.*Pi:Pi);
        const double lon=node+EquatorialLift::omega*(duration()-time);
        return {a*(1.-e*std::cos(E)),lat,inbound?-lon:lon};
    }
    double radius(double time)const{return position(time).radius;}
};

struct Liner {
    using L=EquatorialLift;
    int passengers=16;
    bool hatchClosed=true,drive=true,eco=false,night=false;
    int bank=0;
    double used[2]{};
    static constexpr double bankDays=L::storesDays*.5;
    int people()const{return passengers+L::crew;}
    double mass()const{return L::dryKg+L::storesKg+people()*L::personKg;}
    double pace()const{return eco?.9:1.;}
    double seconds()const{return L::duration()/pace();}
    double days()const{return L::storesDays-used[0]-used[1];}
    double daysLeft()const{return days()/people();}
    bool ready()const{
        return drive&&hatchClosed&&passengers>=0&&passengers<=L::seats&&mass()<=L::maxKg
            &&daysLeft()>=seconds()/86400.+2.;
    }
    void refill(){used[0]=used[1]=0.;bank=0;}
    void changeBank(){if(used[1-bank]<bankDays)bank=1-bank;}
    void consume(double dt){
        double need=people()*dt/86400.;
        for(int i=0;i<2&&need>0.;++i){
            const double take=std::min(need,bankDays-used[bank]);
            used[bank]+=take;need-=take;
            if(used[bank]>=bankDays)changeBank();
        }
    }
};

struct LiftMission {
    enum class Phase {Home,Outbound,Hub,Descending,Terminal,Ascending,Inbound};
    Phase phase=Phase::Home;
    EquatorialTransfer flight{};
    Liner liner{};
    EquatorProtection safety{};
    using Trip=EquatorProtection::Trip;
    void action(char key){
        if(!parked()&&!riding())return;
        if(key=='a'||key=='b'){
            if(parked())safety.pump[key-'a']=!safety.pump[key-'a'];
            else safety.toggleLoop(key-'a');
        }
        if(key=='Q')safety.habitat.conserve=!safety.habitat.conserve;
        if(key=='S')safety.screens=!safety.screens;
        if(key=='J')safety.exercise();
        if(!riding())return;
        if(key=='X')safety.cut(Trip::Operator);
        if(key=='Z')safety.reset();
        if(key=='K')safety.fault();
    }
    bool parked()const{return phase==Phase::Hub||phase==Phase::Terminal;}
    void configure(char key){
        if(!parked()&&!riding())return;
        if(key=='V')liner.changeBank();
        if(key=='L')liner.night=!liner.night;
        if(!parked())return;
        if(key=='H')liner.hatchClosed=!liner.hatchClosed;
        if(key=='D')liner.drive=!liner.drive;
        if(key=='N')liner.eco=!liner.eco;
        if(key=='G')liner.passengers=liner.passengers==20?12:liner.passengers+4;
    }
    double elapsed=0.;
    // Civil seconds since departure. A brake hold stops trajectory progress
    // but life support, radiation exposure and the celestial frame still evolve.
    double voyageSeconds=0.;
    int rate=2;
    bool paused=false,storm=false;
    bool ship()const{return phase==Phase::Outbound||phase==Phase::Inbound;}
    bool riding()const{return phase==Phase::Ascending||phase==Phase::Descending;}
    bool moving()const{return ship()||riding();}
    bool atGround()const{return phase==Phase::Terminal;}
    double duration()const{return ship()?flight.duration():riding()?liner.seconds():0.;}
    // ETA assumes unchanged control settings. A latched stop has no ETA.
    // The trajectory clock still reports progress, never a false countdown.
    double eta()const{
        const double left=duration()-elapsed;
        if(!riding()||left<=0.)return std::max(0.,left);
        const double cap=safety.command(),u=safety.speedRatio;
        if(cap<=0.)return -1.;
        const double ramp=std::abs(cap-u)*safety.rampSeconds;
        const double distance=.5*(cap+u)*ramp;
        if(distance<=left)return ramp+(left-distance)/cap;
        const double end=std::sqrt(std::max(0.,u*u+2.*left*(cap-u)/ramp));
        return 2.*left/(u+end);
    }
    void choose(){if(phase==Phase::Home||phase==Phase::Hub)flight.highArc=!flight.highArc;}
    void weather(){if(phase==Phase::Hub||atGround())storm=!storm;}
    bool depart(bool home=false){
        if(moving()||paused)return false;
        if(phase==Phase::Hub&&home)phase=Phase::Inbound;
        else if(home)return false;
        else if(phase==Phase::Home)phase=Phase::Outbound;
        else if(storm||!liner.ready()||!safety.ready())return false;
        else phase=atGround()?Phase::Ascending:Phase::Descending;
        if(riding())safety.start();
        elapsed=0.;return true;
    }
    EquatorialLift::Sample dynamicSample(double t,double ratio,double slope)const{
        auto s=EquatorialLift::sample(t*liner.pace(),phase==Phase::Descending||phase==Phase::Hub,
                                      liner.mass(),liner.pace());
        if(ratio!=1.||slope!=0.){
            // ds/dt = profile velocity * rate. Include both terms of d²s/dt².
            s.accel=s.accel*ratio*ratio+s.speed*slope;
            s.speed*=ratio;
            EquatorialLift::resolve(s,liner.mass());
        }
        return s;
    }
    EquatorialLift::Sample cabin()const{
        return dynamicSample(riding()?elapsed:0.,safety.speedRatio,safety.ratioSlope);
    }
    double radius()const{
        if(ship())return flight.radius(phase==Phase::Inbound?flight.duration()-elapsed:elapsed);
        if(phase==Phase::Home)return flight.start;
        return EquatorialLift::earth+cabin().height;
    }
    double multiplier()const{
        constexpr double speeds[]={1.,60.,600.,3600.,21600.};
        return speeds[std::clamp(rate,0,4)];
    }
    // Wall seconds are bounded after a hitch. Stop fast-forward before a
    // short approach so a single frame cannot skip the whole atmosphere.
    double timeStep(double wall)const{
        if(!moving()||paused||!std::isfinite(wall)||wall<=0.)return 0.;
        const double dt=std::min(wall,.2);
        double step=dt*multiplier();
        const double left=duration()-elapsed;
        if(ship()){
            if(phase==Phase::Outbound)step=std::min(step,std::max(dt,left-3.));
            if(phase==Phase::Inbound&&elapsed<3.)step=dt;
        }else if(multiplier()>60.){
            const double h=cabin().height;
            if(h<5000.)step=std::min(step,dt*14.);
            else if(h<120000.)step=std::min(step,dt*450.);
            if(phase==Phase::Descending){
                if(h>=120000.)step=std::min(step,left-5650.);
                if(h>=5000.)step=std::min(step,left-330.);
            }else step=std::min(step,std::max(dt*30.,left-120.));
        }
        if(riding()&&(safety.solar()||safety.stopped()||safety.loops()<2))
            step=std::min(step,dt*60.);
        return step;
    }
    void advance(double dt){
        if(!moving()||paused||!std::isfinite(dt)||dt<=0.)return;
        if(riding()){
            // Simulation time continues during a mechanical hold. Only the
            // trajectory clock is slowed. Bound integration even at high warp.
            dt=std::min(dt,2.e6);
            while(dt>1.e-9){
                if(safety.trip==Trip::Stores&&safety.speedRatio==0.)return;
                const double target=safety.command(),u=safety.speedRatio;
                double step=std::min(dt,10.);
                const double delta=target-u;
                if(std::abs(delta)>1.e-10)step=std::min(step,std::abs(delta)*safety.rampSeconds);
                const double v=u+std::clamp(delta,-step/safety.rampSeconds,step/safety.rampSeconds);
                const double slope=(v-u)/step;
                const double left=duration()-elapsed;
                const bool finish=.5*(u+v)*step>=left;
                if(finish){
                    const double root=std::sqrt(std::max(0.,u*u+2.*slope*left));
                    step=2.*left/(u+root);
                }
                const auto c=dynamicSample(elapsed+step*(.5*u+.125*slope*step),u+.5*slope*step,slope);
                safety.integrate(c.height,c.watts-c.traction*c.speed,step,liner.people());
                liner.consume(step);
                voyageSeconds+=step;
                if(liner.days()<=1.e-8)safety.trip=Trip::Stores;
                if(finish)break;
                elapsed+=step*(u+.5*slope*step);
                safety.speedRatio=std::abs(v-target)<1.e-10?target:v;
                safety.ratioSlope=safety.speedRatio==target?0.:slope;
                dt-=step;
                if(elapsed>=duration())break;
            }
            if(elapsed<duration()&&dt<=1.e-9)return;
            liner.refill();safety.dock();
        }else{
            voyageSeconds+=std::min(dt,duration()-elapsed);
            if(dt<duration()-elapsed){elapsed+=dt;return;}
        }
        phase=phase==Phase::Descending?Phase::Terminal:phase==Phase::Inbound?Phase::Home:Phase::Hub;
        elapsed=0.;
    }
};
}
