// RINEX 2 GPS navigation files: the satellites' broadcast orbits (ephemerides) as text.

export const GPS_EPOCH_MS = Date.UTC(1980, 0, 6);
export const WEEK_S = 604800;

/** One satellite's orbit as broadcast, in the units the satellite sends (angles in radians, as RINEX has them). */
export type Orbit = {
  prn: number;
  /** GPS seconds since 1980-01-06 of the clock reference time. */
  toc: number;
  /** GPS seconds since 1980-01-06 of the orbit reference time. */
  toe: number;
  af0: number; af1: number; af2: number;
  crs: number; deltaN: number; m0: number;
  cuc: number; e: number; cus: number; sqrtA: number;
  cic: number; omega0: number; cis: number;
  i0: number; crc: number; omega: number; omegaDot: number;
  idot: number;
  accuracyM: number; health: number; tgd: number; iodc: number;
  fitHours: number;
};

// RINEX writes exponents with a D (1.0D-04)
const num = (s: string) => Number(s.trim().replace(/[dD]/, "e"));

/** Reads a RINEX 2 GPS navigation file. Records that don't parse are skipped. */
export function parseRinexNav(text: string): Orbit[] {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.includes("END OF HEADER"));
  if (start < 0) return [];
  const out: Orbit[] = [];
  for (let i = start + 1; i + 7 < lines.length; i += 8) {
    const l = lines.slice(i, i + 8);
    const head = l[0]!;
    const prn = Number(head.slice(0, 2));
    const [yy, mo, dd, hh, mi] = [2, 5, 8, 11, 14].map((p) => Number(head.slice(p, p + 3)));
    const ss = Number(head.slice(17, 22));
    // Four numbers a line, 19 characters each, after 3 spaces (22 on the first line, which has three)
    const f = (line: number, n: number) => num(l[line]!.slice((line === 0 ? 22 : 3) + 19 * n, (line === 0 ? 22 : 3) + 19 * (n + 1)));
    const week = f(5, 2);
    const o: Orbit = {
      prn,
      toc: (Date.UTC(yy! + (yy! < 80 ? 2000 : 1900), mo! - 1, dd, hh, mi, ss) - GPS_EPOCH_MS) / 1000,
      toe: week * WEEK_S + f(3, 0),
      af0: f(0, 0), af1: f(0, 1), af2: f(0, 2),
      crs: f(1, 1), deltaN: f(1, 2), m0: f(1, 3),
      cuc: f(2, 0), e: f(2, 1), cus: f(2, 2), sqrtA: f(2, 3),
      cic: f(3, 1), omega0: f(3, 2), cis: f(3, 3),
      i0: f(4, 0), crc: f(4, 1), omega: f(4, 2), omegaDot: f(4, 3),
      idot: f(5, 0),
      accuracyM: f(6, 0), health: f(6, 1), tgd: f(6, 2), iodc: f(6, 3),
      // Blank or 0 in older files means the usual 4 hours
      fitHours: l[7]!.length > 22 ? f(7, 1) || 4 : 4,
    };
    if (prn >= 1 && prn <= 32 && Object.values(o).every(Number.isFinite) && o.sqrtA > 0) out.push(o);
  }
  return out;
}
