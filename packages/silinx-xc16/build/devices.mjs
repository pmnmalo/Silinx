// @silinx/xc16 (#7811): the devices' database the tools read, c30_device.info, trimmed to the package's devices (DEVICES,
// src/flags.js). The archive's file (src/c30_resource/src/c30/c30_device.info, 12.9 MB, its records for every PIC24 and
// dsPIC) is read by cc1 and the binutils on every run, which cost most of cc1's time on a small file. Its format
// (c30_resource/src/generator/resource.c): a header (the tool chain's name, its bytes' bits and nybbles swapped, "C30";
// the version; its increment; the fields' count and sizes), 0xFFFFFFFF, then fixed-size records, each a name (packed as
// the tool chain's) and integers: its flags (the record's kind in the top 4 bits), then, for a device, its id, for the
// others (vectors, memories, CodeGuard settings), the id of the device they belong to (0: a family's, by its flags'
// family bits). The trimmed file: the same header, the devices' records and every other record of theirs or of no
// device, in the archive's order; the tools find in it what they found in the whole one (build/oracle*.json: every
// program's .hex and messages XC16's own).
//   usage: node devices.mjs <the archive's c30_device.info> <the output>
import fs from 'node:fs';
import { DEVICES } from '../src/flags.js';

const DEVICE = 4; // the record kind of a device (IS_DEVICE_ID >> 28)

/** A packed name read: every byte's bits swapped by pairs, then its nybbles (resource_pack_string, its own inverse). */
const unpack = (b) => Buffer.from(b.map((l) => {
  l = ((l << 1) & 0xaa) | ((l >> 1) & 0x55);
  return ((l >> 4) | (l << 4)) & 0xff;
})).toString('latin1');

/** The database read: its header's bytes, the records' size, the records ({ name, kind, id, bytes }). */
export function readDatabase(buf) {
  let p = buf.indexOf(0) + 1 + 4 + 1; // the tool chain's name, the version, the increment
  if (p < 6 || unpack(buf.subarray(0, p - 6)) !== 'C30' || p + 4 > buf.length) throw new Error('not a c30_device.info');
  const fields = buf.readUInt32LE(p);
  if (fields < 3 || p + 4 + 4 * fields > buf.length) throw new Error('not a c30_device.info');
  const sizes = Array.from({ length: fields }, (_, i) => buf.readUInt32LE(p + 4 + 4 * i));
  p += 4 + 4 * fields;
  for (let v = 0; v !== 0xffffffff; v = ((v << 8) | buf[p++]) >>> 0) if (p >= buf.length) throw new Error('no records');
  const size = sizes.reduce((a, b) => a + b, 0);
  if (sizes[0] < 1 || sizes[1] !== 4 || sizes[2] !== 4 || (buf.length - p) % size) throw new Error('not a c30_device.info');
  const records = [];
  for (let q = p; q < buf.length; q += size) {
    const bytes = buf.subarray(q, q + size);
    const end = bytes.indexOf(0);
    records.push({ name: unpack(bytes.subarray(0, end < 0 || end > sizes[0] ? sizes[0] : end)), kind: bytes.readUInt32LE(sizes[0]) >>> 28,
      id: bytes.readUInt32LE(sizes[0] + 4), bytes });
  }
  return { header: buf.subarray(0, p), size, records };
}

/** The database trimmed to the devices named: their records and those of theirs or of no device. */
export function trimDatabase(buf, names = Object.keys(DEVICES)) {
  const { header, records } = readDatabase(buf);
  const ids = new Set();
  for (const n of names) {
    const r = records.find((x) => x.kind === DEVICE && x.name === n);
    if (!r) throw new Error(`${n}: not in the devices' database`);
    ids.add(r.id);
  }
  const keep = records.filter((r) => (r.kind === DEVICE ? names.includes(r.name) : r.id === 0 || ids.has(r.id)));
  return Buffer.concat([header, ...keep.map((r) => r.bytes)]);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [from, to] = process.argv.slice(2);
  fs.writeFileSync(to, trimDatabase(fs.readFileSync(from)));
}
