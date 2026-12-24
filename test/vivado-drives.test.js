// What test/vivado/drives.test.js checks Vivado's bitstream with (#9385, test/vivado/drives-lib.mjs), without Vivado: its
// design (an output at each drive of LVCMOS33 and LVTTL, on both halves of an IOB tile), Vivado's scripts of it, and its
// reader: on a .bit made here with each output's feature, on one with openXC7's two, and on Project X-Ray's of blinky.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { scratchEnv } from './server-helpers.js';
import { compile, elaborate } from '../core/compile.js';
import { resolveBoard } from '../core/devices.js';
import { bitIndexXc7 } from '../packages/silinx-fpga/src/fpga/xc7/readback.js';
import { loadBitDbXc7, XC7_DB_DIR } from '../packages/silinx-fpga/src/fpga/xc7/bitdb-node.js';
import { fasmToFrames } from '../packages/silinx-fpga/src/fpga/xc7/frames.js';
import { bitstreamXc7 } from '../packages/silinx-fpga/src/fpga/xc7/bitstream.js';
import { readXdc } from '../packages/silinx-fpga/src/xdc.js';
import { vivadoWarnings } from './vivado-examples-config.mjs';
import { DRIVE_OUTPUTS, DRIVES_WARNINGS, drivesProject, driveReader, readDrives } from './vivado/drives-lib.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-vivado-drives-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PART = 'xc7a35tcpg236-1';
const db = loadBitDbXc7(PART);
const index = bitIndexXc7(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(XC7_DB_DIR, `${PART}.json.gz`))).toString('utf8')));
const { board, device } = resolveBoard('basys3');
// a .bit whose outputs have the features given (featureOf(output): null for none)
const bitOf = featureOf => bitstreamXc7(fasmToFrames(db, DRIVE_OUTPUTS.filter(featureOf).map(o => `${index.raw.pins[o.pin].join('.')}.${featureOf(o)}`).join('\n')).frames, db, { now: new Date(0) });

test('the drives\' design: every drive of LVCMOS33 (4, 8, 12, 16) and LVTTL (4, 8, 12, 16, 24), and none asked, each on an IOB_Y0 and an IOB_Y1 of the Basys 3', () => {
  const asked = {};
  for (const o of DRIVE_OUTPUTS) ((asked[o.standard] ||= {})[o.drive ?? 'none'] ||= []).push(index.raw.pins[o.pin][1]);
  const both = ['IOB_Y0', 'IOB_Y1'];
  assert.deepEqual(asked, { LVCMOS33: { 4: both, 8: both, 12: both, 16: both, none: both }, LVTTL: { 4: both, 8: both, 12: both, 16: both, 24: both, none: both } });
  assert.equal(new Set(DRIVE_OUTPUTS.map(o => o.pin)).size, 22);
  // (the board's LEDs and display: outputs of the board, on 3.3 V banks)
  const outs = new Set(board.resources.filter(r => r.dir === 'out' && r.iostandard === 'LVCMOS33').flatMap(r => r.pins));
  assert.deepEqual(DRIVE_OUTPUTS.filter(o => !outs.has(o.pin)), []);
});

test('the drives\' project: its HDL compiles with no warnings, its XDC gives each port its pin, standard and drive, and Vivado\'s script builds a .bit of it', async () => {
  const { dir, project } = drivesProject(tmp, device);
  const c = compile([{ ...project.files[0], text: fs.readFileSync(path.join(dir, 'drives.vhd'), 'utf8') }]);
  assert.deepEqual(c.errors, []);
  const design = elaborate(c, 'drives');
  assert.deepEqual(design.diags, []);
  assert.deepEqual(design.top.ports.map(p => [p.name, p.dir, p.sig.t.w]), [['sw', 'in', 1], ['q', 'out', DRIVE_OUTPUTS.length]]);
  const { assignments } = readXdc(fs.readFileSync(path.join(dir, 'drives.xdc'), 'utf8'));
  assert.equal(Object.keys(assignments).length, DRIVE_OUTPUTS.length + 1);
  DRIVE_OUTPUTS.forEach((o, i) => {
    const a = assignments[`q<${i}>`] ?? assignments[`q[${i}]`];
    assert.deepEqual([a.loc, a.iostandard, a.drive ?? null], [o.pin, o.standard, o.drive], o.port);
  });
  const { generateVivadoBuild } = await import('../server/vivado.js');
  const gen = await generateVivadoBuild(project, dir, { board });
  assert.deepEqual([gen.part, gen.warnings], [PART, []]);
  const tcl = fs.readFileSync(path.join(gen.buildDir, 'run.tcl'), 'utf8');
  assert.match(tcl, /read_xdc \{drives\.xdc\}/);
  assert.match(tcl, /write_bitstream -force \{drives\.bit\}/);
  // the warning of Vivado 2025.2's log on it (the scheduled run of 2026-12-24), as drives.test.js compares it
  assert.deepEqual(vivadoWarnings(['INFO: [Synth 8-7075] Helper process launched', 'WARNING: [Synth 8-3330] design drives has an empty top module']), DRIVES_WARNINGS);
});

