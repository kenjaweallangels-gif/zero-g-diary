#pragma once
#include "EquatorialLift.h"
#include <array>

namespace AuroraSim {
// Local cabin coordinates in centimetres, +X towards the flight deck.
// The view, proximity tests, and generated hardware share these mounts.
struct EquatorWalk {
    enum class Job { Stop,Profile,Drive,Hatch,Lights,Shield,PumpA,PumpB,Filter,Seat,Berth,Departure,Power };
    struct Mount {
        Job job;
        Vec3 at;
        int number=0;
        double radius=13.;
    };
    static constexpr int equipment=15,count=equipment+EquatorialLift::seats+8;
    static constexpr double reach=158.,bodyRadius=17.;
    Vec3 eye{-138.,0.,6.},velocity{},before{};
    int resting=-1;
    static double row(int j){return -453.-134.*j-(j>=5?140.:0.);}
    static Mount mount(int k){
        switch(k){
        case 0:return {Job::Stop,{-8.,0.,-27.},0,12.};
        case 1:return {Job::Profile,{28.,-72.,-39.},0,21.};
        case 2:return {Job::Drive,{27.,-20.,-40.}};
        case 3:return {Job::Hatch,{27.,20.,-40.}};
        case 4:return {Job::Lights,{-348.,-76.,-12.}};
        case 5:return {Job::Shield,{-1158.,-76.,-12.}};
        case 6:return {Job::Shield,{-1931.,76.,-12.}};
        case 7:return {Job::PumpA,{-2163.,-65.,-18.}};
        case 8:return {Job::PumpB,{-2163.,65.,-18.}};
        case 9:return {Job::Filter,{-2653.,0.,-19.},0,18.};
        case 10:return {Job::Stop,{-1968.,-74.,-12.}};
        case 11:return {Job::Lights,{-2226.,51.,-38.}};
        case 12:return {Job::Departure,{28.,72.,-39.},0,21.};
        case 13:return {Job::Stop,{-1122.,76.,-12.}};
        case 14:return {Job::Power,{-2050.,70.,-7.}};
        default: break;
        }
        if(k<equipment+EquatorialLift::seats){
            const int j=k-equipment;
            return {Job::Seat,{row(j/2)+23.,j%2?53.:-53.,-68.},j+1,19.};
        }
        const int j=k-equipment-EquatorialLift::seats;
        return {Job::Berth,{-2340.-(j/4)*216.,j%2?75.:-75.,j%4>=2?0.:-93.},j+1,26.};
    }
    static int section(double x){return x>-330.?1:x>-1140.?2:x>-1950.?3:x>-2220.?4:5;}
    static bool shelter(double x){return x<=-1160.&&x>=-1930.;}
    // Bounds are conservative for the body, but the interaction ray may pass
    // above a seat. Rounded corners are approximated by a swept disc.
    struct Block { double x0,x1,y0,y1,top; };
    template<class Predicate> static bool hit(Predicate overlap){
        for(int i=0;i<3;++i){
            const double x=-330.-810.*i;
            if(overlap(Block{x-16.,x+16.,46.,180.,96.})||overlap(Block{x-16.,x+16.,-180.,-46.,96.}))return true;
        }
        if(overlap(Block{-70.,128.,-170.,170.,-11.}))return true;
        for(int sign:{-1,1}){
            const auto body=[&](double a,double b,double c,double d,double top){
                return overlap(Block{a,b,sign>0?c:-d,sign>0?d:-c,top});
            };
            if(body(-132.,-40.,31.,118.,6.)||body(-277.,-173.,57.,145.,6.)||
               body(-1940.,-302.,119.,180.,96.)||body(-2111.,-1979.,72.,177.,96.)||
               body(-2225.,-2110.,62.,177.,96.)||body(-2690.,-2220.,54.,180.,96.))return true;
            for(int j=0;j<10;++j)if(body(row(j)-30.,row(j)+64.,41.,126.,5.))return true;
        }
        return false;
    }
    static bool clear(Vec3 p){
        if(p.x< -2620.||p.x> -88.||std::abs(p.y)>102.||p.z< -75.||p.z>35.)return false;
        return !hit([&](Block b){
            const auto dx=p.x-std::clamp(p.x,b.x0,b.x1),dy=p.y-std::clamp(p.y,b.y0,b.y1);
            return dx*dx+dy*dy<bodyRadius*bodyRadius;
        });
    }
    static bool sight(Vec3 from,Vec3 to){
        const auto d=sub(to,from);
        return !hit([&](Block b){
            double lo=0.,hi=.985;
            const auto axis=[&](double v,double delta,double low,double high){
                if(std::abs(delta)<1.e-10)return v>=low&&v<=high;
                double start=(low-v)/delta,end=(high-v)/delta;
                if(start>end)std::swap(start,end);
                lo=std::max(lo,start);hi=std::min(hi,end);
                return hi>=lo;
            };
            return axis(from.x,d.x,b.x0,b.x1)&&axis(from.y,d.y,b.y0,b.y1)&&axis(from.z,d.z,-160.,b.top);
        });
    }
    int aim(Vec3 direction)const{
        if(resting>=0)return resting;
        double best=1.e9;
        int result=-1;
        for(int k=0;k<count;++k){
            const auto m=mount(k);
            const auto d=sub(m.at,eye);
            const double dist=length(d),t=dot(d,direction);
            if(t<=0.||dist>reach)continue;
            const double miss=length(sub(d,mul(direction,t)));
            if(miss>m.radius||miss/t>.44||miss/t>=best)continue;
            // Aim at the aisle-facing edge of a seat, not through its back.
            Vec3 edge=m.at;
            if(m.job==Job::Seat)edge.y=std::copysign(39.,edge.y);
            if(m.job==Job::Berth)edge.y=std::copysign(52.,edge.y);
            if(m.job==Job::PumpA||m.job==Job::PumpB)edge.y=std::copysign(60.,edge.y);
            if(m.job==Job::Profile||m.job==Job::Departure)edge.y=std::copysign(47.,edge.y);
            if(m.job==Job::Profile||m.job==Job::Departure||m.job==Job::Stop||
               m.job==Job::Drive||m.job==Job::Hatch){
                if(m.at.x> -100.)edge.z=1.;
            }
            if(!sight(eye,edge))continue;
            best=miss/t;result=k;
        }
        return result;
    }
    void place(Vec3 p){eye=p;velocity={};resting=-1;}
    void step(double dt,Vec3 axes,double yaw,double weight,bool grip){
        if(resting>=0||!std::isfinite(dt)||dt<=0.)return;
        dt=std::min(.15,dt);
        if(grip){velocity={};return;}
        const double a=yaw*Pi/180.,c=std::cos(a),s=std::sin(a);
        const bool floating=std::abs(weight)<.35;
        const double speed=floating?110.:154.;
        auto target=mul(Vec3{axes.x*c-axes.y*s,axes.x*s+axes.y*c,axes.z},speed/std::max(1.,length(axes)));
        if(!floating&&axes.z==0.)target.z=std::clamp(-eye.z*5.,-90.,90.);
        const auto adjust=[&](double now,double wanted){
            if(floating&&wanted==0.)return now*std::exp(-.45*dt);
            return now+std::clamp(wanted-now,-dt*450.,dt*450.);
        };
        velocity={adjust(velocity.x,target.x),adjust(velocity.y,target.y),adjust(velocity.z,target.z)};
        const int n=std::max(1,int(std::ceil(dt*length(velocity)/3.)));
        for(int i=0;i<n;++i){
            auto slide=[&](double Vec3::*component){
                if(velocity.*component==0.)return;
                Vec3 p=eye;
                p.*component+=velocity.*component*(dt/n);
                if(clear(p))eye=p;
                else velocity.*component=0.;
            };
            slide(&Vec3::x);slide(&Vec3::y);slide(&Vec3::z);
        }
    }
    // Commands are re-picked at activation so a stale prompt cannot operate a remote device.
    bool use(Vec3 direction,LiftMission& m){
        if(!m.parked()&&!m.riding())return false;
        const int k=aim(direction);
        if(k<0)return false;
        const auto item=mount(k);
        if(resting>=0){place(before);return true;}
        switch(item.job){
        case Job::Seat:case Job::Berth:
            before=eye;resting=k;velocity={};
            eye=item.job==Job::Seat?Vec3{item.at.x,item.at.y>0.?84.:-84.,-20.}:
                Vec3{item.at.x-45.,item.at.y>0.?106.:-106.,item.at.z+17.};
            return true;
        case Job::PumpA:m.action('a');break;
        case Job::PumpB:m.action('b');break;
        case Job::Shield:m.action('S');break;
        case Job::Lights:m.configure('L');break;
        case Job::Power:m.action('Q');break;
        case Job::Filter:
            if(m.liner.used[1-m.liner.bank]>=m.liner.bankDays)return false;
            m.configure('V');break;
        case Job::Stop:
            if(!m.riding())return false;
            if(m.safety.stopped())return m.safety.reset();
            m.action('X');break;
        case Job::Departure:return m.depart();
        default:
            if(!m.parked())return false;
            m.configure(item.job==Job::Profile?'N':item.job==Job::Hatch?'H':'D');
        }
        return true;
    }
};
}
