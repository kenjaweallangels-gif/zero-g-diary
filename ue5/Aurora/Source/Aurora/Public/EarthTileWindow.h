#pragma once
#include <algorithm>
#include <array>
#include <cmath>

namespace AuroraSim {
// 5-degree source rasters use rRRcCC on disk. Unwrapped columns keep
// distinct atlas slots on both sides of the international date line.
struct EarthTileWindow {
    static constexpr int columns=72,firstRow=3,endRow=33,maxSide=5;
    struct Tile {int id=-1,slot=-1;double distance=0.;};
    int column=-1,row=-1,side=0;
    std::array<Tile,maxSide*maxSide> nearest{};
    static int wrap(int x,int period){return (x%period+period)%period;}
    static bool covered(double latitude){return latitude<=75.&&latitude>-75.;}
    bool centre(double latitude,double longitude,int width){
        if(!covered(latitude)||!std::isfinite(longitude)||width<1||width>maxSide)return false;
        const double x=std::fmod(std::fmod(longitude+180.,360.)+360.,360.)/5.;
        const double y=(90.-latitude)/5.;
        const int left=wrap(static_cast<int>(std::floor(x-width*.5+.5)),columns);
        const int top=std::clamp(static_cast<int>(std::floor(y-width*.5+.5)),firstRow,endRow-width);
        if(left==column&&top==row&&width==side)return false;
        column=left;row=top;side=width;
        const double unwrapped=x<left?x+columns:x;
        int count=0;
        for(int r=row;r<row+side;++r)for(int c=column;c<column+side;++c){
            nearest[count++]={r*100+wrap(c,columns),(r%side)*side+c%side,
                std::abs(unwrapped-(c+.5))+std::abs(y-(r+.5))};
        }
        std::sort(nearest.begin(),nearest.begin()+count,[](const Tile& a,const Tile& b){
            return a.distance==b.distance?a.id<b.id:a.distance<b.distance;
        });
        return true;
    }
};
}
