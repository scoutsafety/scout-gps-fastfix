import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { assistBytes, currentOrbits, ephMessage, fetchOrbits, mergeOrbits, parseRinexNav } from "../src/index.js";

// The fixture is three satellites from NOAA's file of 2026-12-10 (day 344), each with its
// 06:00 and 08:00 orbit.

const text = readFileSync(join(import.meta.dirname, "fixtures", "brdc3440.26n"), "utf8");
const at = (iso: string) => Date.parse(iso);

describe("RINEX", () => {
  it("reads every record of a navigation file", () => {
    const orbits = parseRinexNav(text);
    expect(orbits.map((o) => o.prn).sort()).toEqual([1, 1, 2, 2, 3, 3]);
    const g1 = orbits.find((o) => o.prn === 1 && o.toe % 604800 === 374400)!;
    expect(g1.sqrtA).toBeCloseTo(5153.72789, 4);
    expect(g1.e).toBeCloseTo(0.002367294, 8);
    expect(g1.af0).toBeCloseTo(0.000110023655, 11);
    expect(g1.fitHours).toBe(4);
  });

  it("returns nothing for a file without a header", () => {
    expect(parseRinexNav("not a rinex file")).toEqual([]);
  });
});

describe("orbit choice", () => {
  it("picks each satellite's orbit nearest to now, and none once they are stale", () => {
    const orbits = parseRinexNav(text);
    expect(currentOrbits(orbits, at("2026-12-10T06:30:00Z")).map((o) => o.toe % 604800)).toEqual([367200, 367200, 367200]);
    expect(currentOrbits(orbits, at("2026-12-10T08:50:00Z")).map((o) => o.toe % 604800)).toEqual([374400, 374400, 374400]);
    expect(currentOrbits(orbits, at("2026-12-10T10:30:00Z"))).toEqual([]);
  });

  it("skips unhealthy satellites", () => {
    const sick = parseRinexNav(text).map((o) => ({ ...o, health: 63 }));
    expect(currentOrbits(sick, at("2026-12-10T08:50:00Z"))).toEqual([]);
  });

  it("merges without duplicates and drops orbits older than eight hours", () => {
    const orbits = parseRinexNav(text);
    const now = at("2026-12-10T08:50:00Z");
    expect(mergeOrbits(orbits, orbits, now)).toHaveLength(6);
    expect(mergeOrbits(orbits, [], now + 9 * 3600_000)).toHaveLength(0);
  });
});

describe("UBX-MGA-GPS-EPH", () => {
  it("writes the message in the satellite's own scaling", () => {
    const g1 = parseRinexNav(text).find((o) => o.prn === 1 && o.toe % 604800 === 374400)!;
    const m = ephMessage(g1);
    const v = new DataView(m.buffer, 6);
    expect([...m.subarray(0, 6)]).toEqual([0xb5, 0x62, 0x13, 0x00, 68, 0]);
    expect(m.length).toBe(76);
    expect([v.getUint8(0), v.getUint8(2), v.getUint16(8, true)]).toEqual([1, 1, g1.iodc]);
    expect(v.getUint16(10, true) * 16).toBe(374400);
    expect(v.getUint16(40, true) * 16).toBe(374400);
    expect(v.getUint32(36, true) * 2 ** -19).toBeCloseTo(g1.sqrtA, 5);
    expect(v.getUint32(32, true) * 2 ** -33).toBeCloseTo(g1.e, 9);
    expect(v.getInt32(24, true) * 2 ** -31 * Math.PI).toBeCloseTo(g1.m0, 8);
    expect(v.getInt32(16, true) * 2 ** -31).toBeCloseTo(g1.af0, 9);
    // Fletcher checksum over class, id, length and payload
    let a = 0;
    let b = 0;
    for (const x of m.subarray(2, 74)) {
      a = (a + x) & 0xff;
      b = (b + a) & 0xff;
    }
    expect([m[74], m[75]]).toEqual([a, b]);
  });

  it("concatenates one message per current satellite", () => {
    expect(assistBytes(parseRinexNav(text), at("2026-12-10T08:50:00Z"))).toHaveLength(3 * 76);
    expect(assistBytes(parseRinexNav(text), at("2026-12-10T12:00:00Z"))).toHaveLength(0);
  });
});

describe("NOAA fetch", () => {
  const days = (asked: string[]) =>
    (async (url: string) => {
      asked.push(url.split("/").pop()!);
      // Only the file of 2026-12-10 (day 344) exists
      return url.endsWith("brdc3440.26n.gz") ? new Response(gzipSync(text)) : new Response("no", { status: 404 });
    }) as unknown as typeof fetch;

  it("early in the UTC day also reads yesterday's file", async () => {
    const asked: string[] = [];
    expect(await fetchOrbits(at("2026-12-11T00:40:00Z"), days(asked))).toHaveLength(6);
    expect(asked.sort()).toEqual(["brdc3440.26n.gz", "brdc3450.26n.gz"]);
  });

  it("later in the day reads only today's", async () => {
    const asked: string[] = [];
    expect(await fetchOrbits(at("2026-12-11T08:40:00Z"), days(asked))).toEqual([]);
    expect(asked).toEqual(["brdc3450.26n.gz"]);
  });

  it("fails loudly on a server error", async () => {
    const broken = (async () => new Response("down", { status: 500 })) as unknown as typeof fetch;
    await expect(fetchOrbits(at("2026-12-10T08:40:00Z"), broken)).rejects.toThrow("HTTP 500");
  });
});
