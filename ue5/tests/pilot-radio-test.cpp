#include "PilotRadio.h"
#include <cstdio>

using namespace AuroraSim;

static int failures = 0;
static void check(bool passed, const char* description) {
    if (!passed) {
        std::fprintf(stderr, "%s\n", description);
        ++failures;
    }
}

int main() {
    PilotRadio radio;
    radio.update(true, false, 600., DockPhase::Docked, 1., 0.);
    radio.update(true, false, 600., DockPhase::Unlatching, 1., 0.);
    check(radio.serial == 1 && radio.report == RadioReport::Opening, "accepted departure starts the pilot report");
    for (int i = 0; i < 300; ++i)
        radio.update(true, true, 600.5, DockPhase::Unlatching, .9, -.1);
    check(radio.serial == 1 && radio.pending && radio.visible(true, 600.5), "pause retains report and reply");
    check(!radio.visible(false, 600.5) && radio.visible(true, 600.6), "camera change preserves the ongoing line");
    radio.update(false, false, 600.6, DockPhase::Unlatching, .8, -.1);
    radio.update(true, false, 600.7, DockPhase::Unlatching, .7, -.1);
    radio.update(true, false, 603., DockPhase::Unlatching, .2, -.1);
    check(!radio.pending && !radio.visible(true, 603.) && radio.serial == 1, "power restoration silently establishes a baseline");

    radio.update(true, false, 604., DockPhase::Free, 0., 0.);
    check(radio.report == RadioReport::Released && !radio.reply, "release requires the fully open latch");
    radio.update(true, false, 606.3, DockPhase::Free, 0., 0.);
    check(radio.reply && radio.replyTo == 2 && radio.causeTime == 604., "reply follows its pilot report");
    radio.update(true, false, 607., DockPhase::Capturing, .4, .2);
    radio.update(true, false, 609., DockPhase::Docked, 1., 0.);
    check(radio.report == RadioReport::Docked && !radio.reply && radio.serial == 4, "completed capture emits its own report");
    radio.update(true, false, 599., DockPhase::Docked, 1., 0.);
    check(radio.report == RadioReport::None && !radio.pending, "rewinding simulation cancels pending replies");

    radio.update(true, false, 600., DockPhase::Unlatching, .9, -.1);
    radio.update(true, false, 601., DockPhase::Free, .01, -.1);
    check(radio.report != RadioReport::Released && !radio.pending, "incomplete latch travel cannot announce separation");
    radio.clear();
    radio.update(true, false, 700., DockPhase::Docked, 1., 0.);
    radio.update(true, false, 700., DockPhase::Unlatching, 1., 0.);
    radio.update(true, false, 700., DockPhase::Relatching, 1., 0.);
    const unsigned cancelSerial = radio.serial;
    check(radio.report == RadioReport::Cancel, "cancellation before latch travel replaces the opening report");
    radio.update(true, false, 700.02, DockPhase::Docked, 1., 0.);
    radio.update(true, false, 709., DockPhase::Docked, 1., 0.);
    check(radio.serial == cancelSerial && !radio.pending, "locks that stayed closed do not emit a closure report");
    return failures != 0;
}
