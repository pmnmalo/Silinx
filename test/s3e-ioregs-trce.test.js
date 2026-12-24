// packages/silinx-fpga/src/fpga/timing.js, timing-arcs.js, core/sim-model.js: the Spartan-3E's registers in the IOBs (#10164), against
// trce's element delays, periods and ISE's own connection delays of eight of Silinx's routings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { SPEED_4, analyzeTiming, instArcs, routedDelays, timingGraph } from '../packages/silinx-fpga/src/fpga/timing.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { postParModels } from '../core/sim-model.js';
import { parseSdf } from '../core/sdf.js';
import { sdfPeriod } from './timesim-lib.mjs';

const TRCE = new URL('../packages/silinx-fpga/test/fixtures/fpga/trce/', import.meta.url);
const ref = JSON.parse(fs.readFileSync(new URL('ioregs-10164-trce.json', TRCE), 'utf8')), dev = loadDeviceCache('xc3s250ecp132-4');
const NAMES = ['ioreg_in', 'ioreg_out', 'ioreg_ddr', 'ioreg_second', 'held_bus'], NEXT = ['next_ddr', 'next_second', 'next_ctl'];
const design = n => parseXdl(zlib.gunzipSync(fs.readFileSync(new URL(`ioregs-10164-${n}.xdl.gz`, TRCE))).toString('utf8'));
const iob = o => ({ type: 'IOB', site: 'P1', cfg: Object.entries(o).map(([attr, value]) => ({ attr, name: '', value })) });
// (a design's pads as its top's ports, one bit each)
const pads = d => d.insts.filter(i => i.cfg.some(c => c.attr === 'PAD')).map(i => ({ name: i.name, dir: i.cfg.some(c => c.attr === 'OMUX') ? 'out' : 'in', bits: [{ name: i.name, index: 0 }] }));
const periods = clocks => clocks.map(c => c.period).sort((a, b) => b - a);

test('#10164 an IOB\'s registers: trce\'s clock to out and setups, the enable\'s and the synchronous set / reset\'s at each register\'s clock pin', () => {
  const i = instArcs(iob({ IFF1: '#FF', IFF2: '#FF', ICEINV: 'ICE', ISR_USED: '0', IFFATTRBOX: 'SYNC' }));
  assert.deepEqual(i.clkToOut, [['IQ1', 0.508], ['IQ2', 0.508]]);
  assert.deepEqual(i.setup, [['ICE', 0.737, undefined, 'ICLK1'], ['SR', 1.259, undefined, 'ICLK1'], ['ICE', 0.737, undefined, 'ICLK2'], ['SR', 1.259, undefined, 'ICLK2']]);
  const o = instArcs(iob({ OFF1: '#FF', OFF2: '#FF', TFF1: '#FF', OCEINV: 'OCE', TCEINV: 'TCE', OSR_USED: '0', TSR_USED: '0', OFFATTRBOX: 'SYNC', TFFATTRBOX: 'SYNC' }));
  assert.deepEqual(o.setup.map(x => [x[0], x[1], x[3]]), [['O1', 0.684, undefined], ['T1', 0.483, undefined], ['O2', 0.65, undefined], ['OCE', 0.737, 'OTCLK1'],
    ['SR', 0.952, 'OTCLK1'], ['OCE', 0.737, 'OTCLK2'], ['SR', 0.952, 'OTCLK2'], ['TCE', 0.737, 'OTCLK1'], ['SR', 0.952, 'OTCLK1']]);
});

test('#10164 no path to an asynchronous set / reset, to one not used, to an enable not used, nor to a pad with no register', () => {
  const pins = o => instArcs(iob(o)).setup.map(x => x[0]);
  assert.deepEqual(pins({ OFF1: '#FF', OSR_USED: '0', OFFATTRBOX: 'ASYNC' }), ['O1']);
  assert.deepEqual(pins({ OFF1: '#FF', OFFATTRBOX: 'SYNC' }), ['O1']);
  assert.deepEqual(pins({ IFF1: '#FF' }), []);
  assert.deepEqual(pins({ ICEINV: 'ICE', ISR_USED: '0', IFFATTRBOX: 'SYNC' }), []);
});

test('#10164 with ISE\'s own connection delays each minimum period is trce\'s, but for the clock\'s skew: no path missing, none too many', () => {
  for (const n of [...NAMES, ...NEXT]) {
    const d = design(n), t = ref[`ioregs-10164-${n}`], g = timingGraph(d);
    assert.deepEqual(g.conns.map(c => `${c.toPin.inst}.${c.toPin.pin}`), t.delays.map(x => x[0]), n);
    const mine = periods(g.analyze(Float64Array.from(t.delays.map(x => x[1]))).clocks);
    assert.equal(mine.length, t.periods.length, n);
    mine.forEach((p, i) => assert.ok(Math.abs(p - t.periods[i]) < 0.04, `${n}: ${p.toFixed(3)}, trce ${t.periods[i]}`));
  }
});

