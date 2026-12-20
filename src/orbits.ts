// Which orbits to send: per satellite, the one nearest to now.

import { GPS_EPOCH_MS, type Orbit } from "./rinex.js";
import { EPH_LEN, ephMessage } from "./ubx.js";

/** GPS time is ahead of UTC by the leap seconds since 1980. An orbit is good for hours, so being a second out picks the same one. */
const LEAP_S = 18;
/** An orbit is used for two hours either side of its reference time (more when the satellite says its fit interval is longer). */
const FIT_S = 2 * 3600;
/** Orbits older than this are dropped when merging. */
export const KEEP_S = 8 * 3600;

export const gpsNow = (nowMs: number) => (nowMs - GPS_EPOCH_MS) / 1000 + LEAP_S;

/** Per healthy satellite, the orbit whose reference time is nearest to now and still in its fit window. */
export function currentOrbits(orbits: Orbit[], nowMs = Date.now()): Orbit[] {
  const now = gpsNow(nowMs);
  const best = new Map<number, Orbit>();
  for (const o of orbits) {
    const off = Math.abs(o.toe - now);
    if (o.health !== 0 || off > (o.fitHours > 4 ? o.fitHours * 1800 : FIT_S)) continue;
    const had = best.get(o.prn);
    if (!had || off < Math.abs(had.toe - now)) best.set(o.prn, o);
  }
  return [...best.values()].sort((a, b) => a.prn - b.prn);
}

/** The messages for a receiver, one after another, ready to write to its port. Empty when nothing is current. */
export function assistBytes(orbits: Orbit[], nowMs = Date.now()): Uint8Array {
  const msgs = currentOrbits(orbits, nowMs).map(ephMessage);
  const out = new Uint8Array(msgs.length * EPH_LEN);
  msgs.forEach((m, i) => out.set(m, i * EPH_LEN));
  return out;
}

/** Old and new orbits together, one per satellite and reference time, the stale ones dropped. */
export function mergeOrbits(old: Orbit[], fresh: Orbit[], nowMs = Date.now()): Orbit[] {
  const now = gpsNow(nowMs);
  const byKey = new Map<string, Orbit>();
  for (const o of [...old, ...fresh]) if (o.toe > now - KEEP_S) byKey.set(`${o.prn}:${o.toe}`, o);
  return [...byKey.values()];
}
