#pragma once
#include <cmath>

namespace AuroraSim {

enum class DockPhase { Docked, Unlatching, Relatching, Free, Capturing };
enum class RadioReport { None, Opening, Cancel, Released, Closed, Docked };

struct PilotRadio {
    bool primed=false, sawOpenLatch=false, reply=false, pending=false;
    DockPhase previous=DockPhase::Docked;
    RadioReport report=RadioReport::None;
    double lastTime=0., start=0., until=0., causeTime=0.;
    unsigned serial=0, replyTo=0;

    // Durations include the restored PilotDialogue reading time and the
    // original voice clip's 120 ms tail, whichever lasts longer.
    double duration() const {
        switch(report){
        case RadioReport::Opening: return reply?2.8:2.4;
        case RadioReport::Cancel: return reply?3.:3.0573242630385487;
        case RadioReport::Released: return reply?3.:1.8;
        case RadioReport::Closed: return reply?2.4:3.010884353741497;
        case RadioReport::Docked: return reply?2.4:2.8599546485260774;
        default: return 0.;
        }
    }

    const char* assetName() const {
        switch(report){
        case RadioReport::Opening: return reply?"opening_ack":"opening";
        case RadioReport::Cancel: return reply?"cancel_ack":"cancel";
        case RadioReport::Released: return reply?"released_ack":"released";
        case RadioReport::Closed: return reply?"closed_ack":"closed";
        case RadioReport::Docked: return reply?"docked_ack":"docked";
        default: return "";
        }
    }

    void clear(){
        primed=false;
        pending=false;
        report=RadioReport::None;
        reply=false;
        replyTo=0;
    }

    void update(bool ownedAndPowered,bool paused,double now,DockPhase phase,double position,double velocity){
        if(!ownedAndPowered||!std::isfinite(now)||!std::isfinite(position)||position<0.||position>1.||!std::isfinite(velocity)){
            clear();
            return;
        }
        if(!primed||now<lastTime){
            clear();
            primed=true;
            lastTime=now;
            previous=phase;
            sawOpenLatch=position<1.;
            return;
        }
        if(paused)return;
        RadioReport next=RadioReport::None;
        if(previous==DockPhase::Docked&&phase==DockPhase::Unlatching)next=RadioReport::Opening;
        else if(previous==DockPhase::Unlatching&&phase==DockPhase::Relatching)next=RadioReport::Cancel;
        else if(previous==DockPhase::Unlatching&&phase==DockPhase::Free&&position==0.&&velocity==0.)
            next=RadioReport::Released;
        else if(sawOpenLatch&&phase==DockPhase::Docked&&position==1.&&velocity==0.){
            if(previous==DockPhase::Capturing)next=RadioReport::Docked;
            if(previous==DockPhase::Relatching)next=RadioReport::Closed;
        }
        if(next!=RadioReport::None){
            report=next;
            pending=true;
            reply=false;
            replyTo=0;
            causeTime=start=now;
            until=start+duration();
            ++serial;
        }else if(phase!=previous){
            pending=false;
        }else if(pending&&now>=until+.45){
            pending=false;
            reply=true;
            replyTo=serial;
            ++serial;
            start=now;
            until=start+duration();
        }
        if(position<1.)sawOpenLatch=true;
        else if(phase==DockPhase::Docked)sawOpenLatch=false;
        previous=phase;
        lastTime=now;
    }
    bool visible(bool cockpit,double now)const{
        return cockpit&&report!=RadioReport::None&&now>=start&&now<until;
    }
};

}
