// A Spartan-6 output pad's drive in the bitstream, by its I/O standard and drive together (#10865,
// packages/silinx-fpga/src/fpga/s6/pad-drives.js): ISE's bits for each pair, on every pad of the three parts; the pairs
// measured alone in October, in the bit databases, as the reference of their own.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DRIVE_FIELD, PAD_DRIVES, driveBits, padFeatsS6 } from '../packages/silinx-fpga/src/fpga/s6/pad-drives.js';
import { predictIob, padBit } from '../packages/silinx-fpga/src/fpga/s6/bitgen.js';
import { iosWithoutBits } from '../packages/silinx-fpga/src/open-flow-nextpnr.js';
import { s6Sites } from '../packages/silinx-fpga/src/fpga/s6/sites.js';
import { refusedDrives, settingsOf } from '../packages/silinx-fpga/research/s6/ana-iob-pairs6.mjs';
import { iobSettings, iobPairs, iobDesign, bondedPads } from '../packages/silinx-fpga/research/s6/gen-iob6.mjs';
import { runFlow, loadDeviceCache, loadBitDbS6, yosysNode, nextpnrS6Node } from '../packages/silinx-fpga/src/node.js';
import { s6Device } from './s6-lib.mjs';

const db = d => JSON.parse(fs.readFileSync(new URL(`../packages/silinx-fpga/bitdb/s6/${d}-iob.json`, import.meta.url), 'utf8'));
const cfg = s => iobSettings(s, 'p').split(' ').map(x => { const [attr, name, value] = x.split(':'); return { attr, name, value }; });
/** A pad's bits set, after its first output bit. */
const offsets = (pad, bits) => { const at = x => { const [f, b] = x.split(',').map(Number); return f * 1040 + b; }, first = at(padBit(pad, 0)); return [...bits].map(x => at(x) - first).sort((a, b) => a - b); };

test('#10865 an LVCMOS33 output of 8 mA has the bits ISE gives the pair, as LVTTL\'s, LVCMOS18\'s and the others\'', () => {
  const pad = db('xc6slx9').pads.P15;   // the Mimas V2's first LED
  const of = s => { const p = predictIob(pad, cfg(s), { routed: false }); assert.deepEqual(p.unknown, []); return offsets(pad, p.bits); };
  // (ISE's, read in its bitstreams; it was [0, 9, 10, 13, 14, 46]: LVCMOS25's 8 mA moved to LVCMOS33)
  assert.deepEqual(of({ std: 'LVCMOS33', drive: 8, slew: 'FAST' }), [0, 9, 10, 13, 14, 47]);
  assert.deepEqual(of({ std: 'LVCMOS33', drive: 2 }), [0, 27, 29, 30, 32, 45]);
  assert.deepEqual(of({ std: 'LVTTL', drive: 8, slew: 'QUIETIO' }), [0, 10, 11, 14, 15, 45, 46]);
  assert.deepEqual(of({ std: 'LVCMOS18', drive: 16 }), [0, 2, 26, 27, 30, 32, 44, 46]);
  assert.deepEqual(of({ std: 'LVCMOS15', drive: 8 }), [0, 2, 29, 30, 44, 47, 48]);
  assert.deepEqual(of({ std: 'LVCMOS12', drive: 8 }), [0, 2, 43, 45]);
  // the defaults of LVCMOS15 and LVCMOS12, 12 mA (they had the bits of 6 mA), and 24 mA
  assert.deepEqual(of({ std: 'LVCMOS15' }), [0, 2, 28, 29, 43, 45, 46, 47, 48]);
  assert.deepEqual(of({ std: 'LVCMOS12' }), [0, 2, 28, 32, 43, 44, 45, 46, 47, 48]);
  assert.deepEqual(of({ std: 'LVCMOS33', drive: 24 }), [0, 26, 29, 30, 31, 44, 48]);
});

test('#10865 on every pad of the three parts, the settings the databases have measured alone are the table\'s', () => {
  for (const d of ['xc6slx9', 'xc6slx16', 'xc6slx45']) for (const [name, pad] of Object.entries(db(d).pads)) {
    const alone = v => { const bits = new Set(pad.base); if (v) { for (const x of pad.variants[v].clear) bits.delete(x); for (const x of pad.variants[v].set) bits.add(x); } return offsets(pad, bits); };
    const want = (std, mA) => [0, ...driveBits(std, mA)].sort((a, b) => a - b);
    assert.deepEqual(alone(null), want('LVCMOS25', 12), `${d} ${name}`);
    for (const mA of [2, 4, 6, 8, 16]) assert.deepEqual(alone(`drive${mA}`), want('LVCMOS25', mA), `${d} ${name} ${mA} mA`);
    // (LVCMOS15 and LVCMOS12 were measured at 6 mA: gen-iob6.mjs)
    for (const [std, mA] of [['LVCMOS33', 12], ['LVTTL', 12], ['LVCMOS18', 12], ['LVCMOS15', 6], ['LVCMOS12', 6]]) assert.deepEqual(alone(`out${std}`), want(std, mA), `${d} ${name} ${std}`);
  }
});

