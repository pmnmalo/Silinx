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
import { CIRCUIT_EXAMPLES, exampleModes } from '../core/examples.js';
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
const ICS = 'its bench its top (a circuit of ICs alone), no board.';
const SAID = {
  'gates-circuit': ICS, 'breadboard-circuit': ICS, 'blinky-circuit': ICS, 'stopwatch-circuit': ICS,
  'traffic-circuit': 'top crossing, no board. Its bench bench.circ.json: the module crossing as a chip on a breadboard, 2 clocks, 1 button, 2 switches, 8 LEDs on its ports.',
  'lock-circuit': 'top safe, no board. Its bench bench.circ.json: the module safe as a chip on a breadboard, 2 clocks, 3 buttons, 4 switches, 9 LEDs on its ports.',
};
const project = (ex) => ex.replace('-', '_');
// a circuit's steps' LEDs (or a display's segments), each step's line's
const leds = (text) => text.split('\n').filter((l) => /^step /.test(l)).map((l) => /LEDs (.*)$/.exec(l)?.[1] ?? '');

test('#7044 the Circuit examples: gates and breadboard, the crossing, the knight rider, the stopwatch, the lock; their bench files the script\'s', () => {
  assert.deepEqual(CIRCUIT_EXAMPLES, ['gates-circuit', 'breadboard-circuit', 'traffic-circuit', 'blinky-circuit', 'stopwatch-circuit', 'lock-circuit']);
  assert.deepEqual(['gates-fpga', 'breadboard-fpga', 'gates-circuit'].map(exampleModes), [['board'], ['board'], ['circuit']]);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/circuit-example-benches.mjs')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  // (a circuit alone: no source but its bench)
  for (const ex of ['gates-circuit', 'breadboard-circuit', 'blinky-circuit', 'stopwatch-circuit']) {
    const files = fs.readdirSync(path.join(ROOT, 'examples', ex), { recursive: true }).filter((f) => !fs.statSync(path.join(ROOT, 'examples', ex, f)).isDirectory())
      .map((f) => f.split(path.sep).join('/')).sort();   // (#7117: Windows' readdirSync names them with \)
    assert.deepEqual(files, ['bench/bench.circ.json', 'silinx.json'], ex);   // (an example's of format 3: its copies' at their root, #7426)
  }
});

test('#7044 new_project_from_example start circuit: each made, said, its bench checked with no warnings', async () => {
  for (const ex of CIRCUIT_EXAMPLES) {
    const r = await ok('new_project_from_example', { example: ex, name: project(ex), start: 'circuit' });
    assert.ok(r.text.startsWith(`Circuit project '${project(ex)}' made from the example ${ex}: ${SAID[ex]} New Project opens it on bench.circ.json.`), r.text);
    const c = await ok('check_drawing', { project: project(ex), file: BENCH });
    assert.equal(c.text, 'Process "Check Circuit" of bench.circ.json completed successfully.', ex);
  }
  // (an FPGA example: a Single device project's only)
  await fails('new_project_from_example', { example: 'gates-fpga', name: 'gf', start: 'circuit' }, 'gates-fpga is not a circuit example (it starts with single)');
});

test('#7044 gates-circuit simulated: its LED prime lit for 2, 3, 5, 7, 11 and 13', async () => {
  const cycles = Array.from({ length: 16 }, (_, n) => Object.fromEntries([0, 1, 2, 3].map((k) => [`sw[${k}]`, (n >> k) & 1])));
  const s = await ok('simulate_drawing', { project: 'gates_circuit', file: BENCH, cycles });
  assert.equal(leds(s.text).map((l) => /prime=(\d)/.exec(l)[1]).join(''), '0011010100010100');
  assert.doesNotMatch(s.text, /WARNING/);
});

test('#7044 blinky-circuit simulated: run on, one LED lit sweeping 0…7 then 7…0', async () => {
  const cycles = [{ run: 1 }];
  for (let i = 0; i < 16; i++) cycles.push({ clk: 1 }, { clk: 0 });
  const s = await ok('simulate_drawing', { project: 'blinky_circuit', file: BENCH, cycles });
  const lit = leds(s.text).filter((_, i) => i % 2 === 0).slice(1).map((l) => [...l.matchAll(/led\[(\d)\]=1/g)].map((m) => +m[1]));
  assert.deepEqual(lit, [[1], [2], [3], [4], [5], [6], [7], [7], [6], [5], [4], [3], [2], [1], [0], [0]]);
});

test('#7044 stopwatch-circuit simulated: clear, run, 23 tenths: 2.3 on its displays, held when run is off', async () => {
  const cycles = [{ clear: 1 }, { clear: 0, run: 1 }];
  for (let i = 0; i < 23; i++) cycles.push({ clk: 1 }, { clk: 0 });
  cycles.push({ run: 0 }, { clk: 1 }, { clk: 0 });
  const s = await ok('simulate_drawing', { project: 'stopwatch_circuit', file: BENCH, cycles });
  const shown = (l, d) => 'abcdefg'.split('').filter((g) => new RegExp(`${d}_${g}=1`).test(l)).join('');
  const last = leds(s.text).at(-1);
  assert.deepEqual([shown(last, 'secs'), shown(last, 'tenths')], ['abdeg', 'abcdg'], '2 and 3');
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
  await ops.create({ name: 'Lk', template: 'lock-circuit', kind: 'design' });
  const b = JSON.parse((await store.load('Lk')).files[BENCH]);
  assert.deepEqual(b.parts.map((p) => p.type), JSON.parse(await P.readFile('lock_circuit', BENCH)).parts.map((p) => p.type), 'the server\'s');
  await ops.create({ name: 'Gc', template: 'gates-circuit', kind: 'design' });
  assert.equal((await store.load('Gc')).files[BENCH], fs.readFileSync(path.join(ROOT, 'examples/gates-circuit/bench/bench.circ.json'), 'utf8'));
});
