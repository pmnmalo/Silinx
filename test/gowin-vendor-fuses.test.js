// Where the Gowin's .fs departs from Apicula 0.32 as Gowin's tools write it: the voltage of a bank with LVDS or tristate outputs (#11454,
// place.js), an rPLL's output divider of 32 (#11461, pll-osc.js), the constant byte enables of two-port block RAMs and the GW1NZ-1's block RAM
// attributes (#11463, bsram-dsp.js). The reference is Apicula's gowin_pack at 2b32dffbbb0c, run on the same routed designs
// (fixtures/gowin-pack/apicula-2b32dffb-fuses.json): of the fuses that differ from Apicula 0.32's in these cells, those it sets and those it
// leaves clear, read back from the .fs. No real board was tried.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build, database, sha } from './gowin-pack-lib.mjs';
import { readFs, tileFuses } from './gowin-fs-lib.mjs';
import { pllAttrs } from '../packages/silinx-fpga/src/fpga/gowin/pll-osc.js';
import { bsramAttrs } from '../packages/silinx-fpga/src/fpga/gowin/bsram-dsp.js';
import { DESIGNS, lvds, T9, X, OUT, PASS } from './fixtures/gowin-pack/designs-vendor.mjs';

const { designs: REF } = JSON.parse(fs.readFileSync(new URL('./fixtures/gowin-pack/apicula-2b32dffb-fuses.json', import.meta.url), 'utf8'));
const N9 = { device: 'gw1nr-9c', pkg: 'qn88', speed: '-6', chip: 'GW1N-9C' };
const warnings = log => log.filter(l => /warning/i.test(l));

test('every design has its reference, every reference its design', () => assert.deepEqual(Object.keys(DESIGNS).sort(), Object.keys(REF).sort()));

describe('the fuses Gowin\'s tools set and Apicula 0.32 does not, as Apicula 2b32dffb sets them', { concurrency: 2 }, () => {
  for (const [name, d] of Object.entries(DESIGNS)) test(name, { timeout: 120000 }, async () => {
    const part = d.part ?? N9, { r, log, files } = await build(d.top ?? 't', d, part), db = await database(part.chip);
    assert.ok(r.ok, r.error);
    assert.deepEqual(warnings(log), d.warnings ?? []);
    assert.equal(sha(files['open/routed.json']), REF[name].routed, 'the routed design is not the reference\'s');
    const read = readFs(files[`${d.top ?? 't'}.fs`], db);
    for (const [tile, { set, clear }] of Object.entries(REF[name].tiles)) {
      const [, row, col] = /^R(\d+)C(\d+)$/.exec(tile).map(Number), own = tileFuses(read, db, row, col);
      assert.deepEqual([set.filter(f => !own.has(f)), clear.filter(f => own.has(f))], [[], []], tile);
    }
  });
});

test('#11454 an LVDS output in a bank at a lower voltage: refused, both named, whatever their order; at a higher one, taken', async () => {
  const refused = async (cst, text = lvds('TLVDS_OBUF', OUT, PASS)) => { const { r, log } = await build('t', { text, cst }); assert.equal(r.ok, false); assert.deepEqual(warnings(log), []); return r.error; };
  const message = (volts, std) => new RegExp(`gowin_pack: bank \\d is at ${volts} V, its output IOR5A's \\(${std}\\), and its LVDS output IOR11A needs 2\\.5 V: set IO_TYPE=LVCMOS25 on the bank's other outputs, or move them to another bank$`);
  assert.match(await refused(T9 + X), message('1\\.8', 'LVCMOS18'));
  assert.match(await refused(`${T9}${X}IO_PORT "o" IO_TYPE=LVCMOS12;\n`), message('1\\.2', 'LVCMOS12'));
});

test('#11461 only a static output divider of 32 has the setting', async () => {
  const db = await database(), codes = p => [...pllAttrs(db, 'GW1N-9C', { FCLKIN: '27', IDIV_SEL: '11', FBDIV_SEL: '10', ...p })];
  const sftdly = db.logicinfo.get('PLL').get('44,1');
  assert.ok(sftdly > 0);
  assert.ok(codes({ ODIV_SEL: '100000' }).includes(sftdly));
  assert.ok(!codes({ ODIV_SEL: '110000' }).includes(sftdly));
  assert.ok(!codes({ ODIV_SEL: '100000', DYN_ODIV_SEL: 'true' }).includes(sftdly));
});

test('#11463 the byte enables\' mark by the ports\' widths, for constants alone; the GW1NZ-1\'s attributes in its SP and SDP alone', async () => {
  const db = await database(), nz = await database('GW1NZ-1'), info = d => d.logicinfo.get('BSRAM'), bin = n => n.toString(2);
  // (Apicula's numbers of the attributes and of ENABLE, by name)
  const { ATTRIDS: { bsram } } = await import('../packages/silinx-fpga/src/fpga/gowin/attrids.js');
  const attrs = (typ, parms, open = [], d = db, device = 'GW1N-9C') => bsramAttrs({ db: d, device, isConst: w => !open.includes(w) }, { connections: Object.fromEntries(['AD', 'ADA', 'ADB'].flatMap(a => [0, 1, 2, 3].map(k => [`${a}${k}`, [`${a}${k}`]]))) }, typ, parms);
  const marks = (typ, w0, w1, open) => { const s = attrs(typ, { BIT_WIDTH_0: bin(w0), BIT_WIDTH_1: bin(w1) }, open); return ['A', 'B'].filter(p => ['BEHB', 'BELB'].every(e => s.has(info(db).get(`${bsram.ids[`${typ}${p}_${e}`]},${bsram.vals.ENABLE}`)))).join(''); };
  for (const [a, b, want] of [[16, 1, 'A'], [16, 2, 'A'], [16, 4, 'A'], [16, 8, 'A'], [16, 16, 'AB'], [16, 32, 'AB'], [18, 9, 'A'], [18, 18, 'AB'], [18, 36, 'AB'], [8, 16, ''], [32, 32, 'AB']]) assert.equal(marks('SDP', a, b), want, `SDPB ${a} / ${b}`);
  assert.equal(marks('SDP', 16, 16, ['ADA1']), '');
  assert.deepEqual([marks('DP', 16, 16), marks('DP', 18, 18), marks('DP', 16, 16, ['ADA0']), marks('DP', 16, 16, ['ADB0']), marks('DP', 16, 8), marks('DP', 8, 16), marks('DP', 8, 8)], ['AB', 'AB', 'B', 'A', '', '', '']);
  const seven = (typ, parms, d, device) => { const s = attrs(typ, parms, [], d, device); return [86, 87, 88, 89, 90, 91, 92].filter(k => s.has(info(nz).get(`${k},16`))).length; };
  const one = { BIT_WIDTH: bin(8) }, two = { BIT_WIDTH_0: bin(8), BIT_WIDTH_1: bin(8) };
  assert.deepEqual([seven('SP', { ...one }, nz, 'GW1NZ-1'), seven('SDP', { ...two }, nz, 'GW1NZ-1'), seven('DP', { ...two }, nz, 'GW1NZ-1'), seven('ROM', { ...one }, nz, 'GW1NZ-1'), seven('SP', { ...one }, db, 'GW1N-9C')], [7, 7, 0, 0, 0]);
});
