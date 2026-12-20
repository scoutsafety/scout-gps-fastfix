// u-blox UBX-MGA-GPS-EPH: one satellite's orbit in the receiver's own binary format.

import { WEEK_S, type Orbit } from "./rinex.js";

export const EPH_LEN = 6 + 68 + 2;

/** User range accuracy in metres to its 4-bit index (IS-GPS-200, 20.3.3.3.1.3). */
const URA_M = [2.4, 3.4, 4.85, 6.85, 9.65, 13.65, 24, 48, 96, 192, 384, 768, 1536, 3072, 6144];
export const uraIndex = (m: number) => {
  const i = URA_M.findIndex((limit) => m <= limit);
  return i < 0 ? 15 : i;
};

/** The UBX Fletcher checksum over class, id, length and payload, written into the last two bytes. */
export function checksum(msg: Uint8Array) {
  let a = 0;
  let b = 0;
  for (let i = 2; i < msg.length - 2; i++) {
    a = (a + msg[i]!) & 0xff;
    b = (b + a) & 0xff;
  }
  msg[msg.length - 2] = a;
  msg[msg.length - 1] = b;
}

/**
 * UBX-MGA-GPS-EPH (u-blox 8 / M8 protocol spec, 31.12.10.1): 68 bytes plus framing.
 * Every field is scaled the way the satellite broadcasts it (IS-GPS-200), so the receiver
 * gets the same integers it would have decoded off the sky.
 */
export function ephMessage(o: Orbit): Uint8Array {
  const msg = new Uint8Array(EPH_LEN);
  msg.set([0xb5, 0x62, 0x13, 0x00, 68, 0]);
  const v = new DataView(msg.buffer, 6);
  const semi = (rad: number) => rad / Math.PI; // the satellite sends angles in half turns
  const q = (x: number, pow: number) => Math.round(x * 2 ** -pow);
  v.setUint8(0, 0x01); // type: ephemeris
  v.setUint8(1, 0x00); // version
  v.setUint8(2, o.prn);
  v.setUint8(4, o.fitHours > 4 ? 1 : 0);
  v.setUint8(5, uraIndex(o.accuracyM));
  v.setUint8(6, o.health & 0x3f);
  v.setInt8(7, q(o.tgd, -31));
  v.setUint16(8, o.iodc & 0x3ff, true);
  v.setUint16(10, q(((o.toc % WEEK_S) + WEEK_S) % WEEK_S, 4), true);
  v.setInt8(13, q(o.af2, -55));
  v.setInt16(14, q(o.af1, -43), true);
  v.setInt32(16, q(o.af0, -31), true);
  v.setInt16(20, q(o.crs, -5), true);
  v.setInt16(22, q(semi(o.deltaN), -43), true);
  v.setInt32(24, q(semi(o.m0), -31), true);
  v.setInt16(28, q(o.cuc, -29), true);
  v.setInt16(30, q(o.cus, -29), true);
  v.setUint32(32, q(o.e, -33), true);
  v.setUint32(36, q(o.sqrtA, -19), true);
  v.setUint16(40, q(((o.toe % WEEK_S) + WEEK_S) % WEEK_S, 4), true);
  v.setInt16(42, q(o.cic, -29), true);
  v.setInt32(44, q(semi(o.omega0), -31), true);
  v.setInt16(48, q(o.cis, -29), true);
  v.setInt16(50, q(o.crc, -5), true);
  v.setInt32(52, q(semi(o.i0), -31), true);
  v.setInt32(56, q(semi(o.omega), -31), true);
  v.setInt32(60, q(semi(o.omegaDot), -43), true);
  v.setInt16(64, q(semi(o.idot), -43), true);
  checksum(msg);
  return msg;
}
