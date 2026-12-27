// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// #11163: a bare FPGA chip's clock source at the frequency its design is written for, run as the device's own clock (core/bench-own-clock.js):
//   - every FPGA example on a bare XC3S250E CP132 in Try it, its LEDs and digits over time those of the same design on the Basys2 (the
//     same chip on its board, its 50 MHz oscillator: the reference); clock-fpga on a chip of each other family;
//   - a source at another frequency said, in Try it and in Check Bench; one with a LED on its net; the frequencies refused;
//   - a bench made before, its source at 50 Hz: set to its design's when its project opens, the user's own left.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { EXAMPLES } from './examples-lib.mjs';
import { takeOwnClocks, writtenHz } from '../core/bench-own-clock.js';
import { designHz } from '../core/chip-bench.js';
import { clockText } from '../core/circuit-clocks.js';
import { clockMax } from '../core/circuit-parts.js';
import { lampOutputs } from '../core/circuit-io.js';
import { newCircuit, normalizeCircuit } from '../core/circuit.js';
import { setPartProps } from '../core/circuit-edit.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-bare-chip-clock-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { call, ok } = mcpTools(handle);
const bare = (example, name, part = 'xc3s250e', pkg = 'cp132') => ok('new_project_from_example', { example, name, board: 'none', part, package: pkg });
const BENCH = 'bench.circ.json';
const benchOf = async (name) => JSON.parse(await P.readFile(name, BENCH));
const clockOf = (m) => m.parts.find((p) => p.type === 'clock');
const run = async (project, ms, controls = []) => { const r = await ok('try_it', { project, bench: true, time_ns: ms * 1e6, controls }); return r.data; };

// what a Basys2 shows, as the bare chip's bench names its lamps: ['led[0]', 'digit0_a', …]
const SEG = 'abcdefg';
const shownBy = (b) => [...b.leds.flatMap((v, i) => (v >= 0.5 ? [`led[${i}]`] : [])),
  ...b.digits.flatMap((d, k) => (d ? [...d.seg.flatMap((v, i) => (v >= 0.5 ? [`digit${k}_${SEG[i]}`] : [])), ...(d.dp >= 0.5 ? [`digit${k}_dp`] : [])] : []))].sort();
