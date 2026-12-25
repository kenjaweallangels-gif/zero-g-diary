/** Authored naked-eye display contrast against sunlit air; not photometric eye calibration.
 * Uses geometric altitude in km. Independent of the physical aerodynamic density model.
 * Baffled instruments must bypass this display factor. */
export function observerSkyContrast(heightKm, sunZenithCosine) {
  if (!Number.isFinite(heightKm) || !Number.isFinite(sunZenithCosine) || heightKm >= 100) return 1;
  const t = Math.max(0, Math.min(1, (sunZenithCosine + .1) / .2));
  const day = t * t * (3 - 2 * t);
  const verticalOpticalDepth = .1062248 * Math.exp(-Math.max(0, heightKm) / 8);
  return Math.exp(-800 * day * verticalOpticalDepth);
}