test('#10865 each standard\'s drives are different bits, all of the drive\'s field; a pair not measured is refused by name', () => {
  for (const [std, of] of Object.entries(PAD_DRIVES)) {
    assert.equal(new Set(Object.values(of).map(String)).size, Object.keys(of).length, std);
    for (const bits of Object.values(of)) assert.ok(bits.every(b => DRIVE_FIELD.includes(b)), std);
  }
  assert.equal(driveBits('LVCMOS33', 32), null);
  assert.equal(driveBits('SSTL2_I', 12), null);
  assert.deepEqual(predictIob(db('xc6slx16').pads.U16, cfg({ std: 'LVCMOS33', drive: 32 })).unknown, ['LVCMOS33 drive 32 mA']);
});

test('gen-iob6 --pairs: the settings together, a design\'s standards of one voltage, the pairs of the side banks alone', () => {
  const pads = bondedPads(s6Device('xc6slx16csg324-3').device), v = iobPairs(), count = s => (s.match(/^inst /gm) || []).length;
  assert.equal(Object.keys(v).length, 35);
  const sweep = iobDesign('p', pads, v['sweep-33']);
  assert.equal(count(sweep), 232);
  assert.deepEqual([...new Set(sweep.match(/OSTANDARD::\w+/g))].sort(), ['OSTANDARD::LVCMOS33', 'OSTANDARD::LVTTL']);
  assert.equal(new Set(sweep.match(/DRIVEATTRBOX::\d+ OUSED::0 SLEW::\w+/g)).size, 18, 'six drives, three slews');
  assert.equal(count(iobDesign('p', pads, v['sides-LVCMOS15-12'])), pads.filter(p => /^[LR]IOB/.test(p.tile)).length);
  assert.match(iobDesign('p', pads, v['inoutpull-PULLUP']), /PULLTYPE::PULLUP SLEW::SLOW SUSPEND::3STATE TUSED::0/);
});

test('#10865 the drives ISE has not in the top and bottom banks: refused by the port, the drive and the bank, with what works', () => {
  const pads = s6Sites(s6Device('xc6slx16csg324-3').device).pads, feats = padFeatsS6(pads);
  assert.deepEqual([pads.get('D4').bank, pads.get('C18').bank, pads.get('V3').bank, pads.get('C2').bank], [0, 1, 2, 3]);
  const said = (loc, iostandard, drive, mode = 'O') => iosWithoutBits([{ name: 'y', loc, iostandard, mode, ...(drive ? { drive } : {}) }], [], feats);
  assert.deepEqual(said('D4', 'LVCMOS15'), ['y: DRIVE = 12 (the default) at LVCMOS15 in bank 0: 2, 4, 6 or 8 mA only there, as in ISE; 12 mA in bank 1 or 3']);
  assert.deepEqual(said('V3', 'LVCMOS12', '8', 'IO'), ['y: DRIVE = 8 at LVCMOS12 in bank 2: 2, 4 or 6 mA only there, as in ISE; 8 mA in bank 1 or 3']);
  assert.deepEqual(said('V3', 'LVCMOS25', '24'), ['y: DRIVE = 24 at LVCMOS25 in bank 2: 2, 4, 6, 8, 12 or 16 mA only there, as in ISE; 24 mA in bank 1 or 3']);
  // (each at the bank's most, and any in the side banks; 3.3 V anywhere; an input has no drive)
  const none = [['D4', 'LVCMOS15', '8'], ['V3', 'LVCMOS12', '6'], ['D4', 'LVCMOS18', '16'], ['D4', 'LVCMOS33', '24'], ['V3', 'LVTTL', '24'], ['C18', 'LVCMOS15'], ['C2', 'LVCMOS12'], ['C2', 'LVCMOS15', '16'], ['D4']];
  for (const x of none) assert.deepEqual(said(...x), [], x.join(' '));
  assert.deepEqual(said('D4', 'LVCMOS15', undefined, 'I'), []);
  // no LOC: nextpnr could give it any bank's pad
  const free = (iostandard, drive) => iosWithoutBits([], [{ name: 'y', iostandard, mode: 'O', drive }], feats);
  assert.deepEqual(free('LVCMOS15'), ['y: DRIVE = 12 (the default) at LVCMOS15 with no LOC: 12 mA only on a pad of bank 1 or 3, as in ISE: give it a LOC there, or 2, 4, 6 or 8 mA']);
  assert.deepEqual([...free('LVCMOS15', '8'), ...free('LVCMOS33', '24'), ...free()], []);
  // the bitstream's own check, for a design placed before
  const pad = db('xc6slx16').pads.D4;
  assert.deepEqual(predictIob(pad, cfg({ std: 'LVCMOS15' }), { bank: 0 }).unknown, ['LVCMOS15 drive 12 mA in bank 0']);
  assert.deepEqual(predictIob(pad, cfg({ std: 'LVCMOS15', drive: 8 }), { bank: 0 }).unknown, []);
});

