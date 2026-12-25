/** Milestone packages use a separate identity; legacy installations remain intact. */
export function releaseIdentity(version, release) {
  const base = 'orbital-station-aurora';
  if (release == null) return { profile: base, label: '', channel: 'legacy' };
  const match = /^(0\.([1-9]\d*)\.0-alpha\.([1-9]\d*)|1\.0\.0-(beta|rc)\.([1-9]\d*)|1\.0\.(?:0|[1-9]\d*))$/.exec(version);
  if (!match) throw new Error('Invalid milestone release version');
  const channel = match[2] ? 'alpha' : match[4] || 'stable';
  if (release.channel !== channel) throw new Error('Release channel/version mismatch');
  const label = channel === 'alpha' ? `Alpha 0.${Number(match[2])}.${Number(match[3])}`
    : channel === 'stable' ? version : `${channel === 'rc' ? 'RC' : 'Beta'} 1.0.${Number(match[5])}`;
  return { profile: `${base}-${channel}`, label, channel };
}