test('readDrives: each output\'s feature found; another one, or none, named with its pin and the drive asked', () => {
  const good = readDrives(bitOf(o => o.feature), index);
  assert.deepEqual(good.different, []);
  assert.equal(good.lines.length, 22);
  assert.equal(good.lines[6], 'V13 (LIOB33_X0Y1.IOB_Y0) LVCMOS33 16 mA: LVCMOS33.DRIVE.I16');
  assert.equal(good.lines[8], 'V3 (RIOB33_X43Y37.IOB_Y0) LVCMOS33 with no DRIVE: LVCMOS33_LVTTL.DRIVE.I12_I16');
  // openXC7's: LVCMOS33 at 16 and LVTTL at 12 (asked or not) both as I12_I16
  const openxc7 = o => (o.standard === 'LVCMOS33' ? o.drive === 16 : (o.drive ?? 12) === 12) ? 'LVCMOS33_LVTTL.DRIVE.I12_I16' : o.feature;
  assert.deepEqual(readDrives(bitOf(openxc7), index).different, [
    'V13 (LIOB33_X0Y1.IOB_Y0) LVCMOS33 16 mA: LVCMOS33_LVTTL.DRIVE.I12_I16, not LVCMOS33.DRIVE.I16',
    'V14 (LIOB33_X0Y1.IOB_Y1) LVCMOS33 16 mA: LVCMOS33_LVTTL.DRIVE.I12_I16, not LVCMOS33.DRIVE.I16',
    'W7 (RIOB33_X43Y23.IOB_Y0) LVTTL 12 mA: LVCMOS33_LVTTL.DRIVE.I12_I16, not LVCMOS33_LVTTL.DRIVE.I12_I8',
    'L1 (RIOB33_X43Y87.IOB_Y1) LVTTL 12 mA: LVCMOS33_LVTTL.DRIVE.I12_I16, not LVCMOS33_LVTTL.DRIVE.I12_I8',
    'U7 (RIOB33_X43Y11.IOB_Y0) LVTTL with no DRIVE: LVCMOS33_LVTTL.DRIVE.I12_I16, not LVCMOS33_LVTTL.DRIVE.I12_I8',
    'V5 (RIOB33_X43Y17.IOB_Y1) LVTTL with no DRIVE: LVCMOS33_LVTTL.DRIVE.I12_I16, not LVCMOS33_LVTTL.DRIVE.I12_I8']);
  // a pin with no driver
  assert.deepEqual(readDrives(bitOf(o => (o.pin === 'W6' ? null : o.feature)), index).different, ['W6 (RIOB33_X43Y23.IOB_Y1) LVTTL 16 mA: no drive feature, not LVCMOS33_LVTTL.DRIVE.I12_I16']);
});

test('driveReader on a .bit made by Project X-Ray\'s tools (blinky\'s, of the fork before #9385): its LVCMOS33 outputs\' feature, an input none', () => {
  const found = driveReader(new Uint8Array(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'packages/silinx-fpga/test/fixtures/xc7/blinky.bitstream.gz')))), index);
  for (const pin of ['U16', 'E19', 'W7', 'U2']) assert.deepEqual(found(pin), ['LVCMOS33_LVTTL.DRIVE.I12_I8'], pin);
  assert.deepEqual(found('W5'), []);
});
