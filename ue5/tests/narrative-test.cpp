#include "NarrativeCore.h"

#include <cmath>
#include <cstdlib>
#include <iostream>
#include <limits>
#include <string>

namespace {

int gChecks = 0;

void expect(bool condition, const char* message) {
    ++gChecks;
    if (!condition) {
        std::cerr << "FAIL: " << message << '\n';
        std::exit(1);
    }
}

void expectNear(double actual, double expected, double tolerance, const char* message) {
    ++gChecks;
    if (!std::isfinite(actual) || std::fabs(actual - expected) > tolerance) {
        std::cerr << "FAIL: " << message << " (actual=" << actual
                  << ", expected=" << expected << ")\n";
        std::exit(1);
    }
}

void testRadioSpectrum() {
    AuroraSim::RadioSpectrumDeck deck;
    deck.activeSignals.push_back(AuroraSim::RadioSignalSource{"channel_14", 104.5, 0.8});

    deck.setFrequency(10.0);
    expectNear(deck.currentFrequencyMHz, 80.0, 1e-12, "lower frequency clamp");

    deck.setFrequency(250.0);
    expectNear(deck.currentFrequencyMHz, 150.0, 1e-12, "upper frequency clamp");

    deck.setFrequency(104.5);
    deck.tune(std::numeric_limits<double>::quiet_NaN());
    expectNear(deck.currentFrequencyMHz, 104.5, 1e-12, "NaN tune ignored");
    deck.tune(std::numeric_limits<double>::infinity());
    expectNear(deck.currentFrequencyMHz, 104.5, 1e-12, "Inf tune ignored");

    expectNear(deck.signalClarity("channel_14"), 1.0, 1e-12, "exact peak clarity");
    expectNear(deck.signalClarity("missing_signal"), 0.0, 1e-12, "missing signal returns 0");

    const double oneSigma = std::exp(-0.5);
    deck.setFrequency(104.5 - 0.8);
    const double lowSide = deck.signalClarity("channel_14");
    deck.setFrequency(104.5 + 0.8);
    const double highSide = deck.signalClarity("channel_14");
    expectNear(lowSide, oneSigma, 1e-12, "lower 1-sigma clarity");
    expectNear(highSide, oneSigma, 1e-12, "upper 1-sigma clarity");
    expectNear(lowSide, highSide, 1e-12, "Gaussian symmetry");

    deck.setFrequency(102.0);
    const double offBand = deck.signalClarity("channel_14");
    expect(offBand > 0.0 && offBand < oneSigma, "off-band monotonic drop");

    deck.activeSignals.push_back(AuroraSim::RadioSignalSource{"bad_sigma", 102.0, 0.0});
    expectNear(deck.signalClarity("bad_sigma"), 0.0, 1e-12, "zero sigma returns 0");
}

void testClueBoardAndSymbiosis() {
    AuroraSim::ClueBoard board;
    expect(board.registerClue({"clue_igor_watch", "Physical", "clue_igor_death_cert"}),
           "register clue_igor_watch");
    expect(board.registerClue({"clue_igor_death_cert", "Digital", "clue_igor_watch"}),
           "register clue_igor_death_cert");
    expect(board.registerClue({"clue_cafeteria_log", "Digital", "clue_igor_death_cert"}),
           "register clue_cafeteria_log");
    expect(board.registerClue({"clue_channel_14", "Audio", ""}),
           "register clue_channel_14");
    expect(board.registerClue({"clue_miko_cache_checksum", "Digital", "clue_igor_death_cert"}),
           "register clue_miko_cache_checksum");

    expect(!board.discover("unknown_clue"), "unknown clue ignored");
    expect(board.discover("clue_igor_watch"), "discover watch first time");
    expect(!board.discover("clue_igor_watch"), "watch deduplicated");
    expect(board.discoveredCount() == 1, "discovered count 1");
    expect(board.activeContradictions().empty(), "no contradiction with single clue");

    expect(board.discover("clue_igor_death_cert"), "discover death cert");
    auto c1 = board.activeContradictions();
    expect(c1.size() == 1, "mutual contradiction deduplicated to 1 pair");
    expect(c1[0].firstId == "clue_igor_death_cert" &&
               c1[0].secondId == "clue_igor_watch",
           "canonical ordering of watch vs death cert");

    expect(board.discover("clue_cafeteria_log"), "discover cafeteria log");
    auto c2 = board.activeContradictions();
    expect(c2.size() == 2, "directed contradiction added");
    expect(c2[0].firstId == "clue_cafeteria_log" &&
               c2[0].secondId == "clue_igor_death_cert",
           "cafeteria log contradicts death cert");
    expect(c2[1].firstId == "clue_igor_death_cert" &&
               c2[1].secondId == "clue_igor_watch",
           "watch contradiction preserved");

    expect(board.discover("clue_channel_14"), "discover channel 14");
    expect(board.discoveredCount() == 4, "discovered count 4");
    expect(board.activeContradictions().size() == 2, "no false positive contradiction");

    expect(board.discover("clue_miko_cache_checksum"), "discover miko cache checksum");
    auto c3 = board.activeContradictions();
    expect(board.discoveredCount() == 5, "discovered count 5");
    expect(c3.size() == 3, "miko checksum raises contradiction count to 3");
    expect(c3[2].firstId == "clue_igor_death_cert" &&
               c3[2].secondId == "clue_miko_cache_checksum",
           "miko checksum contradicts death cert");

    // Symbiosis adaptation checks
    AuroraSim::SymbiosisState sym;
    expect(sym.mode == AuroraSim::CampaignMode::FreeFlight, "default mode FreeFlight");
    expect(sym.guidance == AuroraSim::GuidanceLevel::StandardAssisted, "default guidance assisted");
    expect(sym.style == AuroraSim::InvestigationStyle::Undecided, "default style undecided");
    expect(!sym.canUnlockCleanTelemetryEnding(board), "locked before miko mismatch found");

    sym.recordChannel14Clarity(std::numeric_limits<double>::quiet_NaN());
    expectNear(sym.channel14PeakClarity, 0.0, 1e-12, "NaN clarity ignored");
    sym.recordChannel14Clarity(1.7);
    expectNear(sym.channel14PeakClarity, 1.0, 1e-12, "clarity clamped to 1.0");
    sym.recordChannel14Clarity(0.4);
    expectNear(sym.channel14PeakClarity, 1.0, 1e-12, "peak clarity preserved");

    expect(sym.evaluateDelta4Breach(88.0, true, false) == AuroraSim::BreachOutcome::Contained,
           "high pressure + sealed hatch => Contained");
    expect(sym.evaluateDelta4Breach(std::numeric_limits<double>::quiet_NaN(), false, false) ==
               AuroraSim::BreachOutcome::Contained,
           "NaN pressure keeps prior breach outcome");
    expect(sym.evaluateDelta4Breach(45.0, false, false) == AuroraSim::BreachOutcome::PartialLoss,
           "mid pressure => PartialLoss");
    expect(sym.evaluateDelta4Breach(5.0, false, true) == AuroraSim::BreachOutcome::PartialLoss,
           "low pressure + suit => PartialLoss");
    expect(sym.evaluateDelta4Breach(5.0, false, false) == AuroraSim::BreachOutcome::EmergencyEvac,
           "low pressure + unsuited => EmergencyEvac");

    sym.mikoChecksumMismatchFound = true;
    sym.mikoCacheIntact = true;
    expect(!sym.canUnlockCleanTelemetryEnding(board), "locked on EmergencyEvac");

    sym.evaluateDelta4Breach(82.0, true, false);
    sym.mikoCacheIntact = false;
    expect(!sym.canUnlockCleanTelemetryEnding(board), "locked when miko cache corrupted");

    sym.mikoCacheIntact = true;
    expect(sym.canUnlockCleanTelemetryEnding(board), "Clean Telemetry unlocked when all met");
}

void testDialogueSessions() {
    // scene_01_morning
    AuroraSim::DialogueSession morning;
    morning.addLine({"news_bg", "TV_News", "igor_01", {}});
    morning.addLine({"igor_01", "Igor", "lena_01", {}});
    morning.addLine({"lena_01", "Lena", "", {
        {"lena_tone_sarcastic", "lena_02_sarcastic"},
        {"lena_tone_caring", "lena_02_caring"},
        {"lena_tone_formal", "lena_02_formal"},
    }});
    morning.addLine({"lena_02_caring", "Lena", "END_SCENE", {}});

    expect(morning.start("news_bg"), "start scene_01_morning");
    expect(morning.advance(), "news_bg -> igor_01");
    expect(morning.currentLine() != nullptr && morning.currentLine()->id == "igor_01",
           "at igor_01");
    expect(morning.advance(), "igor_01 -> lena_01");
    expect(!morning.advance(), "cannot linear-advance across choices");
    expect(!morning.choose(99), "invalid choice rejected");
    expect(morning.choose(1), "pick caring tone");
    expect(morning.hasFlag("lena_tone_caring"), "flag lena_tone_caring set");
    expect(!morning.hasFlag("lena_tone_formal"), "unpicked flag not set");
    expect(morning.currentLine() != nullptr && morning.currentLine()->id == "lena_02_caring",
           "at lena_02_caring");
    expect(morning.advance(), "advance to END_SCENE");
    expect(morning.isFinished(), "morning scene finished");

    // scene_02_cupola
    AuroraSim::DialogueSession cupola;
    cupola.addLine({"lena_cupola_01", "Lena", "", {
        {"anchor_nut", "sergey_radio_interrupt"},
        {"anchor_song", "sergey_radio_interrupt"},
        {"anchor_nickname", "sergey_radio_interrupt"},
    }});
    cupola.addLine({"sergey_radio_interrupt", "Sergey", "END_SCENE", {}});

    expect(cupola.start("lena_cupola_01"), "start scene_02_cupola");
    expect(cupola.choose(1), "pick anchor_song");
    expect(cupola.hasFlag("anchor_song"), "anchor_song persisted");
    expect(cupola.currentLine() != nullptr &&
               cupola.currentLine()->id == "sergey_radio_interrupt",
           "transitioned to sergey_radio_interrupt");
    expect(cupola.advance() && cupola.isFinished(), "cupola scene finished");

    // scene_04_horizon_viktor
    AuroraSim::DialogueSession viktor;
    viktor.addLine({"viktor_02", "Viktor", "", {
        {"showed_watch_to_viktor", "viktor_watch_reply"},
        {"hid_watch_from_viktor", "viktor_log_reply"},
    }});
    viktor.addLine({"viktor_watch_reply", "Viktor", "END_SCENE", {}});
    viktor.addLine({"viktor_log_reply", "Viktor", "END_SCENE", {}});

    expect(viktor.start("viktor_02"), "start viktor branch A");
    expect(viktor.choose(0), "show watch to Viktor");
    expect(viktor.hasFlag("showed_watch_to_viktor"), "flag showed_watch_to_viktor set");
    expect(viktor.currentLine() != nullptr &&
               viktor.currentLine()->id == "viktor_watch_reply",
           "watch reply selected");

    expect(viktor.start("viktor_02"), "start viktor branch B");
    expect(viktor.choose(1), "hide watch from Viktor");
    expect(viktor.hasFlag("hid_watch_from_viktor"), "flag hid_watch_from_viktor set");
    expect(viktor.hasFlag("showed_watch_to_viktor"), "prior flag persisted across restart");
    expect(viktor.currentLine() != nullptr &&
               viktor.currentLine()->id == "viktor_log_reply",
           "log reply selected");
    expect(viktor.advance() && viktor.isFinished(), "viktor scene finished");
}

} // namespace

int main() {
    testRadioSpectrum();
    testClueBoardAndSymbiosis();
    testDialogueSessions();
    std::cout << "native-narrative-campaign: " << gChecks << " checks passed\n";
    return 0;
}
