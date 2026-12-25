#pragma once
#include <cmath>

namespace AuroraSim {
// Estimate photographic source texels per displayed pixel at the TAN centre.
// Retain the detailed image over a wider range while zooming back out.
inline bool archiveDetailNeeded(double plateArcmin, int sourceHeight, double verticalDegrees,
                                int displayHeight, bool previouslyRequested) {
    if (!(plateArcmin>0. && plateArcmin<10800. && verticalDegrees>0. && verticalDegrees<180.) ||
        sourceHeight<=0 || displayHeight<=0) return false;
    constexpr double radians = 0.017453292519943295;
    const double sampling = double(sourceHeight)/displayHeight *
        std::tan(verticalDegrees*radians/2.)/std::tan(plateArcmin*radians/120.);
    return sampling < (previouslyRequested ? 2. : 1.5);
}
}
