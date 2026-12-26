// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Circuit examples (#7044): gates, breadboard, the knight rider and the stopwatch their bench alone, 74xx ICs on a
// breadboard (scripts/circuit-example-benches.mjs, its files the ones it makes); the crossing and the lock their top
// module as a chip on a breadboard, its ports on switches, buttons, clocks and LEDs (core/circuit-module-bench.js). Each
// made by the MCP's new_project_from_example (start circuit), said, Check Circuit with no warnings; simulated: gates'
// LED the primes, the knight rider's light sweeping back and forth, the stopwatch counting tenths and seconds; the
// browser edition's store the same; an FPGA example a Single device project's only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { scratchEnv } from './server-helpers.js';
import { ANALOG_ORDER, CIRCUIT_EXAMPLES, exampleStarts } from '../core/examples.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-circuit-example-bench-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const ROOT = path.join(import.meta.dirname, '..');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const BENCH = 'bench.circ.json';
const ICS = 'its bench its top (a circuit alone), no board.';
const SAID = {
  'gates-circuit': ICS, 'breadboard-circuit': ICS, 'blinky-circuit': ICS, 'stopwatch-circuit': ICS, 'rc-circuit': ICS, 'oscillator-circuit': ICS, 'debounce-circuit': ICS, 'pwm-circuit': ICS, 'ladder-circuit': ICS, 'nightlight-circuit': ICS,
  'traffic-circuit': 'top crossing, no board. Its bench bench.circ.json: the module crossing as a chip on a breadboard, 2 clocks, 1 button, 2 switches, 8 LEDs on its ports.',
  'lock-circuit': 'top safe, no board. Its bench bench.circ.json: the module safe as a chip on a breadboard, 2 clocks, 3 buttons, 4 switches, 9 LEDs on its ports.',
};
const project = (ex) => ex.replace('-', '_');
// a circuit's steps' LEDs (or a display's segments), each step's line's
const leds = (text) => text.split('\n').filter((l) => /^step /.test(l)).map((l) => /LEDs (.*)$/.exec(l)?.[1] ?? '');

test('#7044 the Circuit examples: gates and breadboard, the crossing, the knight rider, the stopwatch, the lock, the analog ones; their bench files the script\'s', () => {
  assert.deepEqual(CIRCUIT_EXAMPLES, ['gates-circuit', 'breadboard-circuit', 'traffic-circuit', 'blinky-circuit', 'stopwatch-circuit', 'lock-circuit', 'rc-circuit', 'oscillator-circuit', 'debounce-circuit', 'pwm-circuit', 'ladder-circuit', 'nightlight-circuit']);
  assert.deepEqual(['gates-fpga', 'gates-circuit'].map(exampleStarts), [['single'], ['circuit']]);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/circuit-example-benches.mjs')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  // (a circuit alone: no source but its bench)
  for (const ex of ['gates-circuit', 'breadboard-circuit', 'blinky-circuit', 'stopwatch-circuit', ...ANALOG_ORDER]) {
    const files = fs.readdirSync(path.join(ROOT, 'examples', ex), { recursive: true }).filter((f) => !fs.statSync(path.join(ROOT, 'examples', ex, f)).isDirectory())
      .map((f) => f.split(path.sep).join('/')).sort();   // (#7117: Windows' readdirSync names them with \)
    assert.deepEqual(files, ['bench/bench.circ.json', 'silinx.json'], ex);   // (an example's of format 3: its copies' at their root, #7426)
  }
});

test('#7044 new_project_from_example start circuit: each made, said, its bench checked with no warnings', async () => {
  for (const ex of CIRCUIT_EXAMPLES) {
    const r = await ok('new_project_from_example', { example: ex, name: project(ex), start: 'circuit' });
    assert.ok(r.text.startsWith(`Project '${project(ex)}' made from the example ${ex}: ${SAID[ex]} New Project opens it on bench.circ.json.`), r.text);
    const c = await ok('check_drawing', { project: project(ex), file: BENCH });
    assert.equal(c.text, 'Process "Check Circuit" of bench.circ.json completed successfully.', ex);
  }
  // (an FPGA example: a Single device project's only)
  await fails('new_project_from_example', { example: 'gates-fpga', name: 'gf', start: 'circuit' }, 'gates-fpga is not a circuit example (it starts with single)');
});