const lampsOf = (b) => b.lit.filter((x) => /^(led\[|digit)/.test(x)).sort();

// (isqrt-fpga's two LEDs change every few clocks, each an event of the circuit: a shorter time)
const TIMES = { 'isqrt-fpga': [8], 'vga-fpga': [30] };
for (const ex of EXAMPLES) {
  test(`#11163 ${ex} on a bare XC3S250E CP132 in Try it: its LEDs and digits over time those of the Basys2; no warning`, { timeout: 300000 }, async () => {
    await bare(ex, `${ex}-bare`);
    await ok('new_project_from_example', { example: ex, name: `${ex}-board`, board: 'basys2' });
    for (const ms of TIMES[ex] ?? [30, 1100]) {
      const a = await run(`${ex}-bare`, ms), b = await run(`${ex}-board`, ms);
      assert.deepEqual([a.warnings, a.errors, b.warnings, b.errors], [[], [], [], []], `${ex} at ${ms} ms`);
      assert.deepEqual(lampsOf(a.boards.bench), shownBy(b.boards.basys2), `${ex} at ${ms} ms`);
    }
  });
}

test('#11163 clock-fpga on a bare chip: its four digits lit in turn and its colon at 1 Hz, as its design says', async () => {
  const a = (await run('clock-fpga-bare', 1100)).circuits.bench;
  // (each digit scanned every 4 ms: 250 times a second; before, digit 0 alone, once)
  for (let k = 0; k < 4; k++) assert.ok(Math.abs(a[`digit${k}_a`].times - 275) <= 2, `digit ${k}: ${a[`digit${k}_a`].times}`);
  const lit = async (ms) => lampsOf((await run('blinky-fpga-bare', ms)).boards.bench).filter((x) => /^led/.test(x));
  assert.deepEqual([await lit(30), await lit(1100)], [['led[0]'], ['led[2]']], 'blinky\'s LED moves');
});

// #11256 (Pedro: clock-fpga on a bare XC6SLX4 CPG196, 01.03 read 3 0 1 0): its displays read by where they are on the bench, left to
// right, as a person does; a minute set by BTN2, the minutes and seconds shown by BTN0
test('#11256 clock-fpga on a bare XC6SLX4 CPG196: its displays read from left to right, minutes at the left, seconds at the right', { timeout: 120000 }, async () => {
  const NUMBERS = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
  await bare('clock-fpga', 'clock-order', 'xc6slx4', 'cpg196');
  const m = await benchOf('clock-order'), id = (label) => m.parts.find((p) => p.label === label).id;
  const press = (label, ms) => [[true, ms], [false, ms + 100]].map(([on, at]) => ({ node: 'bench', control: id(label), on, at_ns: at * 1e6 }));
  const r = await run('clock-order', 3300, [...press('btn[2]', 100), ...press('btn[0]', 300)]);
  assert.deepEqual([r.warnings, r.errors], [[], []]);
  const read = m.parts.filter((p) => p.type === 'seg7-ca').sort((a, b) => a.x - b.x)
    .map((p) => NUMBERS.indexOf([...SEG].filter((s) => r.boards.bench.lit.includes(`${p.label}_${s}`)).join('')));
  assert.deepEqual(read, [0, 1, 0, 3], 'one minute and three seconds: 01.03');
});

const CHIPS = [['xc6slx4', 'cpg196'], ['xc3s200', 'ft256'], ['ice40up5k', 'sg48'], ['lfe5u-85f', 'cabga381'], ['gw1nr-9c', 'qn88'], ['lcmxo2-1200hc', 'mg132'],
  ['10m50da', 'f484'], ['5ceba4', 'f23'], ['ep4ce22', 'f17'], ['xc7a35t', 'cpg236'], ['xc7z010', 'clg225'], ['ccgm1a1', 'fbga324'], ['xc4vlx25', 'sf363'], ['lcmxo3l-4300c', 'bg400'], ['lifcl-40', 'bg400'], ['lfd2nx-40', 'bg196']];
test('#11163 clock-fpga on a bare chip of each other family: the same lamps', { timeout: 300000 }, async () => {
  const same = lampsOf((await run('clock-fpga-bare', 30)).boards.bench);
  assert.ok(same.length > 20);
  for (const [part, pkg] of CHIPS) {
    const name = `clk-${part}`;
    await bare('clock-fpga', name, part, pkg);
    assert.equal(clockOf(await benchOf(name)).hz, 50e6, name);
    const r = await run(name, 30);
    assert.deepEqual([lampsOf(r.boards.bench), r.warnings, r.errors], [same, [], []], name);
  }
});

const SLOW = "xc3s250e: its clock source clk is at 50 Hz, its design is written for 50 MHz (CLK_HZ): it runs 1,000,000 times too slowly; set the source's Frequency to 50 MHz";
test('#11163 a source at another frequency: said by Try it and Check Bench; set by edit_circuit, as text or a number', async () => {
  await bare('clock-fpga', 'slow');
  const ck = clockOf(await benchOf('slow')), set = (hz) => call('edit_circuit', { project: 'slow', path: BENCH, operations: [{ op: 'set', id: ck.id, hz }] });
  const checked = async () => { const c = await ok('check_drawing', { project: 'slow', file: BENCH }); return [c.data.warnings.map((w) => w.message), c.data.errors]; };
  assert.deepEqual([ck.hz, await checked()], [50e6, [[], []]]);
  assert.equal((await set(50)).isError, false);
  assert.deepEqual([clockOf(await benchOf('slow')).hz, clockOf(await benchOf('slow')).hzSet], [50, true]);
  assert.deepEqual(await checked(), [[SLOW], []]);
  const r = await run('slow', 30);
  assert.deepEqual([r.warnings, r.errors], [[`WARNING: Try it: bench: ${SLOW}`], []]);
  // (above 50 Hz too: the design's own clock, at that frequency)
  assert.equal((await set('25 MHz')).isError, false);
  assert.deepEqual([clockOf(await benchOf('slow')).hz, clockOf(await benchOf('slow')).hzSet], [25e6, undefined]);
  assert.deepEqual(await checked(), [["xc3s250e: its clock source clk is at 25 MHz, its design is written for 50 MHz (CLK_HZ): it runs 2 times too slowly; set the source's Frequency to 50 MHz"], []]);
  const half = (await run('slow', 550)).circuits.bench.digit0_a.times;
  assert.ok(Math.abs(half - 69) <= 2, `digit 0 lit ${half} times in 550 ms at 25 MHz`);
  assert.equal((await set('50M')).isError, false);
  assert.deepEqual(await checked(), [[], []]);
  const bad = await set('300M');
  assert.deepEqual([bad.isError, bad.text], [true, 'edit_circuit: operation 0 (set): hz: a frequency from 0.1 Hz to 200 MHz (nothing written)']);
});

test('#11163 a LED on the 50 MHz clock\'s net: each edge an event, the LED ticks, said', async () => {
  await bare('gates-fpga', 'none');   // (combinational: no clock source, nothing to say)
  assert.equal(clockOf(await benchOf('none')), undefined);
  await bare('clock-fpga', 'led');
  const m = await benchOf('led'), ck = clockOf(m);
  m.parts.push({ id: 'D99', type: 'led', x: ck.x, y: ck.y - 6, label: 'tick' }, { id: 'P99', type: 'supply', x: ck.x + 6, y: ck.y - 12 });
  m.wires.push({ id: 'w900', points: [[ck.x, ck.y - 6], [ck.x, ck.y]] }, { id: 'w901', points: [[ck.x + 1, ck.y - 6], [ck.x + 6, ck.y - 6], [ck.x + 6, ck.y - 11]] });
  await P.writeFile('led', BENCH, JSON.stringify(m));
  const r = await run('led', 0.01), said = 'clk: a clock source of 50 MHz wired to tick: each of its edges is an event of the circuit, and the bench runs far slower than real time';
  assert.deepEqual([r.warnings, r.errors], [[`WARNING: Try it: bench: ${said}`], []]);
  assert.deepEqual((await ok('check_drawing', { project: 'led', file: BENCH })).data.warnings.map((w) => w.message), [said]);
  const led = r.boards.bench.glow?.D99 ?? null;
  assert.ok(r.circuits.bench.tick.times > 5 || (led > 0.4 && led < 0.6), JSON.stringify([r.circuits.bench.tick, led]));
});

test('#11163 a bench made before: its source at 50 Hz set to its design\'s when its project opens; one set by the user, or with another part on it, left', async () => {
  const old = async (name, change = () => {}) => {
    await bare('clock-fpga', name);
    await P.trustProject(name);   // (the user's own, as one made in the interface)
    const m = await benchOf(name); clockOf(m).hz = 50; change(m, clockOf(m));
    await P.writeFile(name, BENCH, JSON.stringify(m));
    return ok('project_info', { project: name });
  };
  const LINE = /its bench's clock source clk set to 50 MHz, the clock its design is written for \(50 Hz before, #11163\), its version before kept\./;
  const { migrateOnOpen } = await import('../server/bench-migrate.js');
  await old('before');
  assert.equal(clockOf(await benchOf('before')).hz, 50e6);
  const kept = await ok('versions', { project: 'before', action: 'list' });
  assert.match(JSON.stringify(kept.data), /before-migrate/);
  assert.equal(await migrateOnOpen(P, 'before'), null, 'once');
  // its line, by the opening itself
  const m = await benchOf('before'); clockOf(m).hz = 50;
  await P.writeFile('before', BENCH, JSON.stringify(m));
  assert.match((await migrateOnOpen(P, 'before')).moved, LINE);
  // the user's: 50 Hz set, another frequency, a part of theirs on its net
  await old('mine', (_, ck) => { ck.hzSet = true; });
  assert.equal(clockOf(await benchOf('mine')).hz, 50);
  await old('ten', (_, ck) => { ck.hz = 10; });
  assert.equal(clockOf(await benchOf('ten')).hz, 10);
  await old('wired', (b, ck) => { b.parts.push({ id: 'D99', type: 'led', x: ck.x, y: ck.y, label: 'tick' }); });
  assert.equal(clockOf(await benchOf('wired')).hz, 50);
});

test('#11163 the parts: the frequency a design is written for, a source\'s range and its text, the clock an FPGA takes, the lamps\' outputs', () => {
  assert.deepEqual([writtenHz([{ name: 'clk_hz', value: { v: 12000000n } }]), writtenHz([{ name: 'W', value: { v: 3n } }]), writtenHz(null)], [12e6, null, null]);
  const clk = [{ name: 'clk', dir: 'in', width: 1 }];
  assert.equal(designHz([{ name: 'CLK_HZ', value: { v: 27000000n } }], clk, { clocks: [{ net: 'clk', period: 10 }] }), 27e6);
  assert.equal(designHz([], clk, { clocks: [{ net: 'clk', period: 10 }] }), 100e6);
  assert.equal(designHz([], clk, null), 50e6);
  assert.deepEqual([50e6, 32768, 0.5, 14318180, 50].map(clockText), ['50 MHz', '32.768 kHz', '0.5 Hz', '14.3182 MHz', '50 Hz']);
  assert.deepEqual([[{ type: 'chip:xc3s250e-cp132' }], [{ type: 'led' }], []].map(clockMax), [200e6, 50, 50]);
  // (no FPGA: 50 Hz as before, a saved higher one brought to it)
  const m = normalizeCircuit({ ...newCircuit('c'), parts: [{ id: 'CK1', type: 'clock', x: 0, y: 0, hz: 1e6 }] });
  assert.equal(m.parts[0].hz, 50);
  assert.deepEqual(setPartProps(m, 'CK1', { hz: '1k' }), { error: 'hz: a frequency from 0.1 to 50 Hz' });
  // two sources on one FPGA: its clock the one on the port named so; the other an event at each edge
  const two = normalizeCircuit({ ...newCircuit('c'), parts: [{ id: 'U1', type: 'chip:xc3s250e-cp132', x: 0, y: 0 }, { id: 'X1', type: 'clock', x: -20, y: 0, hz: 1e6 }, { id: 'X2', type: 'clock', x: -20, y: 6, hz: 5e6 }], wires: [] });
  const fpga = [{ id: 'f', clock: { port: null, period: 20000, hz: 50e6 } }];
  assert.deepEqual(takeOwnClocks(two, [], fpga), { taken: new Set(), still: ['X1', 'X2'] });   // (wired to nothing: they do not tick)
  assert.equal(fpga[0].clock.port, null);
  const lamps = [{ id: 'D1', type: 'led', label: 'led[0]' }, { id: 'D2', type: 'led', label: 'led[1]' }, { id: 'R1', type: 'resistor' }];
  assert.deepEqual(lampOutputs(lamps, { D1: 'on', D2: 'x' }), { 'led[0]': '1', 'led[1]': '0' });
  assert.deepEqual(lampOutputs(lamps, undefined), {});
});
