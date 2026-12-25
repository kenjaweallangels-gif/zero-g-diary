#include "TransferDrill.h"
#include <cstdlib>
#include <iostream>

using Drill = AuroraSim::TransferDrill;
using A = Drill::Action;
using R = Drill::Result;
#define CHECK(x) do { if (!(x)) { std::cerr << "failed line " << __LINE__ << '\n'; std::abort(); } } while(false)

void route(Drill& d, bool firstB, bool secondB) {
    CHECK(d.apply(A::Handoff) == R::NoPatient);
    if (firstB) d.apply(A::SwapCable);
    CHECK(d.apply(A::Admit) == R::Admitted);
    CHECK(d.apply(A::Admit) == R::AlreadyAdmitted);
    CHECK(d.apply(A::SwapCable) == R::CableLocked);
    CHECK(d.apply(A::Handoff) == R::Recorded);
    CHECK(d.hasReceipt(firstB));
    if (d.sensor() != secondB) d.apply(A::SwapCable);
    d.apply(A::Admit);
    CHECK(d.apply(A::Handoff) == (firstB == secondB ? R::Duplicate : R::Done));
    CHECK(d.admitted() == 2 && d.transferred() == 2);
    CHECK(d.closed() == (firstB == secondB ? 1 : 2));
    CHECK(d.apply(A::Admit) == R::Finished);
}

int main() {
    for (int i=0; i<16; ++i) {
        Drill d;
        route(d,i&1,i&2);
        CHECK(!d.evidence());
        d.repeat();
        route(d,i&4,i&8);
        const bool compare = ((i&1)!=((i>>1)&1)) != (((i>>2)&1)!=((i>>3)&1));
        CHECK(d.evidence() == compare);
        d.repeat();
        CHECK(d.evidence() == compare);
        d.apply(A::Restart);
        CHECK(!d.evidence() && !d.closed() && !d.admitted());
    }
}
