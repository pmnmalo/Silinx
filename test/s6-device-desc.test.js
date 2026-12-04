// The device descriptions of the Spartan-6 boards' parts (#723: packages/silinx-fpga/devices/xc6slx16csg324-3.json.gz,
// xc6slx45csg324-3.json.gz, Silinx's packed graphs computed from ISE's device reports on night 1; #7066: the Mimas V2's
// xc6slx9csg324-3.json.gz, from night 0's): they load, their tiles and PIPs are the reports'
// (packages/silinx-fpga/research/s6/measured/night1.json, night0-xc6slx9.json), their sites by type the reports' and DS160's,
// every pin of the Nexys3 and the Atlys a bonded pad, a switch from a slice's COUT to the CIN of the slice above.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { findDeviceGraph, shippedDevicePath, loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { resolveBoard } from '../server/devices.js';
import { S6_DEVICES } from '../packages/silinx-fpga/src/fpga/s6/bitstream.js';
import { gridColumns, gridMajors } from '../packages/silinx-fpga/research/s6/columns6.mjs';

const measured = f => JSON.parse(fs.readFileSync(new URL(`../packages/silinx-fpga/research/s6/measured/${f}`, import.meta.url), 'utf8'));
const night1 = measured('night1.json'), night0 = measured('night0-xc6slx9.json');
const PARTS = [
  // part, board, DS160's slices and the package's user I/O, the record of its device report (the part as it was measured),
  // the least carry links a SLICEL has to the slice above
  { part: 'xc6slx16csg324-3', board: 'nexys3', slices: 2278, io: 232, record: night1, measuredAs: 'xc6slx16-csg324-3', chains: 500 },
  { part: 'xc6slx45csg324-3', board: 'atlys', slices: 6822, io: 218, record: night1, measuredAs: 'xc6slx45-csg324-3', chains: 500 },
  // (the graph is the speed grade's any: the Mimas V2's -2 report is shipped as the others, -3)
  { part: 'xc6slx9csg324-3', board: 'mimas-v2', slices: 1430, io: 200, record: night0, measuredAs: 'xc6slx9-csg324-2', chains: 300 },
];

for (const { part, board, slices, io, record, measuredAs, chains: least } of PARTS) {
  test(`${part} (${board}): shipped, its tiles, PIPs and sites the device report's, DS160's slices and user I/O`, () => {
    assert.equal(findDeviceGraph(part), shippedDevicePath(part));
    const d = loadDeviceCache(part);
    const report = record.parts[measuredAs].report;
    assert.equal(d.tileCount, report.summary.tiles);
    assert.equal(d.sites().length, report.summary.sites);
    // (every site type's count as the report has it)
    const byType = {};
    for (const s of d.sites()) byType[s.type] = (byType[s.type] || 0) + 1;
    assert.deepEqual(byType, report.sites);
    assert.equal(byType.SLICEX + byType.SLICEL + byType.SLICEM, slices);
    assert.equal(byType.SLICEX, byType.SLICEL + byType.SLICEM, 'half the slices are SLICEX');
    assert.equal(d.sites().filter(s => /^IOB/.test(s.type) && s.bonded === 1).length, io);
    let pips = 0;
    for (let k = 0; k < d.tileCount; k++) pips += d.templates[d.tileTemplate[k]].flags.length;
    assert.equal(pips, report.summary.numpips);
  });

  test(`${part}: every pin of the ${board} a bonded pad; a switch from a SLICEL's COUT to the CIN of the slice above`, () => {
    const d = loadDeviceCache(part);
    const pins = resolveBoard(board).resources.flatMap(r => r.pins);
    assert.ok(pins.length > 50);
    assert.deepEqual(pins.filter(n => { const s = d.site(n); return !s || !/^IOB/.test(s.type) || s.bonded !== 1; }), []);
    let chains = 0;
    for (const s of d.sites('SLICEL')) {
      const [, x, y] = /^SLICE_X(\d+)Y(\d+)$/.exec(s.name);
      const up = d.site(`SLICE_X${x}Y${+y + 1}`);
      if (!up || !/^SLICE[LM]$/.test(up.type)) continue;
      // (the carry goes up by a switch of the slice's own tile: XL_COUT -> XL_COUT_N, the CIN of the slice above)
      const cin = d.sitePinNode(up.name, 'CIN');
      let found = false;
      d.forEachPip(d.sitePinNode(s.name, 'COUT'), to => { if (to === cin) found = true; });
      assert.ok(found, s.name);
      chains++;
    }
    assert.ok(chains > least, `${chains}`);
  });
}

test('the configuration columns from the grid (#7066): the XC6SLX16\'s and XC6SLX45\'s measured ones, and the XC6SLX9\'s', () => {
  for (const { part } of PARTS) assert.deepEqual(gridColumns(loadDeviceCache(part)), S6_DEVICES[part.match(/^xc6slx\d+/)[0]].columns, part);
  // the kinds: the XC6SLX9's one DSP48A1 column and two of block RAM, its clock column's major; the XC6SLX45's GTP-fed DSP48A1 column
  const kinds = part => gridMajors(loadDeviceCache(part)).map(m => m.kind);
  assert.deepEqual(kinds('xc6slx9csg324-3'), ['IO', 'XM', 'XL', 'BRAM', 'XM', 'XL', 'DSP', 'XM', 'CENTER', 'XM', 'XL', 'XM', 'XL', 'BRAM', 'XM', 'XL', 'IO']);
  assert.equal(kinds('xc6slx45csg324-3').filter(k => k === 'DSP_GTP').length, 1);
  assert.equal(kinds('xc6slx16csg324-3').filter(k => k === 'DSP').length, 2);
});
