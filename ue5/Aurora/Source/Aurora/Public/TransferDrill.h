#pragma once

namespace AuroraSim {
// The clinical manifest counts patients. A handoff closes the stretcher
// identified by the connected probe, even if that probe was used twice.
class TransferDrill {
public:
    enum class Action { SwapCable, Admit, Handoff, Restart };
    enum class Result { Ready, Rewired, Admitted, Recorded, Duplicate, Done,
                        AlreadyAdmitted, NoPatient, CableLocked, Finished };

    Result apply(Action action) {
        if (action == Action::Restart) {
            *this = TransferDrill{};
            return Result::Ready;
        }
        if (handoffs == 2) return Result::Finished;
        if (action == Action::SwapCable) {
            if (patients != handoffs) return Result::CableLocked;
            crosswired = !crosswired;
            return Result::Rewired;
        }
        if (action == Action::Admit) {
            if (patients != handoffs) return Result::AlreadyAdmitted;
            ++patients;
            return Result::Admitted;
        }
        if (patients == handoffs) return Result::NoPatient;
        const int probe = sensor();
        ++handoffs;
        if (receipts[probe]) {
            mismatchSeen = true;
            return Result::Duplicate;
        }
        receipts[probe] = true;
        return handoffs == 2 ? Result::Done : Result::Recorded;
    }

    void repeat() {
        const bool previous = mismatchSeen;
        const bool control = controlSeen || closed() == 2;
        *this = TransferDrill{};
        mismatchSeen = previous;
        controlSeen = control;
    }
    int admitted() const { return patients; }
    int transferred() const { return handoffs; }
    int sensor() const { return (handoffs == 0 ? 0 : 1) ^ int(crosswired); }
    int closed() const { return int(receipts[0]) + int(receipts[1]); }
    bool hasReceipt(int i) const { return (i == 0 || i == 1) && receipts[i]; }
    bool evidence() const { return mismatchSeen && (controlSeen || closed() == 2); }
private:
    int patients = 0, handoffs = 0;
    bool crosswired = false, receipts[2] = {};
    bool mismatchSeen = false, controlSeen = false;
};
}
