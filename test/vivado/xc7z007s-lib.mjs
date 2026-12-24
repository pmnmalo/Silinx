// The XC7Z007S as Vivado builds for it (#4692): Silinx builds for it with the XC7Z010's databases, its die's
// (packages/silinx-fpga/src/fpga/xc7/die.js), so a .bit of Vivado's for the XC7Z007S is read with them and compared with
// Silinx's of the same design and constraints. The two place and route it each in its own way: what is compared is what the
// part alone decides. Shared by xc7z007s.test.js (Vivado's .bit) and test/vivado-xc7z007s.test.js (the comparison, on .bits
// made here).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { bitIndexXc7, framesToFeatures, readBitFramesXc7, setBits } from '../../packages/silinx-fpga/src/fpga/xc7/readback.js';
import { checkPins, ioConfig, xdcPins } from '../../packages/silinx-fpga/src/fpga/xc7/pins.js';
import { xc7DbAs, xc7DbPart } from '../../packages/silinx-fpga/src/fpga/xc7/die.js';
import { XC7_DB_DIR } from '../../packages/silinx-fpga/src/fpga/xc7/bitdb-node.js';
import { readXdc } from '../../packages/silinx-fpga/src/xdc.js';
import { exampleProject } from '../examples-lib.mjs';

/** The part, and the design: stopwatch (LUTs, registers, a block RAM, DSPs) on the Cora Z7-07S. */
export const PART = 'xc7z007sclg400-1', EXAMPLE = 'stopwatch-fpga', TARGET = { board: 'cora-z7', variant: '07s' };

/** The part's bit database as an index (the XC7Z010's, with its own name and ID code). */
export const partIndex = (part = PART) => bitIndexXc7(xc7DbAs(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(XC7_DB_DIR, `${xc7DbPart(part)}.json.gz`))).toString('utf8')), part));

/** The design's project in a new folder of into, its .bit not compressed (its whole length is compared): { dir, project } */
export function partProject(into, target = TARGET) {
  const { dir, project } = exampleProject(EXAMPLE, target, into), xdc = path.join(dir, project.constraints);
  fs.writeFileSync(xdc, fs.readFileSync(xdc, 'utf8').replace(/^.*BITSTREAM\.GENERAL\.COMPRESS.*\n/gm, ''));
  return { dir, project };
}

/** The pins its XDC gives the ports, by a build of Silinx's in dir (its netlist: the run's result). */
export const partPins = (dir, project, result) => xdcPins(readXdc(fs.readFileSync(path.join(dir, project.constraints), 'utf8')), fs.readFileSync(path.join(dir, result.reports.files.netlist), 'utf8'), project.top);

const hex = (n) => `0x${Number(n).toString(16).padStart(8, '0')}`;
/** The bytes of a .bit's configuration data: its header's field e. */
export function dataLength(bytes) {
  let k = 13;
  while (bytes[k] >= 0x61 && bytes[k] <= 0x64) k += 3 + ((bytes[k + 1] << 8) | bytes[k + 2]);
  if (bytes[k] !== 0x65) throw new Error('not a .bit: no field e in its header');
  return new DataView(bytes.buffer, bytes.byteOffset + k + 1, 4).getUint32(0);
}

/** Vivado's .bit against Silinx's, on the part's index and the XDC's pins (partPins'): { errors: what differs of what the
 *  part decides (the part named, the ID code, the length, the frames' addresses, each port's IOB), lines: the numbers, and
 *  the bits of Vivado's that no feature of the database explains }. */
export function compareBits(vivado, silinx, index, pins) {
  const errors = [], v = readBitFramesXc7(vivado, index), s = readBitFramesXc7(silinx, index);
  const same = (what, a, b, whose = 'Silinx\'s') => { if (a !== b) errors.push(`${what}: Vivado's ${a}, ${whose} ${b}`); };
  const named = (x) => String(x.header.b).replace(/\0/g, '');
  same('the part named', named(v), named(s));
  same('the ID code', hex(v.idcode), hex(index.raw.idcode), 'the part\'s');
  same('the ID code', hex(v.idcode), hex(s.idcode));
  same('the configuration data\'s bytes', dataLength(vivado), dataLength(silinx));
  const only = (a, b) => [...a.keys()].filter((k) => !b.has(k)).map(hex);
  for (const [who, list] of [['Vivado', only(v.frames, s.frames)], ['Silinx', only(s.frames, v.frames)]]) if (list.length) errors.push(`${list.length} frame(s) only in ${who}'s: ${list.slice(0, 5).join(' ')}`);
  const { features, unknown } = framesToFeatures(v.frames, index), p = checkPins(index.raw.pins, pins, ioConfig(features));
  errors.push(...p.errors.map((e) => `pins: ${e}`));
  return { errors, lines: [`${v.frames.size} frames, ${dataLength(vivado)} bytes, ID code ${hex(v.idcode)}, ${p.checked} pins`,
    `${setBits(v.frames).size} bits set by Vivado, ${unknown.length} of them in no feature of the database`] };
}
