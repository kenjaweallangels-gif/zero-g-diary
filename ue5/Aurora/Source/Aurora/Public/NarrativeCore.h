#pragma once

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

namespace AuroraSim {

struct RadioSignalSource {
    std::string id;
    double targetFrequencyMHz = 104.5;
    double bandwidthSigmaMHz = 0.8;
};

struct RadioSpectrumDeck {
    double currentFrequencyMHz = 100.0;
    double minFrequencyMHz = 80.0;
    double maxFrequencyMHz = 150.0;
    std::vector<RadioSignalSource> activeSignals;

    void setFrequency(double frequencyMHz) {
        if (!std::isfinite(frequencyMHz) || !std::isfinite(minFrequencyMHz) ||
            !std::isfinite(maxFrequencyMHz) || minFrequencyMHz > maxFrequencyMHz) {
            return;
        }
        currentFrequencyMHz = std::clamp(frequencyMHz, minFrequencyMHz, maxFrequencyMHz);
    }

    void tune(double deltaMHz) {
        if (!std::isfinite(deltaMHz) || !std::isfinite(currentFrequencyMHz)) {
            return;
        }
        setFrequency(currentFrequencyMHz + deltaMHz);
    }

    double signalClarity(const std::string& signalId) const {
        if (!std::isfinite(currentFrequencyMHz)) {
            return 0.0;
        }
        for (const RadioSignalSource& sig : activeSignals) {
            if (sig.id == signalId) {
                if (!std::isfinite(sig.targetFrequencyMHz) ||
                    !std::isfinite(sig.bandwidthSigmaMHz) ||
                    sig.bandwidthSigmaMHz <= 0.0) {
                    return 0.0;
                }
                const double diff = currentFrequencyMHz - sig.targetFrequencyMHz;
                const double denom = 2.0 * sig.bandwidthSigmaMHz * sig.bandwidthSigmaMHz;
                return std::exp(-(diff * diff) / denom);
            }
        }
        return 0.0;
    }
};

struct ClueRecord {
    std::string id;
    std::string type;
    std::string contradictsId;
};

struct ClueContradiction {
    std::string firstId;
    std::string secondId;

    bool operator==(const ClueContradiction& other) const {
        return firstId == other.firstId && secondId == other.secondId;
    }
};

class ClueBoard {
public:
    bool registerClue(ClueRecord record) {
        if (record.id.empty()) {
            return false;
        }
        auto it = registry_.find(record.id);
        if (it == registry_.end()) {
            order_.push_back(record.id);
            registry_.emplace(record.id, std::move(record));
            return true;
        }
        it->second = std::move(record);
        return true;
    }

    bool discover(const std::string& clueId) {
        if (registry_.find(clueId) == registry_.end()) {
            return false;
        }
        return discovered_.insert(clueId).second;
    }

    bool hasClue(const std::string& clueId) const {
        return discovered_.find(clueId) != discovered_.end();
    }

    std::size_t discoveredCount() const {
        return discovered_.size();
    }

    void resetDiscovered() {
        discovered_.clear();
    }

    std::vector<ClueContradiction> activeContradictions() const {
        std::vector<ClueContradiction> result;
        std::unordered_set<std::string> seenPairs;

        for (const std::string& id : order_) {
            if (!hasClue(id)) {
                continue;
            }
            const ClueRecord& clue = registry_.at(id);
            if (clue.contradictsId.empty() || clue.contradictsId == id) {
                continue;
            }
            if (!hasClue(clue.contradictsId)) {
                continue;
            }
            std::string first = id < clue.contradictsId ? id : clue.contradictsId;
            std::string second = id < clue.contradictsId ? clue.contradictsId : id;
            const std::string key = first + '\0' + second;
            if (seenPairs.insert(key).second) {
                result.push_back(ClueContradiction{std::move(first), std::move(second)});
            }
        }

        std::sort(result.begin(), result.end(),
                  [](const ClueContradiction& a, const ClueContradiction& b) {
                      if (a.firstId != b.firstId) {
                          return a.firstId < b.firstId;
                      }
                      return a.secondId < b.secondId;
                  });
        return result;
    }

private:
    std::vector<std::string> order_;
    std::unordered_map<std::string, ClueRecord> registry_;
    std::unordered_set<std::string> discovered_;
};

struct DialogueChoice {
    std::string setFlag;
    std::string nextLineId;
};

struct DialogueLine {
    std::string id;
    std::string speaker;
    std::string nextLineId;
    std::vector<DialogueChoice> choices;
};

class DialogueSession {
public:
    bool addLine(DialogueLine line) {
        if (line.id.empty()) {
            return false;
        }
        lines_[line.id] = std::move(line);
        return true;
    }

