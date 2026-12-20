# Scout GPS fast-fix

Fast GPS fixes for u-blox receivers, from NOAA's free broadcast orbits. No u-blox account.

A GPS receiver that starts cold has to read each satellite's orbit (its ephemeris) off the
sky before it can use that satellite: 18 to 30 seconds per satellite with a clear view, and
minutes while moving. u-blox's AssistNow service used to hand those orbits out, but it
stopped issuing tokens in June 2025 and now wants every receiver registered with u-blox.

NOAA publishes the same orbits for free. Its CORS reference stations hear every GPS
satellite, and NOAA merges what they heard into one RINEX navigation file per day, updated
about every hour. This library:

1. downloads today's file (and yesterday's, early in the UTC day, whose last orbits cover
   the hours before today's file appears),
2. parses the RINEX 2 records,
3. picks, per healthy satellite, the orbit whose reference time is nearest to now and still
   inside its fit interval,
4. writes each one as a `UBX-MGA-GPS-EPH` message, every field scaled the way the satellite
   itself broadcasts it (IS-GPS-200), with the UBX Fletcher checksum.

The output is about 2.4 KB for 32 satellites. Write it to the receiver's serial port after
setting its time, and it has every orbit before it has seen a single satellite.

## Use

```sh
npm install
npm run assist -- assist.ubx
# 429 orbits read, 32 current (PRN 1 2 3 ... 32), 2432 bytes
```

Or offline, from a file you already have:

```sh
npm run assist -- --rinex test/fixtures/brdc3440.26n --at 2026-12-10T08:50:00Z assist.ubx
```

As a library:

```ts
import { assistBytes, fetchOrbits } from "./src/index.js";

const orbits = await fetchOrbits();          // NOAA's file for today
const bytes = assistBytes(orbits);           // UBX-MGA-GPS-EPH, one per current satellite
```

`mergeOrbits(old, fresh)` keeps a rolling store of the last eight hours, for a server that
refreshes hourly and answers many receivers. Every function takes `nowMs` so it can be
tested against a fixed time.

## Layout

| Path | What |
| --- | --- |
| `src/rinex.ts` | RINEX 2 navigation file parser |
| `src/ubx.ts` | `UBX-MGA-GPS-EPH` encoder and checksum |
| `src/orbits.ts` | Which orbit to send per satellite; merging and expiry |
| `src/noaa.ts` | NOAA download, with the yesterday's-file rule |
| `src/cli.ts` | Writes the messages to a file or stdout |

## Tests

```sh
npm test
```

The fixture is three satellites from NOAA's file of 2026-12-10. The tests check the parsed
values, the orbit choice over a morning, unhealthy satellites, the message's scaling field
by field against the source values, the checksum, and the download rules.

## Notes

- Only GPS. Galileo, BeiDou and GLONASS orbits are in other RINEX files and other UBX messages.
- No time message is sent: the receiver should get its time from the host, which is
  fresher than anything cached.
- Tested with u-blox M8 receivers.

## License

MIT.
