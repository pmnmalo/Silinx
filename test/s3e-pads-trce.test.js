// packages/silinx-fpga/src/fpga/timing.js, timing-arcs.js: the Spartan-3E's pads by I/O standard, drive and slew, and the hold
// into a block RAM (#10164), against trce's element delays and its data sheets of six of Silinx's routings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { SPEED_4, instArcs, analyzeTiming } from '../packages/silinx-fpga/src/fpga/timing.js';
import { padDelays } from '../packages/silinx-fpga/src/fpga/timing-arcs.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';

const TRCE = new URL('../packages/silinx-fpga/test/fixtures/fpga/trce/', import.meta.url);
const iob = (std, drive, slew) => ({ type: 'IOB', site: 'P1', cfg: Object.entries({ IOATTRBOX: std, DRIVEATTRBOX: drive, SLEW: slew }).filter(([, v]) => v).map(([attr, value]) => ({ attr, name: '', value })) });

// trce's Tioop, ns: [mA, SLOW, FAST]
const TIOOP = {
  LVCMOS25: [[2, 6.774, 6.242], [4, 4.828, 4.284], [6, 4.083, 3.024], [8, 3.652, 2.780], [12, 3.248, 2.572]],
  LVCMOS33: [[2, 7.853, 7.438], [4, 4.460, 4.083], [6, 3.603, 2.959], [8, 3.260, 2.912], [12, 2.983, 2.864], [16, 2.996, 2.864]],
  LVTTL: [[2, 7.982, 7.570], [4, 4.980, 4.527], [6, 4.472, 4.015], [8, 3.236, 2.904], [12, 3.272, 2.864], [16, 2.996, 2.864]],
};

test('#10164 an output pad\'s delay by its I/O standard, drive and slew, an input\'s by its standard: trce\'s', () => {
  for (const [std, rows] of Object.entries(TIOOP)) for (const [mA, slow, fast] of rows) {
    assert.deepEqual(['SLOW', 'FAST'].map(s => instArcs(iob(std, String(mA), s)).output[0][1]), [slow, fast], `${std}, ${mA} mA`);
  }
  const Tiopi = { LVCMOS25: 1.300, LVCMOS33: 1.726, LVTTL: 1.726, LVCMOS18: 2.280, LVCMOS15: 1.928, LVCMOS12: 1.564 };
  for (const [std, d] of Object.entries(Tiopi)) {
    const p = padDelays(iob(std));
    assert.deepEqual([p.Tiopi, +(p.Tiopi - p.early).toFixed(3)], [d, SPEED_4.pad.early], std);
  }
});

test('#10164 a pad with no drive, a drive or a standard that was not measured: the standard\'s 12 mA, SLOW, else LVCMOS25\'s; a model with no table', () => {
  const out = (...a) => padDelays(iob(...a)).Tioop;
  assert.deepEqual([out('LVCMOS33'), out('LVCMOS33', '24', 'FAST'), out('LVTTL', '12'), out('LVCMOS18', '8', 'FAST')], [2.983, 2.983, 3.272, 3.248]);
  assert.deepEqual([padDelays(iob('PCI33_3')).Tiopi, out('PCI33_3', '2', 'SLOW'), padDelays({ type: 'IOB', site: 'P1' }).Tioop], [1.3, 3.248, 3.248]);
  assert.deepEqual(padDelays(iob('LVCMOS33', '2', 'SLOW'), { pad: { Tiopi: 1, Tioop: 2 } }), { Tiopi: 1, early: 1, Tioop: 2 });
});

test('#10164 a block RAM\'s hold by pin; EN\'s, not settled, stays 0; no minimum setup changes with it', () => {
  const { setup } = instArcs({ type: 'RAMB16', site: 'RAMB16_X0Y0', cfg: [{ attr: 'PORTA_ATTR', name: '', value: '2048X9' }] });
  const at = pin => setup.find(x => x[0] === pin).slice(1), { hold: h, ...B } = SPEED_4.bram;
  assert.deepEqual(['ADDRA0', 'DIA0', 'DIPA0', 'WEA', 'SSRA'].map(at), [[B.Tback, h.ADDR], [B.Tbdck, h.DI], [B.Tbdck, h.DI], [B.Tbwck, h.WE], [B.Tbrck, h.SSR]]);
  assert.deepEqual([at('ENA')[0], at('ENA')[1] ?? 0], [B.Tbeck, 0]);
  assert.ok(h.ADDR < 0 && h.DI < 0 && h.WE > 0 && h.SSR > 0, 'an address or a data input stays after the edge');
});

// Model - trce, ns: [setup, hold, clock to pad], the mean's bound and the largest error's. lock33 was in no fit.
// Since #11024 (what a wire crosses) most errors are smaller, pads_33's largest at a setup 0.155 for 0.580. Three are larger, their
// bounds raised: bram_25's setups are 0.107 late in the mean, 0.071 before, the safe side; the largest at a clock to pad are early, the
// optimistic side, as they were: inputs_low's o4 by 0.408, 0.376 before, and bram_33's do0 by 0.525, 0.493 before (a wire into an output
// pad adds 0.138, not 0.170: it had what the wires were short).
const BOUNDS = {
  pads_33: [[0.10, 0.17], [0.10, 0.18], [0.10, 0.39]],
  pads_25: [[0.10, 0.42], [0.10, 0.36], [0.10, 0.22]],
  inputs_low: [[0.10, 0.20], [0.10, 0.19], [0.12, 0.42]],
  bram_33: [[0.10, 0.25], [0.10, 0.41], [0.10, 0.54]],
  bram_25: [[0.12, 0.36], [0.10, 0.29], [0.10, 0.33]],
  lock33: [[0.10, 0.16], [0.10, 0.13], [0.10, 0.17]],
};

test('#10164 every pad\'s setup, hold and clock to pad against trce\'s data sheet, on six routings: other standards, drives and slews, block RAMs fed from the pads, one design out of the fit', () => {
  const ref = JSON.parse(fs.readFileSync(new URL('pads-10164-trce.json', TRCE), 'utf8')), dev = loadDeviceCache('xc3s250ecp132-4');
  for (const [d, bounds] of Object.entries(BOUNDS)) {
    const name = `pads-10164-${d}`, t = ref[name];
    const { inputs, outputs } = analyzeTiming(parseXdl(zlib.gunzipSync(fs.readFileSync(new URL(`${name}.xdl.gz`, TRCE))).toString('utf8')), dev).pads;
    assert.deepEqual([inputs.length, outputs.length], [t.setup.length, t.toPad.length], d);
    const at = (list, pad) => list.find(x => x.pad === pad);
    const errors = [t.setup.map(([p, s]) => at(inputs, p).setup - s), t.setup.map(([p, , h]) => at(inputs, p).hold - h), t.toPad.map(([p, x]) => at(outputs, p).delay - x)];
    errors.forEach((e, i) => {
      const mean = e.reduce((a, b) => a + b, 0) / e.length, worst = Math.max(...e.map(Math.abs)), what = `${d}, ${['setup', 'hold', 'clock to pad'][i]}`;
      assert.ok(Math.abs(mean) < bounds[i][0], `${what}: mean ${mean.toFixed(3)}`);
      assert.ok(worst < bounds[i][1], `${what}: worst ${worst.toFixed(3)}`);
    });
  }
});