    void clearLines() {
        lines_.clear();
        currentLineId_.clear();
    }

    void clearFlags() {
        flags_.clear();
    }

    bool start(const std::string& startLineId) {
        if (startLineId.empty() || startLineId == "END_SCENE" ||
            lines_.find(startLineId) == lines_.end()) {
            currentLineId_.clear();
            return false;
        }
        currentLineId_ = startLineId;
        return true;
    }

    const DialogueLine* currentLine() const {
        if (currentLineId_.empty()) {
            return nullptr;
        }
        auto it = lines_.find(currentLineId_);
        if (it == lines_.end()) {
            return nullptr;
        }
        return &it->second;
    }

    bool isFinished() const {
        return currentLine() == nullptr;
    }

    bool advance() {
        const DialogueLine* line = currentLine();
        if (line == nullptr || !line->choices.empty()) {
            return false;
        }
        return transitionTo(line->nextLineId);
    }

    bool choose(std::size_t choiceIndex) {
        const DialogueLine* line = currentLine();
        if (line == nullptr || choiceIndex >= line->choices.size()) {
            return false;
        }
        const DialogueChoice& choice = line->choices[choiceIndex];
        if (!choice.setFlag.empty()) {
            flags_.insert(choice.setFlag);
        }
        return transitionTo(choice.nextLineId);
    }

    void setFlag(const std::string& flagName) {
        if (!flagName.empty()) {
            flags_.insert(flagName);
        }
    }

    bool hasFlag(const std::string& flagName) const {
        return flags_.find(flagName) != flags_.end();
    }

private:
    bool transitionTo(const std::string& nextId) {
        if (nextId.empty() || nextId == "END_SCENE") {
            currentLineId_.clear();
            return true;
        }
        if (lines_.find(nextId) == lines_.end()) {
            currentLineId_.clear();
            return false;
        }
        currentLineId_ = nextId;
        return true;
    }

    std::unordered_map<std::string, DialogueLine> lines_;
    std::unordered_set<std::string> flags_;
    std::string currentLineId_;
};

// Symbiosis Player-Adaptation Layer (Zero G Diary · Aurora + Kepler Shift)
enum class CampaignMode {
    FreeFlight,
    SymbiosisPrologue
};

enum class GuidanceLevel {
    HardcoreManual,
    StandardAssisted
};

enum class InvestigationStyle {
    Undecided,
    Engineering,
    Stealth,
    Direct
};

enum class BreachOutcome {
    NotTriggered,
    Contained,
    PartialLoss,
    EmergencyEvac
};

struct SymbiosisState {
    CampaignMode mode = CampaignMode::FreeFlight;
    GuidanceLevel guidance = GuidanceLevel::StandardAssisted;
    InvestigationStyle style = InvestigationStyle::Undecided;
    BreachOutcome delta4Breach = BreachOutcome::NotTriggered;
    bool mikoCacheIntact = true;
    bool mikoChecksumMismatchFound = false;
    double channel14PeakClarity = 0.0;

    void recordChannel14Clarity(double clarity) {
        if (!std::isfinite(clarity)) {
            return;
        }
        const double clamped = std::clamp(clarity, 0.0, 1.0);
        if (clamped > channel14PeakClarity) {
            channel14PeakClarity = clamped;
        }
    }

    BreachOutcome evaluateDelta4Breach(double minCabinPressureKPa, bool hatchSealed, bool suitDonned) {
        if (!std::isfinite(minCabinPressureKPa)) {
            return delta4Breach;
        }
        if (minCabinPressureKPa >= 75.0 && hatchSealed) {
            delta4Breach = BreachOutcome::Contained;
        } else if (minCabinPressureKPa >= 30.0 || suitDonned) {
            delta4Breach = BreachOutcome::PartialLoss;
        } else {
            delta4Breach = BreachOutcome::EmergencyEvac;
        }
        return delta4Breach;
    }

    bool canUnlockCleanTelemetryEnding(const ClueBoard& board) const {
        return mikoCacheIntact &&
               mikoChecksumMismatchFound &&
               delta4Breach != BreachOutcome::EmergencyEvac &&
               board.activeContradictions().size() >= 2;
    }
};

} // namespace AuroraSim