test('#7044 gates-circuit simulated: its LED prime lit for 2, 3, 5, 7, 11 and 13', async () => {
  const cycles = Array.from({ length: 16 }, (_, n) => Object.fromEntries([0, 1, 2, 3].map((k) => [`sw[${k}]`, (n >> k) & 1])));
  const s = await ok('try_it', { project: 'gates_circuit', file: BENCH, cycles });
  assert.equal(leds(s.text).map((l) => /prime=(\d)/.exec(l)[1]).join(''), '0011010100010100');
  assert.doesNotMatch(s.text, /WARNING/);
});

test('#7044 blinky-circuit simulated: run on, one LED lit sweeping 0…7 then 7…0', async () => {
  const cycles = [{ run: 1 }];
  for (let i = 0; i < 16; i++) cycles.push({ clk: 1 }, { clk: 0 });
  const s = await ok('try_it', { project: 'blinky_circuit', file: BENCH, cycles });
  const lit = leds(s.text).filter((_, i) => i % 2 === 0).slice(1).map((l) => [...l.matchAll(/led\[(\d)\]=1/g)].map((m) => +m[1]));
  assert.deepEqual(lit, [[1], [2], [3], [4], [5], [6], [7], [7], [6], [5], [4], [3], [2], [1], [0], [0]]);
});

test('#7044 stopwatch-circuit simulated: clear, run, 23 tenths: 2.3 on its displays, held when run is off', async () => {
  const cycles = [{ clear: 1 }, { clear: 0, run: 1 }];
  for (let i = 0; i < 23; i++) cycles.push({ clk: 1 }, { clk: 0 });
  cycles.push({ run: 0 }, { clk: 1 }, { clk: 0 });
  const s = await ok('try_it', { project: 'stopwatch_circuit', file: BENCH, cycles });
  const shown = (l, d) => 'abcdefg'.split('').filter((g) => new RegExp(`${d}_${g}=1`).test(l)).join('');
  const last = leds(s.text).at(-1);
  assert.deepEqual([shown(last, 'secs'), shown(last, 'tenths')], ['abdeg', 'abcdg'], '2 and 3');
});

// (the analog examples, #10947: their figures test/analog-examples.test.js's; here what try_it says of them)
test('#10947 rc-circuit tried: the generator and the capacitor on the oscilloscope, two periods at 2 ms a division; ngspice\'s line', async () => {
  const s = await ok('try_it', { project: 'rc_circuit', file: BENCH, cycles: [{ after_us: 60000, 'OSC1.tdiv': 0.002 }], ngspice: true });
  assert.match(s.text, /; OSC1 CH1 f 100 Hz, T 10 ms, D 50 %, Vpp 5 V, Vavg 2\.5 V; OSC1 CH2 f 100 Hz, T 10 ms, D 50 %, Vpp 4\.93 V, Vavg 2\.5 V/);
  assert.match(s.text, /^ngspice: OSC1 CH2 from 0\.00\d V to 4\.96\d V, /m);
  assert.deepEqual(s.data.warnings, []);
});

test('#10947 oscillator-circuit tried: the output and the capacitor on the oscilloscope, 2.3 Hz; its LED blinks', async () => {
  const s = await ok('try_it', { project: 'oscillator_circuit', file: BENCH, cycles: [{ after_us: 1e6 }, ...Array.from({ length: 20 }, () => ({ after_us: 50000 }))] });
  assert.match(s.text, /; OSC1 CH2 f 2\.(29|3) Hz, T 43[56] ms, D 33\.8 %, Vpp 2\.9 V, /);
  const blink = s.data.steps.map((x) => x.leds.blink).join('');
  assert.match(blink, /10+1+0/, 'on, off, on and off again in a second');
  assert.deepEqual(s.data.warnings, []);
});

