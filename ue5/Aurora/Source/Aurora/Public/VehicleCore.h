#pragma once
#include "StationCoast.h"
#include <array>
#include <optional>

// Native port of OrbitalVehicle.js / RcsBank.js / PilotRcsLayout.js.
// The authored prototype hardware is not a measured real spacecraft.
namespace AuroraSim {
struct Quaternion {double x=0,y=0,z=0,w=1;};
inline Vec3 cross(Vec3 a,Vec3 b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
inline Vec3 unit(Vec3 a){return mul(a,1/std::max(length(a),1e-15));}
inline Quaternion normalized(Quaternion q){const double d=std::sqrt(q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w);return {q.x/d,q.y/d,q.z/d,q.w/d};}
inline Quaternion conjugate(Quaternion q){return {-q.x,-q.y,-q.z,q.w};}
inline Quaternion product(Quaternion a,Quaternion b){
    const Vec3 av{a.x,a.y,a.z},bv{b.x,b.y,b.z};
    const auto v=add(add(mul(bv,a.w),mul(av,b.w)),cross(av,bv));
    return {v.x,v.y,v.z,a.w*b.w-dot(av,bv)};
}
inline Vec3 rotationVector(Quaternion q){
    const Vec3 axis{q.x,q.y,q.z};
    const double s=length(axis);
    const double scale=s>1e-12?2*std::atan2(s,std::abs(q.w))/s:2.;
    return mul(axis,q.w<0?-scale:scale);
}
inline Vec3 rotate(Quaternion q,Vec3 p){const Vec3 v{q.x,q.y,q.z};const auto t=mul(cross(v,p),2);return add(p,add(mul(t,q.w),cross(v,t)));}
inline Quaternion fromBasis(Vec3 x,Vec3 y,Vec3 z){
    Quaternion q;const double trace=x.x+y.y+z.z;
    if(trace>0){const double s=2*std::sqrt(trace+1);q={(y.z-z.y)/s,(z.x-x.z)/s,(x.y-y.x)/s,.25*s};}
    else if(x.x>y.y&&x.x>z.z){const double s=2*std::sqrt(1+x.x-y.y-z.z);q={.25*s,(y.x+x.y)/s,(z.x+x.z)/s,(y.z-z.y)/s};}
    else if(y.y>z.z){const double s=2*std::sqrt(1+y.y-x.x-z.z);q={(y.x+x.y)/s,.25*s,(z.y+y.z)/s,(z.x-x.z)/s};}
    else{const double s=2*std::sqrt(1+z.z-x.x-y.y);q={(z.x+x.z)/s,(z.y+y.z)/s,.25*s,(x.y-y.x)/s};}
    return normalized(q);
}
struct RcsBank {
    static constexpr double JetThrustN=100.;
    std::array<std::array<double,6>,24> columns{};
    std::array<double,24> norms{},levels{};
    std::array<double,6> residual{};
    Vec3 force{},torque{};double massFlow=0,totalThrust=0;
    RcsBank(){int j=0;for(int axis=0;axis<3;++axis)for(int sign:{-1,1})for(int a:{-1,1})for(int b:{-1,1}){
        const int k=(axis+1)%3,l=(axis+2)%3;double p[3]={},f[3]={};
        p[k]=a*(axis==2?1.3:k==2?.45:1.8);p[l]=b*(axis==2?1.3:l==2?.45:1.8);f[axis]=sign*JetThrustN;
        const auto t=mul(cross({p[0],p[1],p[2]},{f[0],f[1],f[2]}),.5);
        columns[j]={f[0],f[1],f[2],t.x,t.y,t.z};for(double v:columns[j])norms[j]+=v*v;++j;
    }}
    void solve(Vec3 requestedForce,Vec3 requestedTorque){
        levels.fill(0);force={};torque={};massFlow=totalThrust=0;
        residual={requestedForce.x,requestedForce.y,requestedForce.z,requestedTorque.x/2,requestedTorque.y/2,requestedTorque.z/2};
        bool nonzero=false;for(double r:residual)nonzero|=r!=0;if(!nonzero)return;
        for(int pass=0;pass<24;++pass)for(int index=0;index<24;++index){const int j=pass%2?23-index:index;double d=0;for(int k=0;k<6;++k)d+=columns[j][k]*residual[k];const double old=levels[j],next=std::clamp(old+d/norms[j],0.,1.),delta=next-old;levels[j]=next;for(int k=0;k<6;++k)residual[k]-=columns[j][k]*delta;}
        for(int j=0;j<24;++j){const auto& c=columns[j];const double u=levels[j];force=add(force,{u*c[0],u*c[1],u*c[2]});torque=add(torque,{u*c[3]*2,u*c[4]*2,u*c[5]*2});totalThrust+=u*JetThrustN;}
        massFlow=totalThrust/(240*9.80665);
    }
};
struct RigidVehicle {
    State state;
    Quaternion attitude;
    Vec3 omega{},rotationCommand{};
    static constexpr double MainIspS=320.;
    static constexpr double MainThrustN=20000.;
    double fuelKg=1800,dryMassKg=7000,mainThrottle=0;
    bool dampRotation=true;
    std::optional<Quaternion> heldAttitude;
    double mainForceN=0, massFlowKgS=0;
    RcsBank rcs;
    void step(double dt,Vec3 forceEciNewton,Vec3 externalForce={},Vec3 externalTorque={},double start=0.,const GravityField* field=nullptr){
        while(dt>1e-10){
            const auto q=normalized(attitude);const Vec3 localForce=rotate(conjugate(q),forceEciNewton);
            Vec3 requestedTorque=mul(rotationCommand,800);
            if(dampRotation&&length(rotationCommand)<1e-10){
                const auto pointing=heldAttitude?rotationVector(product(conjugate(q),*heldAttitude)):Vec3{};
                const auto demand=sub(mul(pointing,.04),mul(omega,.4));
                requestedTorque={std::clamp(demand.x*15000.,-800.,800.),
                    std::clamp(demand.y*15000.,-800.,800.),std::clamp(demand.z*9000.,-800.,800.)};
            }
            rcs.solve(fuelKg>0?localForce:Vec3{},fuelKg>0?requestedTorque:Vec3{});
            const double main=fuelKg>0?MainThrustN*std::clamp(mainThrottle,0.,1.):0;
            const Vec3 forceBody=add(rcs.force,{0,0,-main});const double flow=rcs.massFlow+main/(MainIspS*9.80665);
            mainForceN=main;
            massFlowKgS=flow;
            const Vec3 torque=add(rcs.torque,externalTorque);
            double h=std::min(dt,.05);if(flow>0)h=std::min(h,fuelKg/flow);
            if(h<1e-12){fuelKg=0;continue;}
            std::array<double,14> y{state.r.x,state.r.y,state.r.z,state.v.x,state.v.y,state.v.z,attitude.x,attitude.y,attitude.z,attitude.w,omega.x,omega.y,omega.z,fuelKg},temp{},k[4]{};
            auto derivative=[&](const std::array<double,14>& a,std::array<double,14>& out,double epoch){
                const auto rotation=normalized({a[6],a[7],a[8],a[9]});const Vec3 acc=add(gravityAt(field,epoch,{a[0],a[1],a[2]}),mul(add(rotate(rotation,forceBody),externalForce),.001/(dryMassKg+std::max(0.,a[13]))));
                out[0]=a[3];out[1]=a[4];out[2]=a[5];out[3]=acc.x;out[4]=acc.y;out[5]=acc.z;
                const double x=a[6],qy=a[7],z=a[8],w=a[9],wx=a[10],wy=a[11],wz=a[12];
                out[6]=.5*(w*wx+qy*wz-z*wy);out[7]=.5*(w*wy+z*wx-x*wz);out[8]=.5*(w*wz+x*wy-qy*wx);out[9]=-.5*(x*wx+qy*wy+z*wz);
                out[10]=(torque.x+6000*wy*wz)/15000;out[11]=(torque.y-6000*wz*wx)/15000;out[12]=torque.z/9000;out[13]=-flow;
            };
            derivative(y,k[0],start);for(int i=0;i<14;++i)temp[i]=y[i]+h*.5*k[0][i];derivative(temp,k[1],start+h*.5);for(int i=0;i<14;++i)temp[i]=y[i]+h*.5*k[1][i];derivative(temp,k[2],start+h*.5);for(int i=0;i<14;++i)temp[i]=y[i]+h*k[2][i];derivative(temp,k[3],start+h);for(int i=0;i<14;++i)y[i]+=h/6*(k[0][i]+2*k[1][i]+2*k[2][i]+k[3][i]);
            state={{y[0],y[1],y[2]},{y[3],y[4],y[5]}};attitude=normalized({y[6],y[7],y[8],y[9]});omega={y[10],y[11],y[12]};fuelKg=std::max(0.,y[13]);if(fuelKg<1e-10)fuelKg=0;dt-=h;start+=h;
        }
    }
};
}
