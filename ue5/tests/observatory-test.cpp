#include "ObservatoryCore.h"
#include "../reference/GondolaResourcesReference.h"
#include <iostream>
#include <cstdlib>
using namespace AuroraSim;
int main(){
    int failures=0;auto check=[&](bool ok,const char* text){if(!ok){++failures;std::cerr<<"FAIL "<<text<<'\n';}};
    Observatory o;const auto totalAir=[&](){return o.airLostKg+o.airbankKg+o.pressureKPa*1000*o.ChamberM3/(o.GasR*o.TemperatureK);};const double air=totalAir();
    check(o.canBoard(),"parked pressurized bridge admits crew");
    Observatory lens;
    const Vec3 earth{6781.,0.,0.},moon{380000.,0.,0.};
    lens.measureRange({1.,0.,0.},earth,moon);
    const double nadirFocus=3600000./(410000.-60.);
    check(std::abs(lens.opticalRangeKm-410.)<1.e-9&&std::abs(lens.focusMm.target-nadirFocus)<1.e-9,
        "the near terrestrial surface sets the focal plane in front of a more distant Moon");
    lens.step(.05);
    check(lens.focusMm.position>0.&&lens.focusMm.position<nadirFocus,"the focal carriage approaches its commanded position with finite acceleration");
    lens.autoFocus=false;lens.focusMm.command(21.);
    lens.measureRange({1.,0.,0.},{0.,6781.,0.},moon);
    check(std::abs(lens.opticalRangeKm-(380000.-1737.4))<1.e-6&&lens.focusMm.target==21.,
        "changing optical range leaves a manually set focus in place");
    lens.engageAutoFocus();
    check(lens.focusMm.target>0.&&lens.focusMm.target<.01,"autofocus reacquires the lunar surface");
    lens.measureRange({-1.,0.,0.},earth,moon);
    check(std::isinf(lens.opticalRangeKm)&&lens.focusMm.target==0.,"a ray into open space returns the carriage to infinity focus");
    lens.focusMm.position=20.;lens.mirrorXArcsec.position=60.;lens.mirrorYArcsec.position=-90.;
    check(std::abs(lens.geometricBlurRadians()/Observatory::ArcsecRad-std::hypot(6.87549354,8.65332306))<1.e-6,
        "the detector combines the geometric defocus cone and secondary collimation widths at infinity");
    Observatory gate;
    gate.pressureKPa=100.79;check(!gate.canBoard(),"pressure mismatch inhibits passage");gate.pressureKPa=101.3;
    gate.bridge.position=.999;check(!gate.canBoard(),"unlatched bridge inhibits passage");gate.bridge.position=1.;
    gate.el.velocity=2.e-6;check(!gate.canBoard(),"moving mount inhibits passage");gate.el.velocity=0.;
    gate.hatch.velocity=-.01;check(!gate.canBoard(),"moving hatch inhibits passage");
    check(!o.requestObserve()&&!o.command(.5,.5),"unseated and docked mount interlocks");o.seated=true;check(o.requestObserve(),"seated preparation");
    o.step(60);check(!o.canBoard()&&o.phase==Observatory::Phase::Observing&&o.hatch.position<1e-5&&o.bridge.position<1e-5,"pressure and bridge sequence before mount release");check(std::abs(totalAir()-air)<1e-9,"evacuated air conserved in finite bank");
    check(!o.command(4,.5)&&!o.command(0,2),"reject inaccessible pointing target");check(o.command(.8,.4),"command bounded pointing");
    for(int i=0;i<3000;++i){o.step(.01);check(std::abs(o.az.velocity)<=o.az.maxSpeed+1e-9&&std::abs(o.el.velocity)<=o.el.maxSpeed+1e-9,"servo rate limits");}
    check(std::abs(o.az.position-.8)<.001&&std::abs(o.el.position-.4)<.001,"servo settles without teleporting");o.ocular=true;o.step(20);check(o.clearOptics(),"main aperture opens after preparation");
    auto fine=o;
    fine.manualPoint(1,1,.003,false);fine.step(1.);
    const double fineRate=.003*.75*Pi/180.;
    check(std::abs(fine.az.velocity+fineRate)<1.e-10&&std::abs(fine.el.velocity-fineRate)<1.e-10,
        "right/up manual input tracks in the issued directions at the magnified angular rate");
    fine.manualPoint(1,0,.003,true);fine.step(5.);
    check(std::abs(fine.az.velocity+fine.az.maxSpeed)<1.e-9,"shift selects the full manual drive speed even at high magnification");
    fine.manualPoint(0,0,.003,false);fine.step(4.);
    check(fine.az.velocity==0.&&fine.el.velocity==0.,"releasing the manual inputs arrests both axes");
    fine.manualPoint(1,0,60.,false);fine.step(150.);
    check(fine.az.position>fine.az.min&&fine.az.position<fine.az.min+.003&&std::abs(fine.az.velocity)<1.e-7,
        "held manual input brakes inside the service-loop stop");
    check(fine.command(.5,.3)&&!fine.manualSlew,"target selection leaves manual rate control");
    auto braking=o;
    braking.command(1.5,0.);braking.step(2.);
    const double speed=braking.az.velocity,start=braking.az.position;
    check(speed>0.&&braking.emergencyStop()&&!braking.command(0.,0.),"emergency stop inhibits pointing during braking");
    braking.step(.1);
    check(braking.az.velocity>0.&&braking.az.velocity<speed&&braking.az.position>start,"moving mount brakes without jumping");
    braking.step(5.);
    const double expectedStop=start+.5*speed*speed/braking.az.maxAcceleration;
    check(braking.phase==Observatory::Phase::Stopped&&std::abs(braking.az.position-expectedStop)<1.e-8&&
        braking.az.velocity==0.&&braking.el.velocity==0.&&!braking.canBoard(),"both axes stop at their actual braking distances with the bridge sealed");
    check(braking.requestObserve()&&braking.command(.7,.3),"crew resumes pointing after a full stop");
    braking.requestDock();check(braking.emergencyStop(),"crew can also stop a parking movement");
    braking.step(.1);braking.requestDock();braking.step(180.);
    check(braking.canBoard(),"park from a stopped mount returns through the full docking sequence");
    auto parking=o;parking.requestDock();parking.step(.05);
    check(parking.shutter.position>.001&&parking.shutter.position<1.&&parking.cover.position==0.,
        "return from a live view closes the detector shutter before the main cover moves");
    auto nearSun=o;nearSun.az.position=nearSun.az.target=0.;nearSun.el.position=nearSun.el.target=0.;
    const double separation=8.*Pi/180.;
    nearSun.sunInMount={-std::sin(separation),0.,-std::cos(separation)};
    nearSun.tracking=true;nearSun.step(.01);
    check(!nearSun.sunGuard&&nearSun.clearOptics(),"settled tracking at eight degrees from the Sun keeps the detector open");
    nearSun.tracking=false;nearSun.command(.4,0.);nearSun.step(.05);
    check(nearSun.sunGuard&&!nearSun.clearOptics()&&nearSun.az.position==0.&&nearSun.az.target==.4,
        "manual slew near the Sun waits for cover closure and retains its destination");
    nearSun.step(25.);
    check(std::abs(nearSun.az.position-.4)<.001,"slew resumes after the cover is shut");
    o.sunGuard=true;check(!o.clearOptics(),"solar guard blocks unfiltered image");o.step(20);check(o.cover.position>.999&&o.shutter.position<.001,"solar guard closes mechanical cover and shutter");
    o.selectFilter(true,false);o.step(.05);
    check(!o.clearOptics()&&o.detectorGain()==0.&&o.solarStop.position<.01,"solar channel stays dark until the wheel aligns and the subaperture opens");
    o.step(20);check(o.clearOptics()&&o.apertureM()==.5&&std::abs(o.detectorGain()-.82)<1.e-9,"solar optical density and subaperture area are compensated at recommended exposure");
    o.exposureEV=0.;check(std::abs(o.detectorGain()-1.e-5/144.)<1.e-15,"uncompensated solar detector collects only the filtered half-metre aperture flux");
    o.sunGuard=false;o.selectFilter(false,true);o.step(35);
    check(o.clearOptics()&&o.solarStop.position==0.&&std::abs(o.detectorGain()-.082)<1.e-10,"neutral wheel detent restores the 6 m aperture with 8.2 percent throughput");
    o.exposureEV+=1.;check(std::abs(o.detectorGain()-.164)<1.e-10,"one exposure stop doubles scene-linear response");
    o.requestDock();o.step(100);check(o.canBoard()&&o.phase==Observatory::Phase::Docked&&o.hatch.position>.999&&o.pressureKPa>101.299,"park, reconnect, repressurize and reopen");check(std::abs(totalAir()-air)<1e-8,"complete pressure cycle conserves air");check(o.compressorWh>0&&o.airLostKg>0,"compressor work and residual vent loss accounted");
    for(auto requested:{Observatory::Phase::Closing,Observatory::Phase::Evacuating,Observatory::Phase::Releasing,Observatory::Phase::Retracting}){
        Observatory returning;returning.seated=true;returning.requestObserve();
        for(int i=0;i<6000&&returning.phase!=requested;++i)returning.step(.01);
        check(returning.phase==requested,"requested interruption phase reached");
        returning.step(.2);returning.requestDock();
        bool sealed=true,captured=false;
        for(int i=0;i<12000&&!returning.canBoard();++i){
            returning.step(.01);
            if(returning.bridge.position<.999)sealed&=returning.hatch.position==0.&&returning.pressureKPa<.5;
            if(returning.phase==Observatory::Phase::Capturing){
                captured=true;sealed&=returning.pressureKPa==0.&&returning.bridge.position==1.;
            }
        }
        const double mass=returning.airLostKg+returning.airbankKg+returning.pressureKPa*1000*returning.ChamberM3/(returning.GasR*returning.TemperatureK);
        check(sealed&&returning.canBoard()&&std::abs(mass-air)<1e-9,"return throughout undocking preserves both pressure boundaries and gas inventory");
        check((requested==Observatory::Phase::Retracting)==captured,"only a released coupling needs to be captured again");
        if(requested==Observatory::Phase::Releasing)check(returning.airLostKg==0.,"cancelled release returns residual gas without venting");
    }
    Observatory coupling;coupling.seated=true;coupling.requestObserve();
    for(int i=0;i<6000&&coupling.phase!=Observatory::Phase::Releasing;++i)coupling.step(.01);
    coupling.step(1.45);
    check(coupling.phase==Observatory::Phase::Releasing&&coupling.bridge.position==1.&&coupling.pressureKPa>.09,
        "release hardware holds the evacuated sleeve and residual air during its measured dwell");
    coupling.step(.06);check(coupling.phase==Observatory::Phase::Retracting&&coupling.airLostKg>0.,"only completed release vents the residual gas");
    Observatory occupied;occupied.crewPresent=true;
    check(occupied.requestObserve(),"a free observer in the cabin may seal the passage without occupying the chair");
    occupied.step(60);
    check(occupied.phase==Observatory::Phase::Observing&&occupied.command(.1,.1)&&occupied.oxygenKg<.12,
        "the sealed detached mount accepts a target from the free crew while consuming oxygen");
    check(!occupied.ocular&&occupied.clearOptics(),"the physical instrument has an open light path before anyone uses the eyepiece");
    occupied.shutterRequested=false;occupied.step(.1);
    check(!occupied.clearOptics()&&occupied.shutter.position>0.&&occupied.shutter.position<1.,
        "closing the detector cuts the image while the real shutter is travelling");
    occupied.step(6.);occupied.ocular=true;occupied.step(1.);
    check(occupied.shutter.position==0.&&!occupied.clearOptics(),"entering the eyepiece leaves a commanded closure in force");
    occupied.shutterRequested=true;occupied.step(20);
    check(occupied.clearOptics()&&occupied.detectorGain()>0.&&std::abs(occupied.az.position-.1)<1.e-6,
        "a standing observer receives the live image after the mount acquires the chosen direction");
    occupied.manualPoint(1,0,.5,false);occupied.step(1.);
    check(occupied.az.velocity<0.,"standing arrow input moves the detached mount at the ocular rate");
    occupied.manualPoint(0,0,.5,false);
    auto attached=occupied;attached.bridge.position=.05;
    check(!attached.command(.1,.1),"even with both hatches closed a partly extended bridge inhibits a new target");
    occupied.crewPresent=false;occupied.step(20);
    check(!occupied.clearOptics()&&occupied.shutter.position<.001,"the detector closes after the last observer leaves");
    Observatory empty;empty.phase=Observatory::Phase::Pressurizing;empty.hatch.position=empty.hatch.target=0;empty.pressureKPa=0;empty.airbankKg=0;empty.step(100);check(empty.phase==Observatory::Phase::Pressurizing&&empty.pressureKPa==0&&empty.hatch.position==0,"empty finite bank cannot repressurize or open hatches");
    Observatory cabin;int row=0;
    const auto reference=[&](int seconds){
        for(int i=0;i<60*seconds;++i)cabin.step(1./60);
        const auto& l=cabin.cabinLights;
        const double actual[]={cabin.backupWh,cabin.electricalWh,cabin.consumptionW,cabin.oxygenKg,cabin.co2CapacityKg,
            cabin.sessionSeconds,l.energyJ,l.powerW,l.selector.position,double(l.contact),l.handWorkJ};
        for(int i=0;i<11;++i)if(std::abs(actual[i]-GondolaReference[row][i])>2e-7){
            std::cerr<<"gondola row "<<row<<" field "<<i<<" expected "<<GondolaReference[row][i]<<" actual "<<actual[i]<<'\n';
            check(false,"issued two-fixture cabin, power and occupied resource ledger");
        }
        ++row;
    };
    reference(10);cabin.seated=true;reference(10);
    cabin.setPower(false,true);reference(20);cabin.cabinLights.command();reference(2);cabin.cabinLights.command();reference(3);
    cabin.setPower(false,false);reference(5);cabin.setPower(true,false);reference(12);
    cabin.seated=false;cabin.cabinLights.command();reference(2);
    Observatory low;low.seated=true;low.setPower(false,true);low.backupWh=.00023;low.step(.1);
    check(!low.powered()&&low.backupWh==0.&&std::abs(low.electricalWh-.00023)<1e-10&&low.cabinLights.powerW==0.,
        "last fractional battery step meters only the energy physically in the cell");
    Observatory emergency;emergency.seated=true;emergency.requestObserve();emergency.step(60);
    emergency.command(.04,.02);emergency.step(8);
    emergency.setPower(false,false);emergency.step(10);
    const double parkedAz=emergency.az.position,energy=emergency.electricalWh,oxygen=emergency.oxygenKg;
    emergency.step(10);
    check(emergency.phase==Observatory::Phase::Parking&&emergency.az.position==parkedAz&&parkedAz>.035&&
        emergency.electricalWh==energy&&emergency.oxygenKg<oxygen,"unpowered seated gondola holds inert axis and consumes finite air");
    emergency.cranking=true;emergency.step(180);
    check(emergency.phase==Observatory::Phase::Docked&&std::abs(emergency.az.position)<1e-5&&emergency.electricalWh==energy&&
        emergency.manualWorkJ>1000.&&emergency.manualWorkJ+emergency.manualJ<=18000.+1.e-7,
        "sustained manual effort parks and reconnects the isolated cabin within the human energy budget");
    check(o.motorWorkJ>0.&&o.brakeHeatJ>0.&&o.electricalWh>=o.compressorWh+o.motorWorkJ/(.7*3600.),
        "compression and measured drive work draw from the cabin electrical supply");
    if(failures)return EXIT_FAILURE;
    std::cout<<"PASS observatory motion limits, pressure sequence, finite air bank, optics interlocks\n";
}