test('#10164 the model\'s wires out of an input register and into an output enable: no bias left, on the design in no fit too', () => {
  for (const [names, atMost] of [[NAMES.slice(0, 4), 0.2], [['held_bus'], 0.15]]) {
    const errors = { IQ: [], T1: [] };
    for (const n of names) {
      const d = design(n), g = timingGraph(d), w = routedDelays(d, dev, g);
      g.conns.forEach((c, i) => {
        const e = w[i] - ref[`ioregs-10164-${n}`].delays[i][1];
        if (/^IQ[12]$/.test(c.fromPin.pin)) errors.IQ.push(e);
        if (c.toPin.pin === 'T1') errors.T1.push(e);
      });
    }
    for (const [k, e] of Object.entries(errors)) {
      const mean = e.reduce((a, b) => a + b, 0) / e.length, rms = Math.sqrt(e.reduce((a, b) => a + b * b, 0) / e.length);
      assert.ok(e.length >= 5 && Math.abs(mean) < 0.1 && rms < atMost, `${names}, ${k}: ${e.length}, mean ${mean.toFixed(3)}, rms ${rms.toFixed(3)}`);
    }
  }
  const p = analyzeTiming(design('held_bus'), dev).period;
  assert.ok(Math.abs(p - 6.052) < 0.1, `held_bus ${p}`);
});

test('#10164 the model\'s wires into O2, and into SR, REV and the enables: nearer ISE\'s with their figures, on three designs in no fit', () => {
  const none = { ...SPEED_4, pad: { ...SPEED_4.pad, wireO2: 0, wireCtl: 0 } }, errors = { O2: [], control: [] };
  for (const n of NEXT) {
    const d = design(n), g = timingGraph(d), w = routedDelays(d, dev, g), w0 = routedDelays(d, dev, timingGraph(d, none), none);
    g.conns.forEach((c, i) => {
      const k = c.toPin.pin === 'O2' ? 'O2' : /^(SR|REV|[IOT]CE)$/.test(c.toPin.pin) ? 'control' : null, ise = ref[`ioregs-10164-${n}`].delays[i][1];
      if (k) errors[k].push([w[i] - ise, w0[i] - ise]);
      else assert.equal(w[i], w0[i], `${n}: ${c.toPin.inst}.${c.toPin.pin}`);
    });
  }
  const rms = (e, k) => Math.sqrt(e.reduce((a, x) => a + x[k] ** 2, 0) / e.length);
  assert.deepEqual([errors.O2.length, errors.control.length], [14, 64]);
  for (const [k, now, before] of [['O2', 0.319, 0.414], ['control', 0.222, 0.317]]) {
    for (const [i, want] of [now, before].entries()) assert.ok(Math.abs(rms(errors[k], i) - want) < 0.002, `${k}: rms ${rms(errors[k], i).toFixed(3)}`);
  }
  // the periods: nearer trce's 9.290, 5.059 and 5.133, still short by wires one figure a pin cannot give (#10069)
  for (const [n, want] of [['next_ddr', [8.974]], ['next_second', [4.914, 4.284]], ['next_ctl', [4.851]]]) {
    const mine = periods(analyzeTiming(design(n), dev).clocks);
    assert.equal(mine.length, want.length, n);
    mine.forEach((p, i) => assert.ok(Math.abs(p - want[i]) < 0.002, `${n}: ${p}`));
  }
});

test('#10164 the post-place & route model\'s SDF has the same delays: its longest path is the static timing\'s', () => {
  for (const n of ['ioreg_in', 'ioreg_out']) {
    const d = design(n), sta = analyzeTiming(d, dev);
    const m = postParModels({ name: 'top', ports: pads(d) }, d, { top: 'top', part: 'xc3s250ecp132-4', conns: sta.conns, model: SPEED_4 });
    const sdf = parseSdf(m.sdf), ps = sdfPeriod(m.vhdl, sdf), P = Math.round(sta.period * 1000);
    assert.ok(Math.abs(ps - P) <= 10, `${n}: ${ps} ps by the SDF, ${P} ps by the static timing`);
    for (const x of n === 'ioreg_in' ? [737, 1259] : [684, 737, 952, 483]) assert.ok(m.sdf.includes(`(posedge CLK) (${x})`), `${n}: ${x}`);
    assert.deepEqual(m.unknown, [], n);
  }
});
