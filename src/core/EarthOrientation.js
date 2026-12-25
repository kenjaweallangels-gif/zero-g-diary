/**
 * Mean equator of date -> J2000. IAU 1976/Lieske precession, for the contemporary simulation range.
 * Rotations use active-vector signs. Checked against ERFA/SOFA pmat76 (which uses passive-axis signs).
 * Nutation/polar motion and UT1-UTC corrections are outside this mean-frame approximation.
 */
export function dateToJ2000(daysTT, out) {
  const t = daysTT / 36525, k = Math.PI / 648000;
  const zeta = (2306.2181 + (0.30188 + 0.017998 * t) * t) * t * k;
  const z = (2306.2181 + (1.09468 + 0.018203 * t) * t) * t * k;
  const theta = (2004.3109 + (-0.42665 - 0.041833 * t) * t) * t * k;
  const ca = Math.cos(zeta), sa = Math.sin(zeta), cb = Math.cos(theta), sb = Math.sin(theta), cc = Math.cos(z), sc = Math.sin(z);
  // Transpose of Rz(z) Ry(-theta) Rz(zeta); translation remains zero.
  return out.set(
    cc * cb * ca - sc * sa, sc * cb * ca + cc * sa, sb * ca, 0,
    -cc * cb * sa - sc * ca, -sc * cb * sa + cc * ca, -sb * sa, 0,
    -cc * sb, -sc * sb, cb, 0,
    0, 0, 0, 1);
}
