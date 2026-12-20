// Where the orbits come from: NOAA's public merge of what its CORS reference stations heard
// (the noaa-cors-pds bucket, a RINEX 2 "brdc" file per day, rewritten about every hour).
// No account, no token.

import { parseRinexNav, type Orbit } from "./rinex.js";

export function brdcUrl(year: number, doy: number) {
  const d = String(doy).padStart(3, "0");
  return `https://noaa-cors-pds.s3.amazonaws.com/rinex/${year}/${d}/brdc${d}0.${String(year % 100).padStart(2, "0")}n.gz`;
}

const dayOfYear = (d: Date) =>
  Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400_000);

/** One UTC day's orbits. Empty while the day's file doesn't exist yet. */
export async function fetchDay(nowMs: number, fetcher: typeof fetch = fetch): Promise<Orbit[]> {
  const d = new Date(nowMs);
  const res = await fetcher(brdcUrl(d.getUTCFullYear(), dayOfYear(d)), { signal: AbortSignal.timeout(20_000) });
  // The day's file appears a while after midnight UTC (S3 answers 403 for a missing key)
  if (res.status === 404 || res.status === 403) return [];
  if (!res.ok || !res.body) throw new Error(`brdc: HTTP ${res.status}`);
  return parseRinexNav(await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).text());
}

/**
 * Until this hour UTC, yesterday's file is read too. Today's file appears a while after
 * midnight, and yesterday's last orbits are good until about 04:00: without them nothing is
 * current for the first hour or so of the day.
 */
const YESTERDAY_UNTIL_H = 6;

/** The orbits worth having right now: today's, and early in the UTC day yesterday's too. */
export async function fetchOrbits(nowMs = Date.now(), fetcher: typeof fetch = fetch): Promise<Orbit[]> {
  const days = new Date(nowMs).getUTCHours() < YESTERDAY_UNTIL_H ? [nowMs, nowMs - 86400_000] : [nowMs];
  return (await Promise.all(days.map((ms) => fetchDay(ms, fetcher)))).flat();
}