test('ana-iob-pairs6: what a .blog refuses, by standard, drive and bank; a pad\'s settings in a line', () => {
  const blog = 'ERROR:Bitgen - Could not find programming information for I/O standard LVCMOS12\n   drive=8, slew=S, master=*, diffterm=*, bank 2.  The programming of the output\n   buffers will not be correct.\nSaving bit stream in "x.bit".\n';
  assert.deepEqual([...refusedDrives(blog)], ['LVCMOS12 8 2']);
  assert.equal(refusedDrives('Saving bit stream in "x.bit".\n').size, 0);
  assert.equal(settingsOf(cfg({ std: 'LVCMOS33', drive: 8, slew: 'FAST', pull: 'PULLUP' })), 'out LVCMOS33 8 FAST PULLUP');
  assert.equal(settingsOf(cfg({ dir: 'in', istd: 'LVCMOS18' })), 'in LVCMOS18');
  assert.equal(settingsOf(cfg({ dir: 'inout' })), 'inout LVCMOS25 12 SLOW');
  assert.equal(settingsOf(cfg({ tri: true })), 'tri LVCMOS25 12 SLOW');
});

test('#10865 the flow, a drive with no bits measured: refused before the placement by its port, with those that work; a warning when it makes no bitstream', { timeout: 300000 }, async () => {
  const part = 'xc6slx16csg324-3', device = loadDeviceCache(part), db = loadBitDbS6(part);
  const run = async (steps, y) => {
    const lines = [], files = {};
    const r = await runFlow({ top: 't', part, device: 'xc6slx16', pkg: 'csg324', family: 'spartan6', steps, seed: 1, effort: 1, startupClk: 'JtagClk' }, {
      log: l => lines.push(String(l)), sources: () => [{ path: 't.v', lang: 'verilog', text: 'module t(input a, output y);\n  assign y = ~a;\nendmodule\n' }],
      ucf: `NET "a" LOC = "T10" | IOSTANDARD = LVCMOS33 ;\nNET "y" LOC = "U16" | ${y} ;\n`, ucfName: 't.ucf', device: () => device, bitDb: () => db, yosys: yosysNode,
      nextpnr: { spartan6: nextpnrS6Node() }, write: (n, d) => { files[n] = d; return n; }, read: n => files[n] ?? null, save: () => {},
    });
    return { ok: r.ok, lines: lines.map(l => l.trim()), files };
  };
  const all = ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'], said = 'y: DRIVE = 32 at LVCMOS33: 2, 4, 6, 8, 12, 16 or 24 mA only';
  const bit = await run(all, 'IOSTANDARD = LVCMOS33 | DRIVE = 32');
  assert.equal(bit.ok, false);
  assert.deepEqual(bit.lines.slice(bit.lines.findIndex(l => /^ERROR/.test(l))), [
    'ERROR:Silinx - 1 I/O(s) of an I/O standard or a drive that is not in the bit database: no bitstream', said,
    'Give them an I/O standard and a drive of the list in the constraints (UCF), with the VCCO of their bank.', '=== SILINX FAILED par (exit 1) ===']);
  assert.ok(!Object.keys(bit.files).some(n => /routed\.xdl$|\.bit$/.test(n)));
  assert.deepEqual(bit.lines.filter(l => /warning/i.test(l)), []);
  const par = await run(all.slice(0, 4), 'IOSTANDARD = LVCMOS33 | DRIVE = 32');
  assert.ok(par.ok, par.lines.join('\n'));
  assert.deepEqual(par.lines.filter(l => /WARNING|ERROR/.test(l)), [`WARNING:Place - ${said} in the Silinx toolchain's bit database: the bitstream cannot be made`]);
  // (one of the table's: a bitstream, no warning)
  const good = await run(all, 'IOSTANDARD = LVCMOS33 | DRIVE = 8 | SLEW = FAST');
  assert.ok(good.ok, good.lines.join('\n'));
  assert.deepEqual(good.lines.filter(l => /WARNING|ERROR/.test(l)), []);
  assert.ok(Object.keys(good.files).some(n => /\.bit$/.test(n)));
});
