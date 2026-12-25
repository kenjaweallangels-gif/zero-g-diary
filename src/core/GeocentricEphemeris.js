import { sunGeocentric, moonGeocentric, ttFromUtcDays } from './Ephemeris.js';

const J2000_MS = Date.UTC(2000, 0, 1, 12);

/** Offline ICRF/J2000 positions. Hermite interpolation uses JPL's position AND velocity endpoints. */
export class GeocentricEphemeris {
  constructor(epochMs, data = null) {
    this.epochMs = epochMs;
    this.startMs = data ? Date.parse(data.startUtc) : Infinity;
    this.endMs = data ? Date.parse(data.endUtc) : -Infinity;
    this.bodies = data?.bodies || null;
    if (data) {
      if (data.schemaVersion !== 1 || data.frame !== 'ICRF/J2000') throw new Error('Unsupported ephemeris frame');
      for (const body of Object.values(this.bodies)) {
        if (body.count * 6 !== body.states.length || body.stepSec <= 0) throw new Error('Invalid ephemeris samples');
        body.states = new Float64Array(body.states);
      }
    }
  }

  static async load(epochMs, url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Ephemeris HTTP ${response.status}`);
    return new GeocentricEphemeris(epochMs, await response.json());
  }

  inRange(t) { const ms = this.epochMs + t * 1000; return ms >= this.startMs && ms <= this.endMs; }

  position(name, t, out) {
    const ms = this.epochMs + t * 1000;
    const body = this.bodies?.[name];
    if (!body || ms < this.startMs || ms > this.endMs) {
      const d = ttFromUtcDays((ms - J2000_MS) / 86400000);
      return name === 'sun' ? sunGeocentric(d, out) : moonGeocentric(d, out);
    }
    const at = (ms - this.startMs) / (body.stepSec * 1000);
    const i = Math.min(Math.floor(at), body.count - 2), u = at - i, u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = (u3 - 2 * u2 + u) * body.stepSec;
    const h01 = -2 * u3 + 3 * u2, h11 = (u3 - u2) * body.stepSec;
    const a = i * 6, b = a + 6, s = body.states;
    out.x = h00 * s[a] + h10 * s[a + 3] + h01 * s[b] + h11 * s[b + 3];
    out.y = h00 * s[a + 1] + h10 * s[a + 4] + h01 * s[b + 1] + h11 * s[b + 4];
    out.z = h00 * s[a + 2] + h10 * s[a + 5] + h01 * s[b + 2] + h11 * s[b + 5];
    return out;
  }

  sunPositionEci(t, out) { return this.position('sun', t, out); }
  moonPositionEci(t, out) { return this.position('moon', t, out); }
}
