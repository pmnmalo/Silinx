// The Spartan-6's constant sources (packages/silinx-fpga/src/fpga/s6/tieoffs.js, #729, #730): the TIEOFF a site pin is
// tied from, as ISE ties it. #7338: an output pad beside the memory controller is not tied through the MCB's own wires
// (IOI_MCB_OUTP_M into its OLOGIC2: no bits in the bit database, left out of nextpnr's chip database, which then cannot
// route it: the traffic example's LED on the Mimas V2's N15).
import test from 'node:test';
import assert from 'node:assert/strict';
import { tieoffFor } from '../packages/silinx-fpga/src/fpga/s6/tieoffs.js';
import { s6Device } from './s6-lib.mjs';

test('#7338 a pad beside the memory controller: no TIEOFF through the MCB\'s wires; a 0 from a LUT, a 1 from its I/O tile\'s switch box', () => {
  // N15 (the Mimas V2's LED2) is in RIOB_X16Y11, beside MCB_INT_DQI_X16Y11, whose MCB_GND reached the pad in 5 switches
  const lx9 = s6Device('xc6slx9csg324-3').device;
  assert.equal(tieoffFor(lx9, lx9.sitePinNode('N15', 'O'), 'gnd'), null);
  assert.match(tieoffFor(lx9, lx9.sitePinNode('N15', 'O'), 'vcc').tile, /^IOI_INT_/);
  // every pad of the two parts (before: 6 tied to 0 and 3 to 1 through an MCB tile's on each): a 0 from no TIEOFF (the
  // GND_WIRE does not reach the I/O logic: xdl.js's free LUT), a 1 from the I/O tile's switch box
  for (const [part, n] of [['xc6slx9csg324-3', 200], ['xc6slx16csg324-3', 244]]) {
    const { device } = s6Device(part);
    const pads = device.sites().filter(s => /^IOB[MS]$/.test(s.type) && device.sitePinNode(s.name, 'O') >= 0);
    assert.equal(pads.length, n, part);
    const tiles = power => new Set(pads.map(s => tieoffFor(device, device.sitePinNode(s.name, 'O'), power)?.tile.replace(/_X\d+Y\d+$/, '')));
    assert.deepEqual([...tiles('gnd')], [undefined], part);
    assert.deepEqual([...tiles('vcc')].sort(), ['IOI_INT', 'LIOI_INT'], part);
  }
});

test('a slice\'s pin: the TIEOFF of its switch box, in a few switches', () => {
  const { device } = s6Device('xc6slx9csg324-3');
  const t = tieoffFor(device, device.sitePinNode('SLICE_X10Y20', 'A1'), 'vcc');
  assert.deepEqual([t.tile, t.pin, t.hops], ['INT_X8Y20', 'HARD1', 3]);
  assert.match(tieoffFor(device, device.sitePinNode('SLICE_X10Y20', 'A1'), 'gnd').pin, /^HARD0$/);
});
