// @silinx/xc16's devices' database trimmed to the package's devices (#7811, packages/silinx-xc16/build/devices.mjs): a
// database made here in XC16's format (c30_resource/src/generator/resource.c: a header, 0xFFFFFFFF, fixed-size records, a
// packed name and integers), trimmed to its devices' records and those of theirs or of no device, in their order; the
// errors; the package's own database (when its dist/ is built) the board's device's alone, and every program's .hex XC16's
// with it (the oracles' tests: silinx-xc16-package, -helpers, -libc, -bits, -config, -reactive).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDatabase, trimDatabase } from '../packages/silinx-xc16/build/devices.mjs';
import { DEVICES } from '../packages/silinx-xc16/src/flags.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'packages/silinx-xc16/dist');
const BUILT = fs.existsSync(path.join(DIST, 'manifest.json')) ? false : 'its dist/ is not built here (packages/silinx-xc16/build/build.sh, the workflow\'s)';

// XC16's packing of a name: every byte's bits swapped by pairs, then its nybbles
const pack = (s) => Buffer.from([...Buffer.from(s, 'latin1')].map((l) => {
  l = ((l << 1) & 0xaa) | ((l >> 1) & 0x55);
  return ((l >> 4) | (l << 4)) & 0xff;
}));
const IS = { codeguard: 0x10000000, vector: 0x20000000, device: 0x40000000, mem: 0x80000000 };
const SIZES = [32, 4, 4, 4, 4, 4];

/** A database: version 2.10, increment 'A', records [name, flags, id, ...three more integers]. */
function database(records) {
  const head = [Buffer.concat([pack('C30'), Buffer.from([0])]), Buffer.from([2, 0, 10, 0, 0x41])];
  const n = Buffer.alloc(4 + 4 * SIZES.length);
  n.writeUInt32LE(SIZES.length, 0);
  SIZES.forEach((s, i) => n.writeUInt32LE(s, 4 + 4 * i));
  const recs = records.map(([name, flags, id, a = 0, b = 0, c = 0]) => {
    const r = Buffer.alloc(52);
    pack(name).copy(r);
    [flags, id, a, b, c].forEach((v, i) => r.writeUInt32LE(v >>> 0, 32 + 4 * i));
    return r;
  });
  return Buffer.concat([...head, n, Buffer.from([0xff, 0xff, 0xff, 0xff]), ...recs]);
}

const RECORDS = [
  ['24FJ1024GB610', IS.device | 8, 0x338, 0x1234],
  ['33EP512MU810', IS.device | 64, 0x200],
  ['24FJ64GA002', IS.device | 8, 0x100],
  ['_T1Interrupt', IS.vector | 8 | (3 << 9), 0x338],
  ['_T1Interrupt', IS.vector | 64 | (3 << 9), 0x200],
  ['_FamilyInterrupt', IS.vector | 8, 0],
  ['program', IS.mem | (1 << 8), 0x338, 0, 0x55800],
  ['program', IS.mem | (1 << 8), 0x100, 0, 0xac00],
  ['FSEC', IS.mem | (1 << 16), 0x338, 0xabf00],
  ['CG', IS.codeguard | 8, 0x200, 1, 2, 3],
];

test('#7811 the database trimmed to the devices named: their records and those of theirs or of no device, in order', () => {
  const full = database(RECORDS);
  const db = readDatabase(full);
  assert.equal(db.size, 52);
  assert.deepEqual(db.records.map((r) => [r.name, r.kind, r.id]), RECORDS.map(([name, flags, id]) => [name, flags >>> 28, id]));
  const trimmed = trimDatabase(full, ['24FJ1024GB610']);
  // the same header, then the records kept, byte for byte
  assert.deepEqual(trimmed.subarray(0, db.header.length), db.header);
  assert.deepEqual(trimmed, database([RECORDS[0], RECORDS[3], RECORDS[5], RECORDS[6], RECORDS[8]]));
  assert.deepEqual(readDatabase(trimmed).records.map((r) => r.name), ['24FJ1024GB610', '_T1Interrupt', '_FamilyInterrupt', 'program', 'FSEC']);
  // two devices: both, each with its own
  assert.deepEqual(readDatabase(trimDatabase(full, ['24FJ64GA002', '33EP512MU810'])).records.map((r) => [r.name, r.id]),
    [['33EP512MU810', 0x200], ['24FJ64GA002', 0x100], ['_T1Interrupt', 0x200], ['_FamilyInterrupt', 0], ['program', 0x100], ['CG', 0x200]]);
  // by default the package's devices
  assert.deepEqual(Object.keys(DEVICES), ['24FJ1024GB610', '33EP512MU810']);
  assert.deepEqual(trimDatabase(full), trimDatabase(full, Object.keys(DEVICES)));
});

test('#7811 the errors: a device not in the database, a file not a database', () => {
  assert.throws(() => trimDatabase(database(RECORDS), ['24FJ256GB110']), /24FJ256GB110: not in the devices' database/);
  assert.throws(() => readDatabase(Buffer.from('C30\0 no records here')), /not a c30_device\.info/);
  // a header with no records' mark after it
  assert.throws(() => readDatabase(database([]).subarray(0, -4)), /no records/);
  // a record cut short
  assert.throws(() => readDatabase(database(RECORDS).subarray(0, -1)), /not a c30_device\.info/);
});

test('#7811 the package\'s database: the board\'s device\'s records alone, a few kilobytes', { skip: BUILT }, () => {
  const buf = fs.readFileSync(path.join(DIST, 'xc16/bin/c30_device.info'));
  const db = readDatabase(buf);
  const devices = db.records.filter((r) => r.kind === 4);
  assert.deepEqual(devices.map((r) => r.name).sort(), ['24FJ1024GB610', '33EP512MU810']);
  assert.ok(db.records.every((r) => r.id === 0 || devices.some((d) => d.id === r.id)));
  // its vectors (the timers', the UARTs'…), its memories, its configuration words' addresses and its CodeGuard settings
  const kinds = db.records.reduce((k, r) => ({ ...k, [r.kind]: (k[r.kind] ?? 0) + 1 }), {});
  assert.deepEqual(Object.keys(kinds).sort(), ['1', '2', '4', '8']);
  assert.ok(db.records.some((r) => r.kind === 2 && r.name === '_T1Interrupt'));
  assert.ok(buf.length < 64 * 1024, `${buf.length} bytes`);
  // trimming it again changes nothing
  assert.deepEqual(trimDatabase(buf), buf);
});
