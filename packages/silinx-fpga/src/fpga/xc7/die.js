// Silinx toolchain - the 7-series parts that are another part's die with fewer resources (#4692): they take its bit
// database and its chip database of nextpnr's, with an ID code and limits of their own.
//
// The XC7Z007S is the XC7Z010's die. Two sources of their own: openXC7 compared the two in AMD's Vivado 2024.1 (its prjxray-db's
// pull request 29): the same files of frame data, tiles and sites, the same pins, no site of the XC7Z007S barred, a bitstream
// its tools write for one the other's but for the ID code; and U-Boot's Zynq loader takes bitstreams of one size for both,
// 16,669,920 bits (include/zynqpl.h). AMD's package files give both the same pins too (core/package-io-xc7.js). What it
// has less of is a count, so the flow holds a design to it: DS190's, table 1; the ID code is UG585's. No bitstream of
// Vivado's and no board has confirmed Silinx's yet.
const DIES = { xc7z007s: { die: 'xc7z010', idcode: 0x03723093, blockRams: 50, dsps: 66 } };

const PART = /^xc7[a-z]+\d+[a-z]*?(?=clg|$)/;
const deviceOf = part => PART.exec(String(part || '').toLowerCase())?.[0];

/** What a part ('xc7z007sclg400-1', or its device, 'xc7z007s') has of its own on another's die: { die, idcode, blockRams
 *  (36 Kb), dsps }; null for a part with a die of its own. */
export const xc7DieOf = part => DIES[deviceOf(part)] || null;

/** The part whose databases a part takes: 'xc7z010clg400-1' for 'xc7z007sclg400-1'; itself for any other. */
export function xc7DbPart(part) {
  const own = xc7DieOf(part);
  return own ? own.die + String(part).slice(deviceOf(part).length) : part;
}

/** The parts of a list of databases ('xc7z010clg400-1'), with those that take one of them ('xc7z007sclg400-1'), sorted. */
export const xc7PartsOn = dbs => [...dbs, ...Object.entries(DIES).flatMap(([device, { die }]) =>
  dbs.filter(p => p.startsWith(die)).map(p => device + p.slice(die.length)))].sort();

/** A bit database's object (its file's, bitdb.js bitDbXc7's argument) as the part's: its name and its ID code. */
export function xc7DbAs(raw, part) {
  const own = xc7DieOf(part);
  return own ? { ...raw, part, idcode: own.idcode } : raw;
}