test('#10947 debounce-circuit tried: a press held 57 ms, twice: the clean count one a press, the direct one more', async () => {
  const press = [{ press: 1 }, { after_us: 57000 }, { press: 0 }, { after_us: 57000 }];
  const s = await ok('try_it', { project: 'debounce_circuit', file: BENCH, cycles: [{ after_us: 100000 }, ...press, ...press] });
  const count = (l, n) => 4 * l[`${n}[2]`] + 2 * l[`${n}[1]`] + l[`${n}[0]`], at = (k) => s.data.steps[k].leds;
  assert.deepEqual([0, 4, 8].map((k) => count(at(k), 'clean')), [0, 1, 2]);
  assert.ok(count(at(4), 'direct') > 1, 'the chatter counted');
  assert.deepEqual(s.data.warnings, []);
});

test('#10947 pwm-circuit tried: its duty cycle turned to 25 %: a mean of 1.25 V; ngspice\'s reading as Silinx\'s', async () => {
  const s = await ok('try_it', { project: 'pwm_circuit', file: BENCH, cycles: [{ after_us: 100000 }, { FG1: 25 }, { after_us: 100000 }], ngspice: true });
  assert.match(s.text, /; OSC1 CH2 f 1 kHz, T 1 ms, D [\d.]+ %, Vpp 124 mV, Vavg 2\.5 V/);
  assert.match(s.text, /; OSC1 CH2 f 1 kHz, T 1 ms, D [\d.]+ %, Vpp 93\.\d mV, Vavg 1\.25 V/);
  assert.ok(Math.abs(s.data.ngspice.meters.VM1.ngspice - s.data.ngspice.meters.VM1.silinx) < 5e-3);
  assert.deepEqual(s.data.warnings, []);
});

test('#10947 ladder-circuit tried: a clock\'s edge a step of the staircase, 16 of them', async () => {
  const s = await ok('try_it', { project: 'ladder_circuit', file: BENCH, cycles: [{ after_us: 50000 }, ...Array.from({ length: 16 }, () => [{ clk: 1, after_us: 1000 }, { clk: 0, after_us: 1000 }]).flat()] });
  const v = s.data.steps.filter((_, k) => k % 2 === 0).map((x) => x.volts.VM1);
  assert.deepEqual(v.map((x) => Math.round(Math.abs(x) / (5 / 16))), [...Array(16).keys(), 0]);
  assert.deepEqual(s.data.warnings, []);
});

test('#10947 nightlight-circuit tried: off at 100 lux, lit at 50; its threshold turned; ngspice\'s readings as Silinx\'s (#10950)', async () => {
  const s = await ok('try_it', { project: 'nightlight_circuit', file: BENCH, cycles: [{}, { LDR1: 50 }, { after_us: 1000 }, { RV1: 80 }, { after_us: 1000 }], ngspice: true });
  assert.deepEqual(s.data.steps.map((x) => x.leds.light), [0, 1, 1, 0, 0]);
  for (const [id, x] of Object.entries(s.data.ngspice.meters)) assert.ok(Math.abs(x.ngspice - x.silinx) < 5e-3, `${id}: ${JSON.stringify(x)}`);
  assert.deepEqual(s.data.warnings, []);
});

test('#7044 the browser edition: the lock\'s bench its module, the gates\' its own file', async () => {
  const store = browserStore(memStorage());
  const example = (name) => {
    const dir = path.join(ROOT, 'examples', name), files = {};
    const walk = (p, r) => { for (const x of fs.readdirSync(p, { withFileTypes: true })) { const rr = r ? `${r}/${x.name}` : x.name; if (x.isDirectory()) walk(path.join(p, x.name), rr); else if (rr !== 'silinx.json') files[rr] = fs.readFileSync(path.join(dir, rr), 'utf8'); } };
    walk(dir, '');
    return { json: JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), files };
  };
  const ops = projectOps(() => store, { 'lock-circuit': example('lock-circuit'), 'gates-circuit': example('gates-circuit') });
  await ops.create({ name: 'Lk', template: 'lock-circuit', start: 'circuit' });
  const b = JSON.parse((await store.load('Lk')).files[BENCH]);
  assert.deepEqual(b.parts.map((p) => p.type), JSON.parse(await P.readFile('lock_circuit', BENCH)).parts.map((p) => p.type), 'the server\'s');
  await ops.create({ name: 'Gc', template: 'gates-circuit', start: 'circuit' });
  assert.equal((await store.load('Gc')).files[BENCH], fs.readFileSync(path.join(ROOT, 'examples/gates-circuit/bench/bench.circ.json'), 'utf8'));
});
