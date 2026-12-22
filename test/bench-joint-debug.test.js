// Joint debugging on the bench (#5497): a processor's stops in a run of several devices leave every device's run as it
// is. The uart-avr example, its Arduino stopped at every turn of its polling loop, against the same bench run with no stop:
// each device's every pin, each cable's line and bytes, the processor's registers the same (the FPGA's waves too); the stop
// itself: the FPGA's waves up to it; two processors that stop in one window, each stop taken in turn; a step of the
// stimulus due at a stop, set once the processor has caught up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { ROOT } from './examples-lib.mjs';
import { avrAssemble } from '../core/avr-asm.js';
import { nodeBreaks } from '../core/bench-breaks.js';
import { SystemSim } from '../core/bench-sim.js';
import { runSteps } from '../core/bench-stimulus.js';
import { recordNodes, systemWaves } from '../core/bench-waves.js';
import { wireFrames } from '../core/bench-build.js';
import { AvrNode, loadAvr8js, CYCLE_PS } from '../core/bench-sim-avr.js';

await loadAvr8js();

let tmp;
before(async () => { tmp = await scratchEnv('silinx-joint-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { systemRun } = await import('../server/mcp-bench-sim.js');
let id = 0;
const ok = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return r;
};

const wavesOf = (sim, frames = {}) => new Map(systemWaves(sim, { frames }).design.signals.map(s => [s.path, `${s.wave.t.join()}|${s.wave.v.map(String).join()}`]));
// the signals of two runs' waves that differ
const differ = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter(k => a.get(k) !== b.get(k));

const HELLO = fs.readFileSync(path.join(ROOT, 'examples/uart-avr/uno/hello.asm'), 'utf8').split('\n');
const lineAfter = label => HELLO.findIndex(l => l.startsWith(label)) + 2;

// the bench of the project `ua` made ready, its breakpoints `lines` of hello.asm
async function benchRun(lines) {
  await ok('set_process_properties', { project: 'ua', simulation: { breakpoints: lines.map(line => ({ file: 'uno/hello.asm', line })) } });
  const r = await systemRun('ua', 'bench.circ.json', { ms: 30 });
  assert.equal(r.ready.error, undefined);
  recordNodes(r.ready.sim, r.sys);
  return { sim: r.ready.sim, waves: () => wavesOf(r.ready.sim, wireFrames(r.ready.wires)) };
}
// run to `until`, resumed after each stop: the stops
function through(sim, until) {
  const stops = [];
  for (let x = sim.run(until); x.stopped; x = sim.run(until)) { stops.push(x.stopped); sim.resume(); }
  return stops;
}

test('#5497 uart-avr: the Arduino stopped at every turn of a loop, the bench\'s whole run the same as with no stop', { timeout: 120000 }, async () => {
  await ok('new_project_from_example', { name: 'ua', example: 'uart-avr' });
  const plain = await benchRun([]);
  assert.deepEqual(through(plain.sim, 30e9), []);
  const want = plain.waves();
  assert.ok(want.has('system.fpga.tx') && want.has('system.links.serial_fpga_byte'), [...want.keys()].join());
  for (const [label, least] of [['show:', 21], ['loop:', 1000], ['send:', 1000]]) {
    const r = await benchRun([lineAfter(label)]);
    const stops = through(r.sim, 30e9);
    assert.ok(stops.length >= least, `${label} ${stops.length} stops`);
    assert.ok(stops.every((s, i) => s.node === 'uno' && s.line === lineAfter(label) && (!i || s.t > stops[i - 1].t)));
    assert.deepEqual(differ(r.waves(), want), [], label);
    assert.deepEqual([r.sim.stats.late, r.sim.messages('warning'), r.sim.messages('error')], [0, [], []]);
  }
});

test('#5497 uart-avr stopped at a breakpoint: the FPGA\'s waves up to that instant', { timeout: 120000 }, async () => {
  const plain = await benchRun([]), r = await benchRun([lineAfter('show:')]);
  const { stopped } = r.sim.run(30e9);
  // (the first byte echoed is in: the FPGA has sent it, the bench's time is that of the stop, within its window)
  assert.ok(r.sim.now - stopped.t >= 0 && r.sim.now - stopped.t <= 1e6, `${r.sim.now} after ${stopped.t}`);
  plain.sim.run(r.sim.now);
  const a = plain.waves(), b = r.waves(), fpga = [...a.keys()].filter(k => k.startsWith('system.fpga.'));
  assert.ok(fpga.length > 20);
  assert.deepEqual(fpga.filter(k => a.get(k) !== b.get(k)), []);
});

// two Arduinos, each sending on its D2 what it reads on its D3, in a loop with a breakpoint
const PING = ['sbi 0x0a, 2', 'loop: sbic 0x09, 3', 'rjmp hi', 'sbi 0x0b, 2', 'rjmp loop', 'hi: cbi 0x0b, 2', 'rjmp loop'];
function pair(lines) {
  const r = avrAssemble(PING), sim = new SystemSim();
  for (const n of ['a', 'b']) {
    const debug = { file: `${n}/p.asm`, code: r.code };
    sim.addNode(n, new AvrNode({ firmware: { name: 'p.hex', data: r.hex, debug, breaks: nodeBreaks(debug, lines.map(line => ({ file: debug.file, line }))) } }));
  }
  sim.link({ from: 'a.D2', to: 'b.D3', name: 'ab', latency: 1e6 });
  sim.link({ from: 'b.D2', to: 'a.D3', name: 'ba', latency: 1e6 });
  sim.record('a'); sim.record('b');
  return sim;
}

test('#5497 two processors that stop in one window: each stop taken, in time order, both go on; the run the same', () => {
  const plain = pair([]), sim = pair([2]);
  plain.run(1e8);
  const stops = through(sim, 1e8);
  // (each stops before its loop's first instruction at the same times)
  assert.deepEqual(stops.slice(0, 4).map(s => [s.node, s.t]), [['a', 2 * CYCLE_PS], ['b', 2 * CYCLE_PS], ['a', stops[2].t], ['b', stops[2].t]]);
  assert.equal(stops.filter(s => s.node === 'a').length, stops.filter(s => s.node === 'b').length);
  assert.ok(stops.length > 100);
  assert.deepEqual(differ(wavesOf(sim), wavesOf(plain)), []);
});

test('#5497 a stimulus\'s step due where the run stopped: set once the processor has caught up', () => {
  // (b's D3 held by hand at a time that is a stop's window's end)
  const run = lines => {
    const sim = pair(lines), at = 20e6;
    sim.run(at - 1e6);
    const steps = [{ t: at, type: { node: 'x', bytes: [1] } }], seen = [];
    const run = { sim, terminals: new Map([['x', { send: () => seen.push([sim.now, sim.nodes.get('a').now, sim.nodes.get('b').now]) }]]) };
    for (let x = runSteps(run, steps, 30e6); x.stopped; x = runSteps(run, steps, 30e6)) sim.resume();
    return seen;
  };
  assert.deepEqual(run([]), [[20e6, 20e6, 20e6]]);
  assert.deepEqual(run([2]), [[20e6, 20e6, 20e6]]);
});

test('#5497 a stop holds the devices that keep a wall clock (#9248): one hold() a stop, none in a run with no stop', () => {
  const run = lines => {
    const sim = pair(lines);
    let holds = 0;
    sim.nodes.get('a').hold = () => { holds++; };
    return { stops: through(sim, 20e6).length, holds };
  };
  assert.deepEqual(run([]), { stops: 0, holds: 0 });
  const r = run([2]);
  assert.ok(r.stops > 10);
  assert.equal(r.holds, r.stops);
});
