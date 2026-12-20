// Writes the current UBX-MGA-GPS-EPH messages to a file (or stdout), ready to send to a receiver:
//
//   npx tsx src/cli.ts assist.ubx
//   npx tsx src/cli.ts --rinex brdc3440.26n --at 2026-12-10T08:50:00Z assist.ubx

import { readFileSync, writeFileSync } from "node:fs";
import { assistBytes, currentOrbits } from "./orbits.js";
import { fetchOrbits } from "./noaa.js";
import { parseRinexNav } from "./rinex.js";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i < 0 ? undefined : args.splice(i, 2)[1];
};
const rinex = opt("--rinex");
const at = opt("--at");
const nowMs = at ? Date.parse(at) : Date.now();
const out = args[0];

const orbits = rinex ? parseRinexNav(readFileSync(rinex, "utf8")) : await fetchOrbits(nowMs);
const bytes = assistBytes(orbits, nowMs);
const prns = currentOrbits(orbits, nowMs).map((o) => o.prn);
console.error(`${orbits.length} orbits read, ${prns.length} current (PRN ${prns.join(" ") || "none"}), ${bytes.length} bytes`);
if (!bytes.length) process.exit(1);
if (out) writeFileSync(out, bytes);
else process.stdout.write(bytes);
